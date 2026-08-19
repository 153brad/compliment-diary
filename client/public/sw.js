// The build id below is stamped in by scripts/stamp-sw.js from a hash of the
// built output, so every deploy that actually changes the app ships a
// byte-different service worker — which is what makes the browser notice
// there's an update at all — and retires the previous cache on activate.
const CACHE_NAME = "compliment-diary-__BUILD_ID__";
const APP_SHELL = ["/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
});

// No skipWaiting() on install: the new worker deliberately waits so the page
// can offer "새 버전이 있어요" instead of swapping the bundle out from under
// someone mid-sentence. The page sends this once the user accepts.
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return; // diary data must always be fresh from the network

  // HTML documents (the "/" app shell) must always come from the network first:
  // its bundled JS/CSS filenames are content-hashed by the build, so a stale
  // cached HTML can reference asset files that no longer exist after a deploy.
  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Static, content-hashed assets are safe to serve stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
