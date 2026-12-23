// Offline support. The build replaces the two placeholders with a content hash and the list of files.
const CACHE = 'sune-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  // Only this app's caches: other projects can share the same domain.
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('sune-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  // The page itself comes from the network when there is one, so updates arrive at once.
  if (request.mode === 'navigate') e.respondWith(fetch(request).catch(() => caches.match('./', { cacheName: CACHE })))
  else e.respondWith(caches.match(request, { cacheName: CACHE }).then((hit) => hit || fetch(request)))
})
