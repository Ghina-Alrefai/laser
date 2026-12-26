/* Offline support for the app files: network first, cached copy when offline. Data lives in localStorage (js/cloud.js), not here. */
const CACHE = 'plm-v2.2.0';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest', 'assets/logo.png', 'assets/icon-192.png',
  'js/main.js', 'js/core.js', 'js/store.js', 'js/calc.js', 'js/ui.js', 'js/views.js', 'js/analysis.js',
  'js/forms.js', 'js/txform.js', 'js/excel.js', 'js/cloud.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!sameOrigin && !font) return;
  if (sameOrigin && url.pathname.endsWith('/data/seed.json')) return;
  // The API (sign-in, sync) is never cached: the app keeps its own offline copy of the data.
  if (sameOrigin && url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
