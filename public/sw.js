// Network first, so an update shows at once; the saved copy of the app's own files is used when offline.
const SHELL = ['/', '/app.js', '/dropdown.js', '/inter.woff2', '/styles.css', '/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open('v7').then(c => c.addAll(SHELL))));
self.addEventListener('fetch', e => {
  if (!SHELL.includes(new URL(e.request.url).pathname)) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
