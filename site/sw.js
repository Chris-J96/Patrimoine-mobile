/* Patrimoine (téléphone) : garde l'appli et les dernières données de marché pour l'ouvrir sans réseau.
   Réseau d'abord (4 s max), copie locale sinon. Tes données perso ne passent pas par ici : elles sont dans le stockage local. */
const CACHE = 'patrimoine-mobile-v2';
const BASE = new URL('./', self.location).pathname;
const FILES = ['', 'index.html', 'mobile.js', 'scene3d.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'marche.json'].map(f => BASE + f);
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.filter(f => !f.endsWith('marche.json')))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const doc = e.request.mode === 'navigate' || u.pathname === BASE || u.pathname === BASE + 'index.html';
  const key = doc ? BASE : u.pathname;
  if (!FILES.includes(key)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
      const r = await fetch(doc ? BASE : u.pathname + u.search, { signal: c.signal, cache: 'no-store' });
      clearTimeout(t);
      if (r.ok) cache.put(key, r.clone());
      return r;
    } catch (err) {
      const hit = await cache.match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});
