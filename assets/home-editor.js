// Home: embed the real official FigCraft editor synced with PAIISOL-Service-Hub-r49.figcraft.
// Opens the project immediately (skips the editor's home/recents screen) by prefetching the
// project in parallel with the WASM download and polling the control API right away.
// Ephemeral scribble overlay (never saved; cleared on refresh). Edit stays in Studio (run.html).
(function () {
  var card = document.getElementById("editor-card");
  var frame = document.getElementById("editor-frame");
  var statusEl = document.getElementById("he-status");
  var modeView = document.getElementById("he-mode-view");
  var modePen = document.getElementById("he-mode-pen");
  var canvas = document.getElementById("he-canvas");
  if (!card || !frame) return;

  var PROJECT_PATH = "projects/PAIISOL-Service-Hub-r49.figcraft";
  var PROJECT_NAME = "PAIISOL-Service-Hub-r49.figcraft";
  var ready = false, opened = false;
  var penOn = false, strokes = [], drawing = null;
  var dpr = Math.min(2, window.devicePixelRatio || 1);

  function setStatus(t) { if (statusEl) statusEl.textContent = t; }

  // Start downloading the project right away, in parallel with the editor WASM.
  // Use the browser's normal cache (ETag revalidation) so repeat visits are fast.
  var bytesPromise = fetch("./" + PROJECT_PATH)
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
  bytesPromise.catch(function () {}); // avoid unhandled rejection before editor is ready

  function getApi() {
    try {
      var w = frame.contentWindow;
      if (w && w.figcraft && typeof w.figcraft.openFile === "function") return w.figcraft;
    } catch (e) {}
    return null;
  }

  function postHostHello() {
    if (!frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: "figcraft:host", version: "1", handoff: false }, window.location.origin);
    } catch (e) {}
  }

  function openProject() {
    if (opened) return;
    opened = true;
    setStatus("Membuka PAIISOL-Service-Hub-r49.figcraft…");
    bytesPromise.then(function (buf) {
      var u8 = new Uint8Array(buf);
      var a = getApi();
      if (a) {
        return a.openFile(PROJECT_NAME, u8).then(function () {
          try { a.execute("view.zoomFit", {}); } catch (e) {}
          setStatus("PAIISOL r49 terbuka di editor · read-only pratinjau");
        });
      }
      postHostHello();
      if (frame.contentWindow) {
        frame.contentWindow.postMessage({ type: "figcraft:open", name: PROJECT_NAME, bytes: u8 }, window.location.origin);
      }
      setStatus("PAIISOL r49 dikirim ke editor");
    }).catch(function (e) {
      opened = false; // allow retry
      setStatus("Gagal memuat project: " + (e && e.message ? e.message : e));
    });
  }

  // Poll for the control API as soon as the iframe loads — don't wait for the editor's
  // home screen to finish; openFile replaces it immediately.
  var pollSince = 0;
  function startPolling() {
    pollSince = Date.now();
    var timer = setInterval(function () {
      if (ready) { clearInterval(timer); return; }
      if (getApi()) {
        ready = true;
        if (card) card.classList.add("loaded");
        postHostHello();
        openProject();
        clearInterval(timer);
        return;
      }
      try {
        var doc = frame.contentDocument;
        if (doc) {
          var loader = doc.getElementById("figcraft_loading");
          var gone = !loader || !loader.isConnected || getComputedStyle(loader).display === "none";
          if (gone && Date.now() - pollSince > 300) {
            ready = true;
            if (card) card.classList.add("loaded");
            postHostHello();
            openProject();
            clearInterval(timer);
          }
        }
      } catch (e) {}
      if (Date.now() - pollSince > 60000) {
        clearInterval(timer);
        setStatus("Editor belum siap — coba muat ulang");
      }
    }, 100);
  }

  window.addEventListener("message", function (ev) {
    if (ev.origin !== window.location.origin) return;
    if (ev.source !== frame.contentWindow) return;
    var d = ev.data;
    if (!d || typeof d.type !== "string") return;
    if (d.type === "figcraft:ready" && !ready) { ready = true; postHostHello(); openProject(); }
    if (d.type === "figcraft:failed") { setStatus("Editor error: " + (d.error || "?")); }
  });

  frame.addEventListener("load", startPolling);
  // In case the iframe was already loaded before this script ran
  if (frame.contentDocument && frame.contentDocument.readyState === "complete") startPolling();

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

  window.addEventListener("resize", function () { resizeCanvas(); });
  setPen(false);
  setTimeout(resizeCanvas, 200);
})();
