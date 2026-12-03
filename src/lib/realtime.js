'use client';

// Ably is imported dynamically, inside the browser-only path below. Two reasons:
//   1. Next renders client components on the server too, and the browser build of
//      Ably warns at import time when it is loaded on Node ("this distribution of
//      Ably is intended for browsers"). A static import puts that in every cold
//      start's logs and ships Ably in the SSR bundle for no reason.
//   2. It keeps Ably out of the initial page JS, which students load on phones.
//
// The package must be @ably/pubsub-device, not @ably/pubsub-server and not the old
// `ably` package: accounts on MAU pricing reject the v2 `ably` package outright
// (error 40168), and the device factory is what marks these as end-user clients.
//
// The modular entry is used rather than the root one: it is real ESM, so webpack
// parses it, and it keeps the bundle small by only pulling in the plugins named below.

let clientPromise = null;
let warnedOffline = false;

// name -> { channel, handlers: Set } so a channel is only detached once the last
// subscriber on the page has gone away.
const attached = new Map();

function getClient() {
    if (typeof window === 'undefined') return Promise.resolve(null);

    if (!clientPromise) {
        // Same key the live page uses for guest identity, so one person keeps one
        // clientId across visits instead of counting as a new monthly active user.
        const guestId =
            typeof localStorage !== 'undefined' ? localStorage.getItem('presentation_guest_id') : null;
        const authUrl = guestId
            ? `/api/ably/token?guestId=${encodeURIComponent(guestId)}`
            : '/api/ably/token';

        clientPromise = (async () => {
            const { createClient, WebSocketTransport, XHRPolling, FetchRequest } =
                await import('@ably/pubsub-device/modular');

            const client = createClient({
                // The API key never reaches the browser: the client fetches a
                // short-lived, subscribe-only token from our own route instead.
                //
                // The guestId rides along because MAU-priced accounts reject
                // anonymous clients. Signed-in users are identified server-side
                // from their session and this parameter is ignored for them.
                authUrl,
                closeOnUnload: true,
                // XHRPolling is a deliberate fallback: campus wi-fi and captive
                // portals sometimes block websockets, and a student who cannot
                // connect would otherwise sit on the heartbeat all session.
                plugins: { WebSocketTransport, XHRPolling, FetchRequest },
            });

            client.connection.on((stateChange) => {
                if (stateChange.current === 'failed' || stateChange.current === 'suspended') {
                    if (!warnedOffline) {
                        warnedOffline = true;
                        console.warn(
                            `[realtime] connection ${stateChange.current} — falling back to the heartbeat poll.`,
                            stateChange.reason?.message || ''
                        );
                    }
                } else if (stateChange.current === 'connected') {
                    warnedOffline = false;
                }
            });

            return client;
        })().catch((err) => {
            // Never let a realtime failure take the page down; the heartbeat covers it.
            console.warn('[realtime] could not start Ably — falling back to the heartbeat poll.', err?.message || err);
            clientPromise = null;
            return null;
        });
    }

    return clientPromise;
}

// The ':' is load-bearing — do not "tidy" it to an underscore. Ably capability
// wildcards replace whole colon-delimited segments only, so 'topic:*' matches
// topic:<id> but 'topic_*' would be read as a literal channel named "topic_*"
// and match nothing. Keep this in step with the capability in /api/ably/token.
export function topicChannelName(topicId) {
    return `topic:${topicId}`;
}

/**
 * Subscribe to events on a topic's channel.
 *
 * Returns synchronously so it drops straight into a useEffect cleanup, even though
 * the client loads asynchronously underneath.
 *
 * @param {string} topicId
 * @param {Record<string, (message: any) => void>} handlers  event name -> callback
 * @returns {() => void} cleanup
 */
export function subscribeTopic(topicId, handlers) {
    if (typeof window === 'undefined' || !topicId) return () => {};

    const name = topicChannelName(topicId);
    const entries = Object.entries(handlers);

    let cancelled = false;
    let teardown = null;

    (async () => {
        const client = await getClient();
        if (!client || cancelled) return;

        let entry = attached.get(name);
        if (!entry) {
            entry = { channel: client.channels.get(name), count: 0 };
            attached.set(name, entry);
        }
        entry.count += 1;

        entries.forEach(([event, fn]) => entry.channel.subscribe(event, fn));

        teardown = () => {
            entries.forEach(([event, fn]) => entry.channel.unsubscribe(event, fn));
            entry.count -= 1;
            if (entry.count <= 0) {
                attached.delete(name);
                entry.channel.detach();
            }
        };

        // The effect may have been cleaned up while the client was still loading.
        if (cancelled) teardown();
    })();

    return () => {
        cancelled = true;
        if (teardown) teardown();
    };
}

/**
 * Safety net for when realtime is unavailable: re-run `fn` on a slow interval,
 * but never while the tab is hidden, and catch up immediately on refocus.
 *
 * 45s is far too slow to drive slide sync on its own — it exists so the live view
 * degrades instead of freezing, without the request volume of real polling.
 *
 * @returns {() => void} cleanup
 */
export function startHeartbeat(fn, intervalMs = 45000) {
    if (typeof document === 'undefined') return () => {};

    let timer = null;

    const stop = () => {
        if (timer) {
            clearInterval(timer);
            timer = null;
        }
    };

    const start = () => {
        if (!timer) timer = setInterval(fn, intervalMs);
    };

    const onVisibilityChange = () => {
        if (document.hidden) {
            stop();
        } else {
            fn(); // catch up on whatever was missed while hidden
            start();
        }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) start();

    return () => {
        stop();
        document.removeEventListener('visibilitychange', onVisibilityChange);
    };
}
