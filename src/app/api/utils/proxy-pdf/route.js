import { NextResponse } from 'next/server';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const url = searchParams.get('url');

    if (!url) {
        return new NextResponse('Missing URL parameter', { status: 400 });
    }

    let target;
    try {
        target = new URL(url);
    } catch {
        return new NextResponse('Invalid URL', { status: 400 });
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        return new NextResponse('Invalid URL', { status: 400 });
    }

    try {
        const response = await fetch(target, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });

        if (!response.ok) {
            console.error(`PDF Proxy Upstream Error: ${response.status} ${response.statusText} for ${url}`);
            return new NextResponse(`Failed to fetch PDF: ${response.statusText}`, { status: response.status });
        }

        const buffer = await response.arrayBuffer();

        // Always served as a PDF. Passing the upstream type through let anyone serve their own HTML
        // and scripts from this site's origin with a crafted link. react-pdf reads the bytes either way.
        return new NextResponse(buffer, {
            headers: {
                'Content-Type': 'application/pdf',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'public, max-age=3600',
            },
        });
    } catch (error) {
        console.error('PDF Proxy Internal Error:', error);
        return new NextResponse(`Internal Server Error: ${error.message}`, { status: 500 });
    }
}
