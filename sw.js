// Service Worker: network-first for pages/scripts/styles/JSON (so every page loads fresh),
// cache-first for static media/fonts/WASM. Never redirects unrelated pages to run.html.
const CACHE = "myfigcraft-v6";
const CORE = [
  "./", "./index.html", "./home.html", "./board.html", "./run.html", "./player.html", "./viewer.html",
  "./frames.html", "./files.html", "./templates.html", "./guides.html", "./download.html", "./about.html",
  "./contact.html", "./privacy-policy.html", "./terms-of-service.html", "./disclaimer.html",
  "./template-dashboard.html", "./template-design-system.html", "./template-glass-and-vectors.html",
  "./template-mobile-app.html", "./template-onboarding-prototype.html",
  "./assets/site.css", "./assets/site.js", "./assets/studio.css", "./assets/studio.js", "./assets/board.js", "./assets/home-viewer.js", "./assets/logo.svg",
  "./assets/commands.json", "./flows.json", "./r49-frames.json", "./assets/r49-hotspots.json", "./assets/r49-pages.json", "./assets/r49-layers.json", "./files.json",
  "./editor/index.html", "./editor/figcraft-web-46858eec654a3805.js",
  "./editor/figcraft-web-7c2672a1fabf0e32_bg.wasm.bin"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.allSettled(CORE.map((u) => cache.add(new Request(u, { cache: "reload" }))))
    ).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isMedia(url) {
  return /\.(webp|png|jpg|jpeg|gif|svg|woff2?|wasm\.bin)$/i.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (isMedia(url)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || new Response(
      "<!doctype html><meta charset=utf-8><title>Offline</title><body style='font-family:system-ui;padding:24px;background:#171717;color:#eee'><h3>Offline</h3><p>Halaman belum tersimpan di cache. Sambungkan internet lalu muat ulang.</p><p><a style='color:#0d99ff' href='./board.html'>Board</a> Â· <a style='color:#0d99ff' href='./run.html'>Studio</a> Â· <a style='color:#0d99ff' href='./home.html'>Beranda</a></p></body>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    )))
  );
});

