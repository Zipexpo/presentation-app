import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';

// Fetches a PDF from another site for the in-app viewer (react-pdf), which cannot read most sites
// itself because of CORS. Students paste PDF links from any site, so the host cannot be limited to
// Cloudinary. Instead:
// - only signed-in users may call it; both callers, the submission form and the presenter screen,
//   are behind sign-in;
// - it never connects to a private, loopback, link-local or other internal address. The address is
//   checked as the socket connects, so a DNS answer that changes between check and use cannot slip
//   through, and every redirect is checked the same way;
// - it answers only with a PDF, at most 20 MB, fetched within 15 s.
// Any refusal makes PDFPreview fall back to the Google Docs viewer, as before.

const MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;
// pdf.js accepts a file whose "%PDF-" header starts within its first 1024 bytes.
const HEADER_WINDOW = 1024;
// An honest name. Sites behind Cloudflare (w3.org among them) answer the old fake "Chrome 91"
// string with 403, which sent those PDFs to the Google Docs fallback.
const USER_AGENT = 'Mozilla/5.0 (compatible; PresentX-PDF-Preview/1.0)';

// One list per family. Node matches an IPv4 address against IPv4-mapped IPv6 ranges too, so a shared
// list holding ::ffff:0:0/96 would refuse every IPv4 address there is.
const BLOCKED_V4 = new net.BlockList();
for (const [address, prefix] of [
    ['0.0.0.0', 8],       // "this" network
    ['10.0.0.0', 8],      // private
    ['100.64.0.0', 10],   // carrier-grade NAT
    ['127.0.0.0', 8],     // loopback
    ['169.254.0.0', 16],  // link-local, cloud metadata
    ['172.16.0.0', 12],   // private
    ['192.0.0.0', 24],    // IETF protocol assignments
    ['192.0.2.0', 24],    // documentation
    ['192.168.0.0', 16],  // private
    ['198.18.0.0', 15],   // benchmarking
    ['198.51.100.0', 24], // documentation
    ['203.0.113.0', 24],  // documentation
    ['224.0.0.0', 3],     // multicast, reserved, broadcast
]) BLOCKED_V4.addSubnet(address, prefix, 'ipv4');

const BLOCKED_V6 = new net.BlockList();
for (const [address, prefix] of [
    ['::', 96],           // unspecified, loopback, IPv4-compatible
    ['::ffff:0:0', 96],   // IPv4-mapped
    ['64:ff9b::', 96],    // NAT64
    ['100::', 64],        // discard
    ['2001::', 32],       // Teredo
    ['2001:db8::', 32],   // documentation
    ['2002::', 16],       // 6to4
    ['fc00::', 7],        // unique local
    ['fe80::', 10],       // link-local
    ['ff00::', 8],        // multicast
]) BLOCKED_V6.addSubnet(address, prefix, 'ipv6');

class ProxyError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function isBlockedAddress(address) {
    try {
        const family = net.isIP(address);
        if (family === 4) return BLOCKED_V4.check(address, 'ipv4');
        if (family === 6) return BLOCKED_V6.check(address, 'ipv6');
    } catch {
        // An address the list cannot read is not one to connect to.
    }
    return true;
}

// The socket's own DNS lookup, so the address checked is the address connected to. A name with any
// internal address among its answers is refused outright.
function guardedLookup(hostname, options, callback) {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
        if (err) return callback(err);
        if (addresses.length === 0 || addresses.some((a) => isBlockedAddress(a.address))) {
            return callback(Object.assign(new Error('Address not allowed'), { code: 'EADDRNOTALLOWED' }));
        }
        if (options?.all) return callback(null, addresses);
        return callback(null, addresses[0].address, addresses[0].family);
    });
}

// Every URL, the first and each redirect. A host written as an IP address is connected to without
// a lookup, so it is checked here.
function checkUrl(url) {
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) {
        throw new ProxyError(400, 'Invalid URL');
    }
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    if (net.isIP(host) && isBlockedAddress(host)) {
        throw new ProxyError(400, 'URL not allowed');
    }
}

function openUrl(url, signal) {
    return new Promise((resolve, reject) => {
        const client = url.protocol === 'https:' ? https : http;
        const req = client.get(url, {
            // A fresh connection every time: never a pooled socket that was opened without the check.
            agent: false,
            lookup: guardedLookup,
            signal,
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/pdf,*/*;q=0.8' },
        }, resolve);
        req.on('error', reject);
    });
}

function isPdf(bytes) {
    return bytes.subarray(0, HEADER_WINDOW).includes('%PDF-');
}

function readPdf(res) {
    return new Promise((resolve, reject) => {
        const fail = (status, message) => {
            reject(new ProxyError(status, message));
            res.destroy();
        };
        if (Number(res.headers['content-length']) > MAX_BYTES) return fail(413, 'PDF is too large');

        const chunks = [];
        let size = 0;
        let headerChecked = false;
        res.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BYTES) return fail(413, 'PDF is too large');
            chunks.push(chunk);
            // Stop as soon as it is clear the file is not a PDF rather than download all of it.
            if (!headerChecked && size >= HEADER_WINDOW) {
                headerChecked = true;
                if (!isPdf(Buffer.concat(chunks))) fail(415, 'Not a PDF');
            }
        });
        res.on('end', () => {
            const body = Buffer.concat(chunks);
            if (isPdf(body)) resolve(body);
            else reject(new ProxyError(415, 'Not a PDF'));
        });
        res.on('error', reject);
        // Closed without 'end': the connection broke or the request was aborted.
        res.on('close', () => reject(new ProxyError(502, 'Could not fetch the PDF')));
    });
}

async function fetchPdf(start, signal) {
    let url = start;
    for (let redirects = 0; ; redirects++) {
        checkUrl(url);
        const res = await openUrl(url, signal);
        const { statusCode, headers } = res;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
            res.resume();
            if (redirects === MAX_REDIRECTS) throw new ProxyError(502, 'Too many redirects');
            url = new URL(headers.location, url);
            continue;
        }
        if (statusCode < 200 || statusCode >= 300) {
            res.resume();
            throw new ProxyError(502, 'Could not fetch the PDF');
        }
        return readPdf(res);
    }
}

export async function GET(request) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return new NextResponse('Unauthorized', { status: 401 });
    }

    const raw = new URL(request.url).searchParams.get('url');
    if (!raw) {
        return new NextResponse('Missing URL parameter', { status: 400 });
    }

    let target;
    try {
        target = new URL(raw);
    } catch {
        return new NextResponse('Invalid URL', { status: 400 });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const pdf = await fetchPdf(target, controller.signal);
        // Always served as a PDF: passing the upstream type through let anyone serve their own HTML
        // and scripts from this site's origin. private: only the signed-in user's browser may cache it.
        return new NextResponse(pdf, {
            headers: {
                'Content-Type': 'application/pdf',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'private, max-age=3600',
            },
        });
    } catch (error) {
        if (error instanceof ProxyError) {
            return new NextResponse(error.message, { status: error.status });
        }
        if (error?.code === 'EADDRNOTALLOWED') {
            return new NextResponse('URL not allowed', { status: 400 });
        }
        // The details (a refused port, a DNS failure) stay in the log: they would tell the caller
        // what is listening where.
        console.error('PDF proxy error:', error?.code || error?.name, target.href);
        return new NextResponse('Could not fetch the PDF', { status: 502 });
    } finally {
        clearTimeout(timer);
    }
}
