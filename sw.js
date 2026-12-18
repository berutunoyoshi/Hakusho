/* オフライン用サービスワーカー：初回アクセス時に全ファイル（図表を含む）を保存 */
const CACHE = 'hakusho-r8-bfdf80c640';
const CORE = ['./', './index.html', './style.css', './app.js', './data.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const FIGS = ['./figs-p1c1.js', './figs-p1c2.js', './figs-p2c1.js', './figs-p2c2.js', './figs-p2c3.js', './figs-p2c5.js', './figs-p2c6.js', './figs-p2c7.js', './figs-p2c8.js', './figs-p2c9.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(CORE);
    // 図表は1つずつ（失敗しても本文は使えるように）
    for (const f of FIGS) { try { await c.add(f); } catch (err) { } }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok && new URL(e.request.url).origin === location.origin) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
