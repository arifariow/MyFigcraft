// Home: embed the real official FigCraft editor synced with PAIISOL-Service-Hub-r49.figcraft.
// Same visual as figcraft.net/editors/figcraft/, with PAIISOL project auto-opened.
// Ephemeral scribble overlay (never saved; cleared on refresh). Edit stays in Studio (run.html).
(function () {
  var card = document.getElementById("editor-card");
  var frame = document.getElementById("editor-frame");
  var skel = document.getElementById("he-skeleton");
  var loaderTitle = document.getElementById("he-loader-title");
  var bar = document.getElementById("he-progress");
  var statusEl = document.getElementById("he-status");
  var modeView = document.getElementById("he-mode-view");
  var modePen = document.getElementById("he-mode-pen");
  var clearBtn = document.getElementById("he-pen-clear");
  var undoBtn = document.getElementById("he-pen-undo");
  var canvas = document.getElementById("he-canvas");
  if (!card || !frame) return;

  var PROJECT_PATH = "projects/PAIISOL-Service-Hub-r49.figcraft";
  var api = null, ready = false, opened = false;
  var penOn = false, strokes = [], drawing = null;
  var dpr = Math.min(2, window.devicePixelRatio || 1);

  function setStatus(t) { if (statusEl) statusEl.textContent = t; }
  function setProgress(v) {
    if (bar) bar.style.transform = "scaleX(" + Math.max(0, Math.min(100, v)) / 100 + ")";
  }

  function getApi() {
    try {
      var w = frame.contentWindow;
      if (w && w.figcraft && typeof w.figcraft.execute === "function") return w.figcraft;
    } catch (e) {}
    return null;
  }

  function postHostHello() {
    if (!frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: "figcraft:host", version: "1", handoff: false }, window.location.origin);
    } catch (e) {}
  }

  var bytesPromise = null;
  function fetchProject() {
    if (!bytesPromise) {
      bytesPromise = fetch("./" + PROJECT_PATH, { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
    }
    return bytesPromise;
  }

  function openProject() {
    if (opened) return;
    opened = true;
    setStatus("Membuka PAIISOL-Service-Hub-r49.figcraft…");
    fetchProject().then(function (buf) {
      var u8 = new Uint8Array(buf.slice(0));
      var w = frame.contentWindow;
      // Official control API first, host postMessage fallback
      var tryApi = function () {
        var a = getApi();
        if (a && typeof a.openFile === "function") {
          return a.openFile("PAIISOL-Service-Hub-r49.figcraft", u8).then(function () {
            try { a.execute("view.zoomFit", {}); } catch (e) {}
            setStatus("PAIISOL r49 terbuka di editor · read-only pratinjau");
          });
        }
        return Promise.reject(new Error("no openFile"));
      };
      tryApi().catch(function () {
        postHostHello();
        if (w) w.postMessage({ type: "figcraft:open", name: "PAIISOL-Service-Hub-r49.figcraft", bytes: u8 }, window.location.origin);
        setStatus("PAIISOL r49 dikirim ke editor");
      });
    }).catch(function (e) {
      setStatus("Gagal memuat project: " + (e && e.message ? e.message : e));
    });
  }

  // ---- Readiness (same signals figcraft.net uses) ----
  window.addEventListener("message", function (ev) {
    if (ev.origin !== window.location.origin) return;
    if (ev.source !== frame.contentWindow) return;
    var d = ev.data;
    if (!d || typeof d.type !== "string") return;
    if (d.type === "figcraft:ready") { ready = true; postHostHello(); openProject(); }
    if (d.type === "figcraft:failed") { setStatus("Editor error: " + (d.error || "?")); }
  });

  function checkReady() {
    if (ready) return;
    try {
      var doc = frame.contentDocument;
      if (doc) {
        var loader = doc.getElementById("figcraft_loading");
        var gone = !loader || !loader.isConnected || getComputedStyle(loader).display === "none";
        if (gone) {
          ready = true;
          if (card) card.classList.add("loaded");
          if (skel) skel.classList.add("is-done");
          setProgress(100);
          postHostHello();
          openProject();
        }
      }
    } catch (e) {}
  }

  frame.addEventListener("load", function () {
    setProgress(20);
    var ticks = 0;
    var timer = setInterval(function () {
      ticks++;
      if (!ready) setProgress(Math.min(95, 20 + ticks * 6));
      checkReady();
      if (ready || ticks > 220) clearInterval(timer);
    }, 180);
  });

  // ---- Ephemeral scribble overlay (above stage) ----
  function resizeCanvas() {
    if (!canvas) return;
    var r = card.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    canvas.style.width = r.width + "px";
    canvas.style.height = r.height + "px";
    redraw();
  }
  function redraw() {
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#0d99ff";
    ctx.lineWidth = 2.5;
    strokes.forEach(function (s) {
      if (!s.length) return;
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      for (var i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
      ctx.stroke();
    });
  }
  function point(ev) {
    var r = canvas.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  }
  function setPen(on) {
    penOn = on;
    if (card) card.classList.toggle("pen-on", on);
    if (modePen) modePen.classList.toggle("tool-active", on);
    if (modeView) modeView.classList.toggle("tool-active", !on);
    if (canvas) canvas.style.pointerEvents = on ? "auto" : "none";
    resizeCanvas();
  }
  if (canvas) {
    canvas.addEventListener("pointerdown", function (ev) {
      if (!penOn) return;
      ev.preventDefault();
      drawing = [point(ev)];
      strokes.push(drawing);
      canvas.setPointerCapture(ev.pointerId);
      redraw();
    });
    canvas.addEventListener("pointermove", function (ev) {
      if (!penOn || !drawing) return;
      ev.preventDefault();
      drawing.push(point(ev));
      redraw();
    });
    var end = function () { drawing = null; };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }
  if (modePen) modePen.addEventListener("click", function () { setPen(true); });
  if (modeView) modeView.addEventListener("click", function () { setPen(false); });
  if (clearBtn) clearBtn.addEventListener("click", function () { strokes = []; drawing = null; redraw(); });
  if (undoBtn) undoBtn.addEventListener("click", function () { strokes.pop(); drawing = null; redraw(); });
  var inspBtn = document.getElementById("he-inspect");
  if (inspBtn) inspBtn.addEventListener("click", function () {
    // Editor's own Inspect/Design panel: try enabling Dev/Inspect via control API if present
    var a = getApi();
    if (a) {
      try { a.execute("ui.toggleDevMode", {}).catch(function () { try { a.execute("dev.toggle", {}); } catch (e) {} }); } catch (e) {}
    }
  });

  window.addEventListener("resize", function () { resizeCanvas(); });
  setPen(false);
  setTimeout(resizeCanvas, 200);
})();
