import { createHttpClient } from '@ably/pubsub-server';

// Server-side publishing only. Kept in its own module so ABLY_API_KEY is never
// reachable from a client bundle.
//
// This must be @ably/pubsub-server, not @ably/pubsub-device and not the old `ably`
// package: accounts on MAU pricing reject the v2 `ably` package outright (error
// 40168), and the server factory also marks this traffic as server traffic, which
// is exempt from monthly-active-user counting. Authenticating with the API key is
// what makes that declaration stick — a token-authenticated server would need a
// signed x-ably-clientType=server claim, which we neither issue nor need.
//
// Channel names use 'topic:<id>', not 'topic_<id>': Ably capability wildcards only
// replace whole colon-delimited segments, so the token route's 'topic:*' depends on
// that colon. Changing the separator here silently breaks every subscriber.

let client = null;

function getClient() {
    const apiKey = process.env.ABLY_API_KEY;
    if (!apiKey) return null;
    if (!client) client = createHttpClient(apiKey);
    return client;
}

export function hasRealtimeCredentials() {
    return Boolean(process.env.ABLY_API_KEY);
}

/**
 * Fire-and-forget notification to everyone watching a topic.
 *
 * This is a single HTTPS POST to Ably (~tens of ms). It deliberately does NOT
 * open a websocket from the serverless function, which is what made the old
 * Supabase broadcast need a 2.5s safety timeout on every slide change.
 *
 * Never throws: a realtime outage must not fail the write that already succeeded.
 * Clients carry a heartbeat poll for exactly this case.
 *
 * @returns {Promise<boolean>} whether the event was published
 */
export async function publishTopicEvent(topicId, event, payload = {}) {
    const ably = getClient();

    if (!ably) {
        console.warn('[realtime] ABLY_API_KEY is not set — skipping publish of', event);
        return false;
    }

    try {
        await ably.channels
            .get(`topic:${topicId}`)
            .publish(event, { ...payload, timestamp: Date.now() });
        return true;
    } catch (err) {
        console.error('[realtime] failed to publish', event, '-', err?.message || err);
        return false;
    }
}
