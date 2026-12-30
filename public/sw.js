const CACHE_NAME = 'low-elo-chess-v3';
const RELATIVE_PRECACHE = [
  '',
  'index.html',
  'manifest.webmanifest',
  'icon.svg',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'stockfish/stockfish-19-lite-single.js',
  'stockfish/stockfish-19-lite-single.wasm',
];

function getScopeUrl() {
  return self.registration.scope || `${self.location.origin}/`;
}

self.addEventListener('install', (event) => {
  const scope = getScopeUrl();
  const urls = RELATIVE_PRECACHE.map((p) => new URL(p, scope).toString());
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(urls.map((u) => cache.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache live Chess.com API requests
  if (url.hostname === 'api.chess.com') {
    return;
  }

  // Only handle same-origin assets
  if (url.origin !== self.location.origin) {
    return;
  }

  const scope = getScopeUrl();
  const indexUrl = new URL('index.html', scope).toString();
  const rootUrl = new URL('', scope).toString();

  // Network-first for HTML navigation so rebuilt deployments never hit stale asset hashes
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(indexUrl, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(indexUrl).then((r) => r || caches.match(rootUrl)))
    );
    return;
  }

  // Cache-first for hashed JS/CSS chunks, icons, and Stockfish WASM
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return response;
      });
    })
  );
});
