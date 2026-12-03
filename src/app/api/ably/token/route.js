import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { createHttpClient } from '@ably/pubsub-server';
import { authOptions } from '../../auth/[...nextauth]/route';

// Tokens are per-request and must never be cached by the CDN.
export const dynamic = 'force-dynamic';

/**
 * Hands the browser a short-lived Ably token.
 *
 * Deliberately open to guests: the live view supports guest reviewers
 * (presentationConfig.allowGuest), and the token grants `subscribe` only, so
 * holding one reveals nothing — the events carry no data, they just tell a
 * client to re-fetch from the authenticated API routes. Publishing stays
 * server-side with the API key, so a client cannot forge a slide change.
 *
 * The token is minted here with @ably/pubsub-server but is consumed by
 * @ably/pubsub-device in the browser, which is correct: the holder is a device,
 * and it must NOT carry an x-ably-clientType=server claim.
 */
export async function GET(request) {
    const apiKey = process.env.ABLY_API_KEY;

    if (!apiKey) {
        return NextResponse.json(
            { error: 'Realtime is not configured' },
            { status: 503, headers: { 'Cache-Control': 'no-store' } }
        );
    }

    // On MAU-priced accounts Ably refuses anonymous device clients outright
    // ("operation not permitted as it requires an identified client"), so every
    // token must name a clientId. It has to be STABLE per person: MAU counts
    // distinct clientIds, so minting a fresh one per page load would burn through
    // the monthly allowance in a single class.
    //
    // Signed-in users are identified by their session id, which the client cannot
    // forge. Guests supply the id the live page keeps in localStorage, namespaced
    // under 'guest:' so a guest cannot claim a real user's id and inflate their
    // usage. clientId does not affect what the token may do — capability below
    // still limits it to subscribe — so this is about billing and attribution.
    const session = await getServerSession(authOptions);
    const guestId = new URL(request.url).searchParams.get('guestId');
    const clientId = session?.user?.id || (guestId ? `guest:${guestId}` : null);

    if (!clientId) {
        return NextResponse.json(
            { error: 'Realtime needs a session or a guestId' },
            { status: 401, headers: { 'Cache-Control': 'no-store' } }
        );
    }

    try {
        const ably = createHttpClient(apiKey);

        const tokenRequest = await ably.auth.createTokenRequest({
            // 'topic:*' matches topic:<id>. Ably wildcards replace whole
            // colon-delimited segments, so 'topic_*' would be a literal channel
            // name matching nothing, and every subscribe would be refused.
            capability: { 'topic:*': ['subscribe'] },
            ttl: 2 * 60 * 60 * 1000, // 2h, comfortably longer than a session; the SDK renews on its own
            clientId,
        });

        return NextResponse.json(tokenRequest, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
        console.error('[realtime] could not create token request:', err?.message || err);
        return NextResponse.json(
            { error: 'Could not create realtime token' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}
