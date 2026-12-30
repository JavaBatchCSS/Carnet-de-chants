// Hors connexion : l'application et les paroles restent disponibles sans réseau (l'audio demande le réseau).
const CACHE = 'carnet-__VERSION__';
const FILES = ['./', 'index.html', 'assets/style.css', 'assets/app.js', 'data/carnet-data.js', 'data/stats.js', 'assets/vendor/abcjs-basic-min.js', 'assets/img/fsggb.png', 'assets/img/icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('carnet-') && k !== CACHE && k !== 'carnet-pages').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // La page d'entrée ignore ses paramètres (?p=…) ; l'éditeur audio n'est jamais mis en cache.
  if (/audio-editor|public\/|data\/audio\/|\.pdf$/.test(url.pathname)) return;
  // Les pages du carnet sont gardées dès qu'on les a vues.
  if (url.pathname.includes('/data/carnet/')) {
    e.respondWith(caches.open('carnet-pages').then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  // Avec du réseau on prend toujours la dernière version ; la copie gardée sert hors connexion ou si le réseau traîne (3 s).
  const kept = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(new Promise((done, fail) => {
    const slow = setTimeout(() => kept().then((hit) => hit && done(hit)), 3000);
    fetch(e.request.url, { cache: 'no-cache' }).then((res) => { if (!res.ok) throw new Error(res.status); clearTimeout(slow); done(res); })
      .catch((err) => { clearTimeout(slow); kept().then((hit) => (hit ? done(hit) : fail(err))); });
  }));
});
