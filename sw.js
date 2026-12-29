const CACHE_NAME = "outfia-v10-editorial";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./style.css?v=10",
  "./app.js",
  "./pwa-install.js",
  "./wardrobe-storage.js",
  "./cookie-consent.js",
  "./auth-client.js",
  "./auth.js",
  "./admin.html",
  "./admin.js",
  "./confidentialite.html",
  "./cookies.html",
  "./legal.css",
  "./manifest.json",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("outfia-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== "GET" || requestUrl.origin !== self.location.origin || requestUrl.pathname.startsWith("/api/")) return;
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(event.request, { ignoreSearch: true })))
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(event.request)).then((cached) => {
      if (cached) return cached;
      return fetch(event.request);
    })
  );
});
