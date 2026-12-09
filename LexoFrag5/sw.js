// Minimal service worker: makes the app installable and keeps the shell available offline.
// Supabase calls are cross-origin, so they are never cached: data is always live.
const CACHE = "lexofrag-shell-v6";
const SHELL = [
  "./", "./index.html", "./shop.html", "./about.html", "./login.html", "./dashboard.html", "./orders.html",
  "./byredo-theme.css", "./manifest.webmanifest",
  "./js/supabase.min.js", "./js/supabase-api.js", "./js/common.js", "./js/layout.js", "./js/store.js", "./js/auth.js", "./js/login.js", "./js/dashboard.js", "./js/orders.js",
  "./images/logo.png", "./images/icon-192.png", "./images/icon-512.png"
];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r && r.status === 200) {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
    }
    return r;
  }).catch(() => caches.match(e.request)));
});
