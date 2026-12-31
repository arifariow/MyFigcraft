// Minimal service worker: cache app shell + FigCraft WASM assets for offline after first load.
const CACHE = "myfigcraft-v1";
const CORE = [
  "./", "./index.html", "./home.html", "./board.html", "./run.html", "./player.html", "./frames.html", "./files.html", "./templates.html", "./guides.html",
  "./assets/site.css", "./assets/site.js", "./assets/studio.css", "./assets/board.js", "./assets/logo.svg",
  "./assets/commands.json", "./flows.json", "./r49-frames.json", "./assets/r49-hotspots.json", "./files.json",
  "./editor/index.html", "./editor/figcraft-web-46858eec654a3805.js",
  "./editor/figcraft-web-7c2672a1fabf0e32_bg.wasm.bin"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(CORE.map(u => new Request(u, { cache: "reload" })))).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Network-first for project files & JSON (so auto-sync updates appear quickly), cache fallback offline
  if (/\.(figcraft|json)$/i.test(url.pathname) || url.pathname.endsWith("/run.html")) {
    event.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }
  // Cache-first for static assets (WASM, JS, CSS, images)
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match("./run.html")))
  );
});
