/* Navlog Builder offline support.
   App files: network first (with a short timeout), saved copy when there is no signal.
   Chart tiles: saved copy first, kept across app updates, trimmed to the newest 4,000.
   Weather, winds, terrain: network first, last copy when offline. */
const APP = 'navlog-1.2', TILES = 'navlog-tiles', DATA = 'navlog-data', TILE_MAX = 4000;
const CORE = ['./', './index.html', './airports.json', './navaids.json', './aptinfo.json', './lm/index.json', './pdf-lib.min.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== TILES && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isTile = u => u.hostname === 'tiles.arcgis.com' && u.pathname.includes('/tile/');
const isData = u => u.hostname.endsWith('open-meteo.com') || /\/weather\/(metars|tafs)\.json$/.test(u.pathname);
function timeout(ms) { return new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms)); }
async function trimTiles() {
  const c = await caches.open(TILES), keys = await c.keys();
  if (keys.length > TILE_MAX) await Promise.all(keys.slice(0, keys.length - TILE_MAX).map(k => c.delete(k)));
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (isTile(u)) {
    e.respondWith(caches.open(TILES).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { c.put(req, r.clone()); if (Math.random() < 0.05) trimTiles(); } return r; }))));
    return;
  }
  const store = isData(u) ? DATA : u.origin === self.location.origin ? APP : null;
  if (!store) return;
  /* the network copy is saved even if it arrives after the timeout, so the next open is up to date */
  const net = fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(store).then(c => c.put(req, copy)); } return r; });
  e.respondWith(Promise.race([net, timeout(isData(u) ? 8000 : 4000)])
    .catch(() => caches.open(store).then(c => c.match(req, { ignoreSearch: store === APP })).then(r => r || net.catch(() => req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
/* The app asks the worker to save chart tiles for a route */
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type !== 'save-tiles') return;
  const port = e.ports && e.ports[0];
  e.waitUntil((async () => {
    const c = await caches.open(TILES); let done = 0, saved = 0, failed = 0;
    for (let i = 0; i < m.urls.length; i += 6) {
      await Promise.all(m.urls.slice(i, i + 6).map(async url => {
        try { if (await c.match(url)) { saved++; return; } const r = await fetch(url, { mode: 'cors' }); if (r.ok) { await c.put(url, r); saved++; } else if (r.status !== 404) failed++; } catch (err) { failed++; }
        done++;
      }));
      if (port) port.postMessage({ done: Math.min(done, m.urls.length), total: m.urls.length, saved, failed });
    }
    if (port) port.postMessage({ done: m.urls.length, total: m.urls.length, saved, failed, finished: true });
  })());
});
