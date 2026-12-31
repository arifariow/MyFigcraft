// Read-only PAIISOL project viewer for home page: pages, frames, hotspots, inspect, and
// ephemeral scribble annotations (never saved; cleared on refresh).
(function () {
  var stage = document.getElementById("hv-stage");
  var viewport = document.getElementById("hv-viewport");
  var frameBox = document.getElementById("hv-frame");
  var img = document.getElementById("hv-img");
  var canvas = document.getElementById("hv-canvas");
  var hsLayer = document.getElementById("hv-hotspots");
  var pagesEl = document.getElementById("hv-pages");
  var frameSel = document.getElementById("hv-frame-select");
  var flowSel = document.getElementById("hv-flow");
  var statusEl = document.getElementById("hv-status");
  var inspEl = document.getElementById("hv-insp");
  var inspBody = document.getElementById("hv-insp-body");
  var penBtn = document.getElementById("hv-pen");
  var clearBtn = document.getElementById("hv-clear");
  var undoBtn = document.getElementById("hv-undo");
  if (!stage || !frameBox) return;

  var FRAMES = {}, FRAME_LIST = [], HOTSPOTS = {}, FLOWS = [];
  var currentId = null, activePage = "all";
  var view = { scale: 1, tx: 0, ty: 0 };
  var overlayStack = [];
  var penOn = false, strokes = [], drawing = null;
  var history = [];

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function findFrame(id) { return FRAMES[String(id)] || null; }
  function frameSrc(f) { return "./assets/frames-hd/" + encodeURIComponent(f.file); }
  function frameSrcLow(f) { return "./assets/frames/" + encodeURIComponent(f.file); }
  function pageList() { return FRAME_LIST.filter(function (f) { return activePage === "all" || f.page === activePage; }); }
  function hsCount(id) { return (HOTSPOTS[String(id)] || []).length; }

  function buildPages() {
    var counts = {};
    FRAME_LIST.forEach(function (f) { var p = f.page || "Lainnya"; counts[p] = (counts[p] || 0) + 1; });
    var pages = Object.keys(counts).sort();
    fetch("./assets/r49-pages.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (arr) {
      (arr || []).forEach(function (p) { if (p && p.name && pages.indexOf(p.name) === -1) pages.push(p.name); });
      pages.sort();
      renderPages(pages, counts);
    });
    renderPages(pages, counts);
  }
  function renderPages(pages, counts) {
    pagesEl.innerHTML = '<button type="button" class="hv-tab' + (activePage === "all" ? " on" : "") + '" data-page="all">Semua <span>' + FRAME_LIST.length + '</span></button>' +
      pages.map(function (p) {
        return '<button type="button" class="hv-tab' + (activePage === p ? " on" : "") + '" data-page="' + esc(p) + '">' + esc(p) + ' <span>' + (counts[p] || 0) + '</span></button>';
      }).join("");
    pagesEl.querySelectorAll(".hv-tab").forEach(function (b) {
      b.addEventListener("click", function () { setPage(b.getAttribute("data-page") || "all"); });
    });
  }
  function setPage(p) {
    activePage = p || "all";
    var counts = {};
    FRAME_LIST.forEach(function (f) { var k = f.page || "Lainnya"; counts[k] = (counts[k] || 0) + 1; });
    var pages = Object.keys(counts).sort();
    renderPages(pages, counts);
    buildFrameSelect();
    var list = pageList();
    if (list.length) {
      var inList = list.some(function (f) { return String(f.id) === String(currentId); });
      if (!inList) renderFrame(String(list[0].id), { fit: true });
    }
  }
  function buildFrameSelect() {
    if (!frameSel) return;
    var list = pageList();
    frameSel.innerHTML = list.map(function (f) {
      return '<option value="' + esc(f.id) + '">' + esc(f.name) + ' (' + f.width + '×' + f.height + ')</option>';
    }).join("") || '<option value="">— belum ada frame di halaman ini —</option>';
    if (currentId) frameSel.value = String(currentId);
  }

  function renderFrame(id, opts) {
    var f = findFrame(id);
    if (!f) return;
    opts = opts || {};
    if (!opts.noHistory && currentId && String(currentId) !== String(id)) {
      history.push({ id: currentId, view: { scale: view.scale, tx: view.tx, ty: view.ty } });
      if (history.length > 60) history.shift();
    }
    currentId = String(id);
    overlayStack = [];
    frameBox.style.width = f.width + "px";
    frameBox.style.height = f.height + "px";
    img.onerror = function () { if (img.src.indexOf("frames-hd") !== -1) img.src = frameSrcLow(f); };
    img.src = frameSrc(f);
    img.alt = f.name;
    statusEl.textContent = f.page + "  ·  " + f.name + "  ·  " + f.width + "×" + f.height + "  ·  " + hsCount(id) + " hotspot";
    buildFrameSelect();

    hsLayer.innerHTML = "";
    (HOTSPOTS[currentId] || []).forEach(function (h) {
      var el = document.createElement("div");
      el.className = "hv-hot";
      el.style.left = h.x + "px"; el.style.top = h.y + "px";
      el.style.width = h.w + "px"; el.style.height = h.h + "px";
      el.title = h.name || "hotspot";
      el.addEventListener("click", function (ev) {
        if (penOn) return;
        ev.stopPropagation();
        runHotspot(h);
      });
      hsLayer.appendChild(el);
    });

    resizeCanvas();
    renderInspector(f);
    if (opts.fit) fit();
    else if (opts.view) { view = opts.view; applyView(); }
    updateNav();
  }

  function runHotspot(h) {
    var acts = h.acts || [];
    for (var i = 0; i < acts.length; i++) {
      var a = acts[i];
      if (a.type === "closeOverlay") { overlayStack.pop(); updateNav(); continue; }
      if (a.type === "openOverlay" || a.type === "swapOverlay") {
        if (a.type === "swapOverlay") overlayStack = [];
        var df = findFrame(a.dest);
        if (df) { overlayStack.push(String(a.dest)); flashHotspot(h); }
        continue;
      }
      if (a.type === "navigate") {
        var dest = findFrame(a.dest);
        if (dest && dest.width >= 1000) overlayStack = [];
        renderFrame(String(a.dest), { fit: false });
        break;
      }
    }
  }
  function flashHotspot(h) {
    var dot = document.createElement("div");
    dot.className = "hv-flash";
    dot.style.left = (h.x + h.w / 2) + "px";
    dot.style.top = (h.y + h.h / 2) + "px";
    frameBox.appendChild(dot);
    setTimeout(function () { dot.remove(); }, 500);
  }

  function renderInspector(f) {
    if (!inspEl || !inspBody) return;
    var hs = HOTSPOTS[String(f.id)] || [];
    inspBody.innerHTML =
      '<div class="hv-meta"><span>Halaman</span><strong>' + esc(f.page || "-") + '</strong>' +
      '<span>Ukuran</span><strong>' + f.width + ' × ' + f.height + ' px</strong>' +
      '<span>ID frame</span><strong>' + esc(f.id) + '</strong>' +
      '<span>Hotspot</span><strong>' + hs.length + '</strong></div>' +
      (hs.length
        ? '<div class="hv-insp-list">' + hs.map(function (h, i) {
            return '<button type="button" class="hv-insp-item" data-hs="' + i + '"><span>' + esc(h.name || ("Hotspot " + (i + 1))) + '</span><small>' + esc((h.acts || []).map(function (a) { return a.type === "closeOverlay" ? "tutup" : a.type; }).join(", ") || "-") + '</small></button>';
          }).join("") + '</div>'
        : '<p class="hv-empty">Frame ini tidak punya hotspot. Mode read-only: edit dinonaktifkan, hanya inspeksi &amp; coretan ringan.</p>');
    inspBody.querySelectorAll("[data-hs]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = parseInt(btn.getAttribute("data-hs"), 10);
        if (hs[idx]) runHotspot(hs[idx]);
      });
    });
  }

  // ---------- View transform & pan/zoom ----------
  function applyView() {
    viewport.style.transform = "translate(" + view.tx + "px," + view.ty + "px) scale(" + view.scale + ")";
  }
  function fit() {
    var f = findFrame(currentId);
    if (!f) return;
    var rect = stage.getBoundingClientRect();
    var pad = 20;
    var s = Math.min((rect.width - pad * 2) / f.width, (rect.height - pad * 2) / f.height, 1);
    view.scale = Math.max(0.05, s);
    view.tx = (rect.width - f.width * view.scale) / 2;
    view.ty = (rect.height - f.height * view.scale) / 2;
    applyView();
  }
  function zoomAt(factor, cx, cy) {
    var rect = stage.getBoundingClientRect();
    if (cx === undefined) { cx = rect.width / 2; cy = rect.height / 2; }
    var ns = Math.max(0.05, Math.min(4, view.scale * factor));
    var k = ns / view.scale;
    view.tx = cx - (cx - view.tx) * k;
    view.ty = cy - (cy - view.ty) * k;
    view.scale = ns;
    applyView();
  }
  stage.addEventListener("wheel", function (ev) {
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey) {
      var rect = stage.getBoundingClientRect();
      zoomAt(ev.deltaY < 0 ? 1.12 : 0.89, ev.clientX - rect.left, ev.clientY - rect.top);
    } else {
      view.tx -= ev.deltaX; view.ty -= ev.deltaY; applyView();
    }
  }, { passive: false });

  var panning = false, panStart = null;
  stage.addEventListener("pointerdown", function (ev) {
    if (penOn) return; // pen mode: canvas handles drawing
    if (ev.target.closest(".hv-hot") || ev.target.closest("button")) return;
    panning = true; panStart = { x: ev.clientX, y: ev.clientY, tx: view.tx, ty: view.ty };
    stage.classList.add("panning");
    stage.setPointerCapture(ev.pointerId);
  });
  stage.addEventListener("pointermove", function (ev) {
    if (!panning) return;
    view.tx = panStart.tx + (ev.clientX - panStart.x);
    view.ty = panStart.ty + (ev.clientY - panStart.y);
    applyView();
  });
  function endPan() { panning = false; stage.classList.remove("panning"); }
  stage.addEventListener("pointerup", endPan);
  stage.addEventListener("pointercancel", endPan);

  // ---------- Ephemeral scribble canvas ----------
  function resizeCanvas() {
    var f = findFrame(currentId);
    if (!f || !canvas) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(f.width * dpr));
    canvas.height = Math.max(1, Math.round(f.height * dpr));
    canvas.style.width = f.width + "px";
    canvas.style.height = f.height + "px";
    redrawStrokes(f, dpr);
  }
  function redrawStrokes(f, dpr) {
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
  function canvasPoint(ev) {
    var rect = canvas.getBoundingClientRect();
    var f = findFrame(currentId);
    if (!f) return [0, 0];
    var sx = f.width / rect.width, sy = f.height / rect.height;
    return [(ev.clientX - rect.left) * sx, (ev.clientY - rect.top) * sy];
  }
  if (canvas) {
    canvas.addEventListener("pointerdown", function (ev) {
      if (!penOn) return;
      ev.preventDefault(); ev.stopPropagation();
      drawing = [canvasPoint(ev)];
      strokes.push(drawing);
      canvas.setPointerCapture(ev.pointerId);
      redrawStrokes(findFrame(currentId), Math.min(2, window.devicePixelRatio || 1));
    });
    canvas.addEventListener("pointermove", function (ev) {
      if (!penOn || !drawing) return;
      ev.preventDefault();
      drawing.push(canvasPoint(ev));
      redrawStrokes(findFrame(currentId), Math.min(2, window.devicePixelRatio || 1));
    });
    var endDraw = function () { drawing = null; };
    canvas.addEventListener("pointerup", endDraw);
    canvas.addEventListener("pointercancel", endDraw);
  }
  function setPen(on) {
    penOn = on;
    stage.classList.toggle("pen-on", on);
    if (penBtn) {
      penBtn.classList.toggle("tool-active", on);
      penBtn.textContent = on ? "✎ Coret: ON" : "✎ Coret";
    }
    if (canvas) canvas.style.pointerEvents = on ? "auto" : "none";
  }
  if (penBtn) penBtn.addEventListener("click", function () { setPen(!penOn); });
  if (clearBtn) clearBtn.addEventListener("click", function () {
    strokes = []; drawing = null; redrawStrokes(findFrame(currentId), Math.min(2, window.devicePixelRatio || 1));
  });
  if (undoBtn) undoBtn.addEventListener("click", function () {
    strokes.pop(); drawing = null; redrawStrokes(findFrame(currentId), Math.min(2, window.devicePixelRatio || 1));
  });

  // ---------- Navigation controls ----------
  function pageIdx() {
    var list = activePage === "all" ? FRAME_LIST : pageList();
    if (!list.length) list = FRAME_LIST;
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(currentId)) { idx = i; break; }
    return { list: list, idx: idx };
  }
  function updateNav() {
    var pi = pageIdx();
    var prev = document.getElementById("hv-prev"), next = document.getElementById("hv-next");
    if (prev) prev.disabled = pi.idx <= 0;
    if (next) next.disabled = pi.idx < 0 || pi.idx >= pi.list.length - 1;
    var back = document.getElementById("hv-back");
    if (back) back.disabled = !history.length && !overlayStack.length;
  }
  function step(delta) {
    var pi = pageIdx();
    if (!pi.list.length) return;
    var t = Math.max(0, Math.min(pi.list.length - 1, (pi.idx < 0 ? 0 : pi.idx) + delta));
    if (t === pi.idx && pi.idx >= 0) return;
    renderFrame(String(pi.list[t].id), { fit: true });
  }
  var prevBtn = document.getElementById("hv-prev"), nextBtn = document.getElementById("hv-next");
  if (prevBtn) prevBtn.addEventListener("click", function () { step(-1); });
  if (nextBtn) nextBtn.addEventListener("click", function () { step(1); });
  var backBtn = document.getElementById("hv-back");
  if (backBtn) backBtn.addEventListener("click", function () {
    if (overlayStack.length) { overlayStack.pop(); updateNav(); return; }
    if (!history.length) return;
    var p = history.pop();
    renderFrame(p.id, { noHistory: true, view: p.view });
  });
  var fitBtn = document.getElementById("hv-fit");
  if (fitBtn) fitBtn.addEventListener("click", fit);
  var zinBtn = document.getElementById("hv-zin"), zoutBtn = document.getElementById("hv-zout");
  if (zinBtn) zinBtn.addEventListener("click", function () { zoomAt(1.2); });
  if (zoutBtn) zoutBtn.addEventListener("click", function () { zoomAt(0.83); });
  var inspBtn = document.getElementById("hv-insp-btn");
  if (inspBtn) inspBtn.addEventListener("click", function () { inspEl.classList.toggle("open"); });
  frameSel && frameSel.addEventListener("change", function () { if (frameSel.value) renderFrame(frameSel.value, { fit: true }); });
  flowSel && flowSel.addEventListener("change", function () { if (flowSel.value) renderFrame(flowSel.value, { fit: true }); });

  document.addEventListener("keydown", function (ev) {
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if (ev.key === "ArrowRight") { ev.preventDefault(); step(1); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); step(-1); }
    else if (ev.key === "r" || ev.key === "R") { ev.preventDefault(); fit(); }
    else if (ev.key === "p" || ev.key === "P") { ev.preventDefault(); setPen(!penOn); }
  });

  // ---------- Load data ----------
  stage.classList.add("hv-loading");
  Promise.all([
    fetch("./r49-frames.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
    fetch("./assets/r49-hotspots.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return {}; }),
    fetch("./flows.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return []; })
  ]).then(function (res) {
    FRAME_LIST = res[0] || [];
    HOTSPOTS = res[1] || {};
    FLOWS = res[2] || [];
    FRAMES = {};
    FRAME_LIST.forEach(function (f) { FRAMES[String(f.id)] = f; });
    if (flowSel) flowSel.innerHTML = '<option value="">— Flow (' + FLOWS.length + ') —</option>' + FLOWS.map(function (fl) {
      return '<option value="' + esc(fl.start) + '">' + esc(fl.name) + ' (' + esc(fl.frameName) + ')</option>';
    }).join("");
    buildPages();
    if (frameSel) buildFrameSelect();
    var params = new URLSearchParams(location.search);
    var start = params.get("frame") || (FLOWS[0] && FLOWS[0].start) || (FRAME_LIST[0] && FRAME_LIST[0].id) || "";
    if (!findFrame(start) && FRAME_LIST.length) start = FRAME_LIST[0].id;
    renderFrame(start, { fit: true, noHistory: true });
    stage.classList.remove("hv-loading");
    window.addEventListener("resize", function () { /* keep zoom; Fit to refit */ });
  }).catch(function () {
    stage.classList.remove("hv-loading");
    if (statusEl) statusEl.textContent = "Gagal memuat project r49";
  });
})();
