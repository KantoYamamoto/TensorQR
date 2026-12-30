// Only cache this project's static resources. Gallery data is never cached here.
const prefix = "tensorqr-web:";
const cacheName = prefix + "21";
const files = [
  "./", "index.html", "demo.html", "playground.html", "credits.html", "style.css", "creator.css", "manifest.webmanifest",
  "playground.css", "playground.js", "assets/hotdogs.jpg", "assets/nigiri.jpg",
  "assets/cat-black.jpg", "assets/cat-ginger.jpg", "assets/mug.jpg", "assets/mug-red.jpg",
  "assets/pizza.jpg", "assets/strawberries.jpg", "assets/cat.jpg", "assets/mountains.jpg",
  "app.js", "view.js", "qr-worker.js", "creator.js", "media.js", "mobile.js", "gallery.js", "qr.js", "qr-format.js", "model.js", "samples.js",
  "vendor/jsQR.js", "vendor/qrcode.js", "vendor/qrcode-LICENSE.txt", "vendor/jsQR-LICENSE.txt",
  "vendor/lucide-LICENSE.txt", "assets/logo.svg", "assets/icons.svg",
  "assets/sample-03.jpg", "assets/sample-04.jpg", "assets/sample-05c.jpg", "assets/sample-07.jpg",
  "assets/sample-10.jpg", "assets/sample-13.jpg", "assets/hotdog.jpg", "assets/sushi.jpg", "assets/tiny-curry.txt",
  "examples/tensorqr.png", "examples/curry.png", "examples/hotdog.png", "examples/hotdog-maybe.png", "examples/sushi.png",
  "examples/cat.png", "examples/mug.png", "examples/food.png", "examples/mobileFood.png"
];
const assets = new Set(files.map(path => new URL(path, self.registration.scope).href));

// Tiny CNN users don't need the 4 MB embedder or its WebAssembly runtime.
const mobile = new Set([
  "worker.js", "litert.js", "wasm-utils.js", "litert_wasm_compat_internal.js",
  "litert_wasm_compat_internal.wasm", "mobilenet_v3_small.tflite"
].map(file => new URL("vendor/mobile/" + file, self.registration.scope).href));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // Refresh every file together, even if the HTTP cache still holds the previous UI.
    await cache.addAll([...assets].map(url => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  url.hash = "";
  if (event.request.method !== "GET" || (!assets.has(url.href) && !mobile.has(url.href))) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(url.href);
    if (hit) return hit;
    const response = await fetch(event.request);
    if (response.ok && mobile.has(url.href)) {
      // Storage quotas must not prevent online classification.
      try { await cache.put(url.href, response.clone()); } catch { /* Online only. */ }
    }
    return response;
  })());
});
