// Lets the Android app start without a connection. Online, it always shows the newest game.
// vite.config.ts puts two constants above this: PAGE, the built index.html, and FILES, what it loads.
const CACHE = 'game';
const PATIENCE = 5000;

const kept = () => new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

async function newest(request) {
  try {
    const answer = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(PATIENCE) });
    return answer.ok ? answer : kept();
  } catch {
    return kept();
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  const wanted = new Set(FILES.map((file) => new URL(file, self.registration.scope).href));
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode === 'navigate') event.respondWith(newest(request));
  else if (request.url.startsWith(`${self.registration.scope}assets/`)) {
    event.respondWith(caches.match(request, { ignoreVary: true }).then((file) => file ?? fetch(request)));
  }
});
