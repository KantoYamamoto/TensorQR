// Only cache this project's static resources. Gallery data is never cached here.
const prefix = "tensorqr-web:";
const cacheName = prefix + "37";
const files = [
  "./", "index.html", "demo.html", "playground.html", "credits.html", "style.css", "creator.css", "manifest.webmanifest",
  "playground.css", "playground.js", "assets/hotdogs.jpg", "assets/nigiri.jpg",
  "assets/cat-black.jpg", "assets/cat-ginger.jpg", "assets/mug.jpg", "assets/mug-red.jpg",
  "assets/pizza.jpg", "assets/strawberries.jpg", "assets/cat.jpg", "assets/mountains.jpg",
  "app.js", "view.js", "offline.js", "offline.html", "qr-worker.js", "creator.js", "media.js", "gallery.js", "qr.js", "qr-format.js", "model.js",
  "compact.js", "inspection.js", "base44.js", "food-model.js", "presets.js",
  "vendor/lucide-LICENSE.txt", "assets/logo.svg", "assets/tensorqr-technical.jpg", "assets/icons.svg",
  "assets/sample-03.jpg", "assets/sample-04.jpg", "assets/sample-05c.jpg", "assets/sample-07.jpg",
  "assets/sample-10.jpg", "assets/sample-13.jpg", "assets/hotdog.jpg", "assets/sushi.jpg", "assets/tiny-curry.txt",
  "examples/tensorqr.png", "examples/curry.png", "examples/hotdog.png", "examples/hotdog-maybe.png", "examples/sushi.png",
  "assets/crack-1.jpg", "assets/crack-2.jpg", "assets/plain-1.jpg", "assets/plain-2.jpg",
  "assets/bolt-1.jpg", "assets/bolt-2.jpg", "assets/other-1.jpg", "assets/other-2.jpg",
  "examples/crack.png", "examples/bolt.png",
  "examples/cat.png", "examples/mug.png", "examples/food.png",
  "embedded.html", "embedded/app.js", "embedded/style.css", "embedded/models.json",
  "embedded/validation.js", "embedded/field.js",
  "embedded/inspection-cnn.wasm", "embedded/inspection-edge.wasm",
  "embedded/inspection-lines.wasm", "embedded/inspection-rings.wasm",
  "embedded/inspection-diagonal.wasm", "embedded/inspection-strips.wasm", "embedded/inspection-bands.wasm",
  "embedded/inspection-slant.wasm", "embedded/inspection-tint.wasm", "embedded/inspection-axis.wasm", "embedded/inspection-center.wasm", "embedded/inspection-stream.wasm", "embedded/stream.jpg",
  "embedded/current.wasm", "embedded/unary.wasm", "embedded/packed.wasm", "embedded/folded.wasm", "embedded/tiny.wasm",
  "embedded/banana-web.wasm", "embedded/banana-linear.wasm", "embedded/banana-one.wasm", "embedded/banana-int.wasm",
  "research/qr/image.js", "research.html", "research/app.js", "research/banana.png",
  "research/banana2.png", "research/catalog.js", "research/legacy/hotdog/alt/vote.js",
  "research/legacy/hotdog/cnn/model.js", "research/legacy/hotdog/detail.js", "research/legacy/hotdog/features.js",
  "research/legacy/hotdog/fine/features.js", "research/legacy/hotdog/fine/texture.js", "research/legacy/hotdog/model.js",
  "research/legacy/hotdog/texture.js", "research/legacy/lab/linear.js", "research/legacy/lab/pack.js",
  "research/legacy/lab/runtime.js", "research/legacy/lab/views.js", "research/legacy/model.js",
  "research/objects/legacy.js", "research/objects/model.js", "research/objects/representation.js",
  "research/objects/shape.js", "research/objects/spatial.js", "research/qr/common.js",
  "research/qr/read.js", "research/qr/write.js", "research/reader.js",
  "research/resize.js", "research/results.json", "research/style.css"
];
const assets = new Set(files.map(path => new URL(path, self.registration.scope).href));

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
  if (event.request.mode === "navigate") url.search = "";
  if (event.request.method !== "GET" || !assets.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(url.href)) || fetch(event.request);
  })());
});
