// The order app works online: this worker only keeps the app's own shell, so it opens fast and can be installed.
// Orders (/api) always come fresh from the desk and are never kept.
const SHELL = 'campo-app-v2';
const FILES = ['/app/', '/app/app.css', '/app/app.js', '/app/manifest.webmanifest', '/favicon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return;
  // the shell: the newest from the network, the kept copy when there is no network
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(SHELL).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
