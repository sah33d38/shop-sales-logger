/* Shop Sales Logger - service worker */
const CACHE = 'shop-logger-v10';
const FIREBASE_BASE = 'https://www.gstatic.com/firebasejs/10.8.0/';
const FIREBASE_ENTRY = [
  FIREBASE_BASE + 'firebase-app.js',
  FIREBASE_BASE + 'firebase-auth.js',
  FIREBASE_BASE + 'firebase-firestore.js'
];

async function cacheModule(url, cache, seen) {
  if (seen.has(url)) return;
  seen.add(url);
  const res = await fetch(url);
  if (!res.ok) return;
  await cache.put(url, res.clone());
  const text = await res.text();
  const re = /(?:from|import)\s*\(?\s*["']([^"']+\.js)["']/g;
  let m;
  const next = [];
  while ((m = re.exec(text))) {
    let u;
    try { u = new URL(m[1], url).href; } catch (e) { continue; }
    if (u.startsWith(FIREBASE_BASE)) next.push(u);
  }
  for (const u of next) { try { await cacheModule(u, cache, seen); } catch (e) { } }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try { await cache.add(new Request('./', { cache: 'reload' })); } catch (e) { }
    try { await cache.add(new Request('./index.html', { cache: 'reload' })); } catch (e) { }
    for (const f of ['./manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png']) {
      try { await cache.add(new Request(f, { cache: 'reload' })); } catch (e) { }
    }
    const seen = new Set();
    for (const u of FIREBASE_ENTRY) { try { await cacheModule(u, cache, seen); } catch (e) { } }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then(r => { clearTimeout(t); resolve(r); }, e => { clearTimeout(t); reject(e); });
  });
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetchWithTimeout(req, 5000);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' ? ((await cache.match('./index.html')) || (await cache.match('./'))) : null);
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.href.startsWith(FIREBASE_BASE)) {
    event.respondWith(cacheFirst(req));
  } else if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(req));
  }
});
