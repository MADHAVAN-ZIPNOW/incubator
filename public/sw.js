// Network first, so an update shows at once; the saved copy of the app's own files is used when offline.
const SHELL = ['/', '/app.js', '/dropdown.js', '/inter.woff2', '/styles.css', '/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open('v10').then(c => c.addAll(SHELL))));
self.addEventListener('fetch', e => {
  if (!SHELL.includes(new URL(e.request.url).pathname)) return;
  // A server error (502 while waking) also falls back to the saved copy, and the app then keeps retrying.
  const saved = () => caches.match(e.request);
  e.respondWith(fetch(e.request).then(async r => (r.status >= 500 && await saved()) || r, saved));
});
