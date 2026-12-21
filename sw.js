/**
 * SalaryHub Service Worker - Offline PWA Support
 * Version 1.0.0
 */

const CACHE_NAME = 'salaryhub-v67';
const STATIC_ASSETS = [
    './',
    './index.html',
    './style.css',
    './app.js',
    './manifest.json',
    './manifest.webmanifest',
    './favicon.ico',
    './favicon.svg',
    './favicon-32x32.png',
    './favicon-16x16.png',
    './apple-touch-icon.png',
    './apple-touch-icon-precomposed.png',
    './icon-192.png',
    './icon-512.png',
    './icons/favicon.png',
    './icons/icon.svg',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/apple-touch-icon.png',
    './icons/apple-touch-icon-180x180.png',
    'https://unpkg.com/lucide@latest',
    'https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Prompt:wght@300;400;500;600;700&display=swap'
];

// 1. Install Event - Cache Core Assets
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            console.log('[ServiceWorker] Pre-caching offline assets');
            // Cache local assets reliably
            for (const url of STATIC_ASSETS) {
                try {
                    await cache.add(url);
                } catch (err) {
                    console.warn(`[ServiceWorker] Could not pre-cache: ${url}`, err);
                }
            }
        }).then(() => self.skipWaiting())
    );
});

// 2. Activate Event - Clean Up Outdated Caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cache) => {
                    if (cache !== CACHE_NAME) {
                        console.log('[ServiceWorker] Clearing old cache:', cache);
                        return caches.delete(cache);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// 3. Fetch Event - Stale-While-Revalidate / Cache First with Network Fallback
self.addEventListener('fetch', (event) => {
    // Only handle GET requests
    if (event.request.method !== 'GET') return;

    const requestUrl = new URL(event.request.url);

    // Never intercept or cache Push API requests
    if (requestUrl.pathname.startsWith('/api/')) return;

    // For same-origin resources & CDN libraries
    const isSameOrigin = requestUrl.origin === self.location.origin;
    event.respondWith(
        caches.match(event.request)
            .then((exactMatch) => exactMatch || (isSameOrigin ? caches.match(event.request, { ignoreSearch: true }) : undefined))
            .then((cachedResponse) => {
                const fetchPromise = fetch(event.request)
                    .then((networkResponse) => {
                        if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
                            const responseToCache = networkResponse.clone();
                            const cacheKey = isSameOrigin && requestUrl.search
                                ? new Request(requestUrl.origin + requestUrl.pathname, { method: 'GET' })
                                : event.request;
                            caches.open(CACHE_NAME).then((cache) => {
                                cache.put(cacheKey, responseToCache).catch(() => {});
                            });
                        }
                        return networkResponse;
                    })
                    .catch(async () => {
                        // If network fails and no cache, fallback for html navigation or return valid 503 Response
                        if (event.request.mode === 'navigate') {
                            const shell = await caches.match('./index.html', { ignoreSearch: true });
                            if (shell) return shell;
                        }
                        return new Response('Offline', { status: 503, statusText: 'Offline' });
                    });

                // Return cached response immediately if exists, otherwise wait for network
                return cachedResponse || fetchPromise;
            })
    );
});

// 4. Web Push - Show daily OT reminder even when the app is not open
self.addEventListener('push', (event) => {
    let payload = {};
    try {
        if (event.data) payload = event.data.json() || {};
    } catch (err) {
        payload = {};
    }
    const title = (typeof payload.title === 'string' && payload.title) ? payload.title : 'SalaryHub';
    const body = (typeof payload.body === 'string' && payload.body)
        ? payload.body
        : 'วันนี้คุณทำโอทีหรือไม่? แตะเพื่อบันทึก';
    event.waitUntil(
        self.registration.showNotification(title, {
            body,
            icon: './icon-192.png',
            badge: './icon-192.png',
            tag: 'salaryhub-ot-reminder',
            data: { url: './' },
            vibrate: [200, 100, 200]
        })
    );
});

// 5. Notification Click - Focus an existing app window or open the app
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil((async () => {
        const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windowClients) {
            try {
                if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
                    return client.focus();
                }
            } catch (err) {
                // Ignore malformed client URLs and keep looking
            }
        }
        if (self.clients.openWindow) return self.clients.openWindow('./');
    })());
});

// 6. Push Subscription Change - Re-subscribe and tell the backend about the new endpoint
self.addEventListener('pushsubscriptionchange', (event) => {
    event.waitUntil((async () => {
        try {
            const oldSubscription = event.oldSubscription;
            const oldEndpoint = oldSubscription && oldSubscription.endpoint;
            if (!oldEndpoint) return;
            const keyResponse = await fetch('/api/push/public-key', {
                headers: { Accept: 'application/json' },
                cache: 'no-store'
            });
            if (!keyResponse || !keyResponse.ok) return;
            const keyData = await keyResponse.json();
            if (!keyData || typeof keyData.publicKey !== 'string' || !keyData.publicKey) return;
            const applicationServerKey = urlBase64ToUint8Array(keyData.publicKey);
            const oldOptions = oldSubscription.options || {};
            const subscribeOptions = {
                userVisibleOnly: typeof oldOptions.userVisibleOnly === 'boolean' ? oldOptions.userVisibleOnly : true,
                applicationServerKey
            };
            let subscription = event.newSubscription || null;
            if (!subscription) {
                subscription = await self.registration.pushManager.subscribe(subscribeOptions);
            }
            if (!subscription || !subscription.endpoint) return;
            const data = typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription;
            const payload = {
                oldEndpoint,
                subscription: {
                    endpoint: subscription.endpoint,
                    expirationTime: data.expirationTime === undefined ? null : data.expirationTime,
                    keys: {
                        p256dh: data.keys && data.keys.p256dh,
                        auth: data.keys && data.keys.auth
                    }
                }
            };
            const resubscribeResponse = await fetch('/api/push/resubscribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (resubscribeResponse && resubscribeResponse.ok) {
                try {
                    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
                    for (const client of windowClients) {
                        if (client && typeof client.postMessage === 'function') {
                            client.postMessage({
                                type: 'salaryhub-push-endpoint-changed',
                                oldEndpoint,
                                endpoint: subscription.endpoint
                            });
                        }
                    }
                } catch (notifyErr) {
                    // Best effort; the app also reconciles on open/visibilitychange.
                }
            }
        } catch (err) {
            // Best effort: the app reconciles the subscription next time it opens.
        }
    })());
});

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}
