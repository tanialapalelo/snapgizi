// Snapgizi service worker. It exists so Chrome offers "Add to Home screen";
// it deliberately caches nothing, so a phone never shows stale meals or an
// old build. Every request goes to the network.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => event.respondWith(fetch(event.request)))
