// PAIISOL Board Online — renders the 73 r49 frames as images with interactive hotspots from
// the real FigCraft prototype interactions. Works in any browser, no WebGPU/WASM needed.
(function () {
  var stage = document.getElementById("stage");
  var viewport = document.getElementById("viewport");
  var frameBox = document.getElementById("frame-box");
  var frameImg = document.getElementById("frame-img");
  var statusEl = document.getElementById("board-status");
  var loadingEl = document.getElementById("loading");
  var loadingText = document.getElementById("loading-text");
  var overlayBack = document.getElementById("overlay-back");
  var overlayBox = document.getElementById("overlay-box");
  var overlayViewport = document.getElementById("overlay-viewport");
  var overlayStage = document.getElementById("overlay-stage");
  var overlayImg = document.getElementById("overlay-img");
  var overlayTitle = document.getElementById("overlay-title");
  var ovZoomLabel = document.getElementById("ov-zoom-label");
  var pageSel = document.getElementById("page-select");
  var flowSel = document.getElementById("flow-select");
  var zoomLabel = document.getElementById("zoom-label");
  var toastEl = document.getElementById("board-toast");
  var btnEdit = document.getElementById("btn-edit");

  var FRAMES = {};      // id -> meta
  var FRAME_LIST = [];
  var HOTSPOTS = {};
  var FLOWS = [];
  var overlayStack = []; // [{id, hotspots}]

  var currentId = null;
  var view = { scale: 1, tx: 0, ty: 0 };
  var ov = { scale: 1, tx: 0, ty: 0 };
  var activePage = "all";
  var history = [];
  var toastTimer = null;

  // ---- State persistence (localStorage) ----
  var STORE_KEY = "paiisol_board_state_v1";
  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        frameId: currentId,
        view: view,
        overlays: overlayStack.map(function (o) { return o.id; }),
        history: history.slice(-30)
      }));
    } catch (e) {}
  }
  function loadState() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (e) { return null; }
  }
  var saveTimer = null;
  function scheduleSaveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 250);
  }

  // ---------- Utilities ----------
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2200);
  }
  function setLoading(on, text) {
    if (!loadingEl) return;
    loadingEl.classList.toggle("hidden", !on);
    if (text && loadingText) loadingText.textContent = text;
  }
  function frameFile(f) {
    // prefer HD 1x frames when available
    return "./assets/frames-hd/" + encodeURIComponent(f.file);
  }
  function frameSrc(f) {
    return "./assets/frames-hd/" + encodeURIComponent(f.file);
  }
  function findFrame(id) { return FRAMES[String(id)] || null; }
  function status(text) { if (statusEl) statusEl.textContent = text; }
  function pageList() {
    return FRAME_LIST.filter(function (f) { return activePage === "all" || f.page === activePage; });
  }
  function buildPageSelect() {
    if (!pageSel) return;
    var counts = {};
    FRAME_LIST.forEach(function (f) { var p = f.page || "Lainnya"; counts[p] = (counts[p] || 0) + 1; });
    var html = '<option value="all">Semua halaman (' + FRAME_LIST.length + ')</option>';
    Object.keys(counts).sort().forEach(function (p) {
      html += '<option value="' + p + '">' + p + ' (' + counts[p] + ')</option>';
    });
    pageSel.innerHTML = html;
    pageSel.value = activePage;
    if (pageSel.value !== activePage) { activePage = "all"; pageSel.value = "all"; }
    pageSel.addEventListener("change", function () {
      activePage = pageSel.value || "all";
      var list = pageList();
      if (!list.length) return;
      var inPage = list.some(function (f) { return String(f.id) === String(currentId); });
      if (!inPage) navigateTo(String(list[0].id), true);
      toast(activePage === "all" ? "Menampilkan semua " + list.length + " frame" : activePage + " · " + list.length + " frame");
    });
  }

  // ---------- Data loading ----------
  function loadAll() {
    // Load PAIISOL-Service-Hub-r49 data directly (works whether served at / or /board.html)
    return Promise.all([
      fetch("./r49-frames.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
      fetch("./assets/r49-hotspots.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch("./flows.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return []; })
    ]).then(function (res) {
      var frames = res[0] || [];
      HOTSPOTS = res[1] || {};
      FLOWS = res[2] || [];
      FRAMES = {};
      FRAME_LIST = [];
      for (var i = 0; i < frames.length; i++) {
        FRAMES[String(frames[i].id)] = frames[i];
        FRAME_LIST.push(frames[i]);
      }
      buildFlowSelect();
      buildPageSelect();
    });
  }

  function buildFlowSelect() {
    var opt0 = document.createElement("option");
    opt0.value = ""; opt0.textContent = "— Pilih flow (" + FLOWS.length + ") —";
    flowSel.appendChild(opt0);
    FLOWS.forEach(function (f) {
      var o = document.createElement("option");
      o.value = String(f.start);
      o.textContent = f.name + " (" + f.frameName + ")";
      flowSel.appendChild(o);
    });
    flowSel.addEventListener("change", function () {
      if (flowSel.value) navigateTo(flowSel.value, true);
    });
  }

  // ---------- Rendering main frame ----------
  function renderFrame(id, opts) {
    var f = findFrame(id);
    if (!f) { toast("Frame " + id + " tidak ditemukan"); return; }
    opts = opts || {};
    if (!opts.noHistory && currentId && String(currentId) !== String(id)) {
      history.push({ id: currentId, view: { scale: view.scale, tx: view.tx, ty: view.ty } });
      if (history.length > 80) history.shift();
    }
    currentId = String(id);
    closeAllOverlays();
    status(f.name + " · " + f.width + "×" + f.height + " · " + (f.page || ""));

    frameBox.style.width = f.width + "px";
    frameBox.style.height = f.height + "px";
    frameImg.onerror = function () {
      // fallback to 0.5x frames if HD missing (once)
      if (frameImg.src.indexOf("frames-hd") !== -1) frameImg.src = "./assets/frames/" + encodeURIComponent(f.file);
    };
    frameImg.src = frameSrc(f);

    // clear old hotspots
    frameBox.querySelectorAll(".hotspot").forEach(function (el) { el.remove(); });

    var hs = HOTSPOTS[currentId] || [];
    hs.forEach(function (h) {
      var el = document.createElement("div");
      el.className = "hotspot";
      el.style.left = h.x + "px";
      el.style.top = h.y + "px";
      el.style.width = h.w + "px";
      el.style.height = h.h + "px";
      el.title = h.name || "hotspot";
      var lbl = document.createElement("span");
      lbl.className = "hotspot-label";
      lbl.textContent = (h.name || "") + " → " + h.acts.map(function (a) { return a.type === "closeOverlay" ? "tutup" : a.type; }).join(", ");
      el.appendChild(lbl);
      el.addEventListener("click", function (ev) {
        ev.stopPropagation();
        runHotspot(h);
      });
      frameBox.appendChild(el);
    });

    // Update edit link
    if (btnEdit) btnEdit.href = "./run.html?file=" + encodeURIComponent("projects/PAIISOL-Service-Hub-r49.figcraft");
    // Fit on resize / new frame init
    if (opts.fit) fitToStage();
    if (opts.history && Array.isArray(opts.history)) history = opts.history;
    if (opts.view) { view = opts.view; applyView(); }
    scheduleSaveState();
  }

  function runHotspot(h) {
    var acts = h.acts || [];
    var didNav = false;
    for (var i = 0; i < acts.length; i++) {
      var a = acts[i];
      if (a.type === "closeOverlay") {
        closeTopOverlay();
        continue;
      }
      if (a.type === "openOverlay" || a.type === "swapOverlay") {
        if (a.type === "swapOverlay") closeAllOverlays();
        openOverlay(String(a.dest));
        // if also has navigate action later, process it
        continue;
      }
      if (a.type === "navigate" && !didNav) {
        // Close overlays when navigating to a full screen (not small overlay)
        var dest = findFrame(a.dest);
        if (dest && dest.width >= 1000) closeAllOverlays();
        renderFrame(String(a.dest), { fit: false });
        didNav = true;
      }
    }
  }

  // ---------- Overlays ----------
  function openOverlay(id) {
    var f = findFrame(id);
    if (!f) return;
    var entry = { id: String(id), hotspots: HOTSPOTS[String(id)] || [], ov: null };
    overlayStack.push(entry);
    renderOverlayTop(true);
    scheduleSaveState();
  }
  function closeTopOverlay() {
    overlayStack.pop();
    renderOverlayTop(false);
    scheduleSaveState();
  }
  function closeAllOverlays() {
    overlayStack = [];
    renderOverlayTop(false);
    scheduleSaveState();
  }
  function applyOverlayTransform() {
    if (!overlayStage) return;
    overlayStage.style.transform = "translate(" + ov.tx + "px," + ov.ty + "px) scale(" + ov.scale + ")";
    if (ovZoomLabel) ovZoomLabel.textContent = Math.round(ov.scale * 100) + "%";
  }
  function fitOverlay() {
    if (!overlayStack.length || !overlayViewport) return;
    var top = overlayStack[overlayStack.length - 1];
    var f = findFrame(top.id);
    if (!f) return;
    var rect = overlayViewport.getBoundingClientRect();
    var pad = 24;
    var s = Math.min((rect.width - pad * 2) / f.width, (rect.height - pad * 2) / f.height, 1.5);
    s = Math.max(0.05, s);
    ov.scale = s;
    ov.tx = (rect.width - f.width * s) / 2;
    ov.ty = (rect.height - f.height * s) / 2;
    top.ov = { scale: ov.scale, tx: ov.tx, ty: ov.ty };
    applyOverlayTransform();
  }
  function overlayZoomAt(factor, cx, cy) {
    if (!overlayStack.length || !overlayViewport) return;
    var rect = overlayViewport.getBoundingClientRect();
    if (cx === undefined) { cx = rect.width / 2; cy = rect.height / 2; }
    var ns = Math.max(0.05, Math.min(8, ov.scale * factor));
    var k = ns / ov.scale;
    ov.tx = cx - (cx - ov.tx) * k;
    ov.ty = cy - (cy - ov.ty) * k;
    ov.scale = ns;
    var top = overlayStack[overlayStack.length - 1];
    top.ov = { scale: ov.scale, tx: ov.tx, ty: ov.ty };
    applyOverlayTransform();
  }
  function setOverlayActual() {
    if (!overlayStack.length || !overlayViewport) return;
    var top = overlayStack[overlayStack.length - 1];
    var f = findFrame(top.id);
    if (!f) return;
    var rect = overlayViewport.getBoundingClientRect();
    ov.scale = 1;
    ov.tx = (rect.width - f.width) / 2;
    ov.ty = Math.max(12, (rect.height - f.height) / 2);
    top.ov = { scale: ov.scale, tx: ov.tx, ty: ov.ty };
    applyOverlayTransform();
  }
  function renderOverlayTop(resetView) {
    if (!overlayStack.length) {
      overlayBack.classList.remove("open");
      overlayStage.querySelectorAll(".hotspot").forEach(function (el) { el.remove(); });
      overlayImg.removeAttribute("src");
      return;
    }
    var top = overlayStack[overlayStack.length - 1];
    var f = findFrame(top.id);
    if (!f) { overlayStack.pop(); renderOverlayTop(resetView); return; }
    overlayBack.classList.add("open");
    if (overlayTitle) overlayTitle.textContent = f.name + " · " + f.width + "×" + f.height;
    overlayStage.style.width = f.width + "px";
    overlayStage.style.height = f.height + "px";
    overlayImg.onerror = function () {
      if (overlayImg.src.indexOf("frames-hd") !== -1) overlayImg.src = "./assets/frames/" + encodeURIComponent(f.file);
    };
    overlayImg.src = "./assets/frames-hd/" + encodeURIComponent(f.file);
    overlayStage.querySelectorAll(".hotspot").forEach(function (el) { el.remove(); });
    top.hotspots.forEach(function (h) {
      var el = document.createElement("div");
      el.className = "hotspot";
      el.style.left = h.x + "px"; el.style.top = h.y + "px";
      el.style.width = h.w + "px"; el.style.height = h.h + "px";
      el.title = h.name || "hotspot";
      var lbl = document.createElement("span");
      lbl.className = "hotspot-label";
      lbl.textContent = (h.name || "") + " → " + (h.acts || []).map(function (a) { return a.type === "closeOverlay" ? "tutup" : a.type; }).join(", ");
      el.appendChild(lbl);
      el.addEventListener("click", function (ev) { ev.stopPropagation(); runHotspot(h); });
      overlayStage.appendChild(el);
    });
    if (resetView || !top.ov) fitOverlay();
    else { ov = top.ov; applyOverlayTransform(); }
  }
  if (overlayBack) overlayBack.addEventListener("click", function (ev) {
    if (ev.target === overlayBack) closeAllOverlays();
  });
  document.getElementById("overlay-close").addEventListener("click", closeAllOverlays);
  document.getElementById("ov-zin").addEventListener("click", function () { overlayZoomAt(1.25); });
  document.getElementById("ov-zout").addEventListener("click", function () { overlayZoomAt(0.8); });
  document.getElementById("ov-fit").addEventListener("click", fitOverlay);
  document.getElementById("ov-actual").addEventListener("click", setOverlayActual);

  // Overlay wheel zoom (plain wheel or ctrl+wheel) centered at cursor
  if (overlayViewport) {
    overlayViewport.addEventListener("wheel", function (ev) {
      if (!overlayStack.length) return;
      ev.preventDefault();
      if (ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
        ov.tx -= ev.deltaY;
        applyOverlayTransform();
        return;
      }
      var rect = overlayViewport.getBoundingClientRect();
      var factor = ev.deltaY < 0 ? 1.15 : 0.87;
      overlayZoomAt(factor, ev.clientX - rect.left, ev.clientY - rect.top);
    }, { passive: false });

    var ovPan = false, ovPanStart = null;
    overlayViewport.addEventListener("pointerdown", function (ev) {
      if (!overlayStack.length) return;
      if (ev.target.closest(".hotspot")) return;
      ovPan = true; ovPanStart = { x: ev.clientX, y: ev.clientY, tx: ov.tx, ty: ov.ty };
      overlayViewport.classList.add("panning");
      overlayViewport.setPointerCapture(ev.pointerId);
    });
    overlayViewport.addEventListener("pointermove", function (ev) {
      if (!ovPan) return;
      ov.tx = ovPanStart.tx + (ev.clientX - ovPanStart.x);
      ov.ty = ovPanStart.ty + (ev.clientY - ovPanStart.y);
      applyOverlayTransform();
    });
    var endOvPan = function () { ovPan = false; overlayViewport.classList.remove("panning"); };
    overlayViewport.addEventListener("pointerup", endOvPan);
    overlayViewport.addEventListener("pointercancel", endOvPan);
    overlayViewport.addEventListener("dblclick", function (ev) {
      if (!overlayStack.length || ev.target.closest(".hotspot")) return;
      if (Math.abs(ov.scale - 1) < 0.03) fitOverlay(); else setOverlayActual();
    });
  }

  // ---------- Pan & Zoom ----------
  function applyView() {
    viewport.style.transform = "translate(" + view.tx + "px," + view.ty + "px) scale(" + view.scale + ")";
    zoomLabel.textContent = Math.round(view.scale * 100) + "%";
    scheduleSaveState();
  }
  function fitToStage() {
    var f = findFrame(currentId);
    if (!f) return;
    var rect = stage.getBoundingClientRect();
    var pad = 24;
    var s = Math.min((rect.width - pad * 2) / f.width, (rect.height - pad * 2) / f.height, 1);
    view.scale = s;
    view.tx = (rect.width - f.width * s) / 2;
    view.ty = (rect.height - f.height * s) / 2;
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
      view.tx -= ev.deltaX;
      view.ty -= ev.deltaY;
      applyView();
    }
  }, { passive: false });

  var panning = false, panStart = null;
  stage.addEventListener("pointerdown", function (ev) {
    if (ev.target.closest(".hotspot") || ev.target.closest(".board-overlay-box") || ev.target.closest("button")) return;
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
  stage.addEventListener("pointerup", function () { panning = false; stage.classList.remove("panning"); });
  stage.addEventListener("pointercancel", function () { panning = false; stage.classList.remove("panning"); });

  document.getElementById("btn-zin").addEventListener("click", function () { zoomAt(1.2); });
  document.getElementById("btn-zout").addEventListener("click", function () { zoomAt(0.83); });
  document.getElementById("btn-fit").addEventListener("click", fitToStage);

  // ---------- Navigation ----------
  function navigateTo(id, recordHist) {
    renderFrame(String(id), { fit: true });
  }
  document.getElementById("btn-back").addEventListener("click", function () {
    if (overlayStack.length) { closeAllOverlays(); return; }
    if (!history.length) { toast("Tidak ada riwayat"); return; }
    var prev = history.pop();
    currentId = prev.id;
    renderFrame(prev.id, { noHistory: true, fit: false, view: prev.view });
    scheduleSaveState();
  });
  document.getElementById("btn-overview").addEventListener("click", function () {
    location.href = "./frames.html";
  });
  document.getElementById("btn-fullscreen").addEventListener("click", function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {});
  });
  var hintsBtn = document.getElementById("btn-hints");
  hintsBtn.addEventListener("click", function () {
    var on = stage.classList.toggle("show-hotspots");
    hintsBtn.classList.toggle("active", on);
  });

  // ---------- Frame picker ----------
  var pickerBack = document.getElementById("picker-back");
  var pickerInput = document.getElementById("picker-input");
  var pickerList = document.getElementById("picker-list");
  function renderPicker() {
    var q = (pickerInput.value || "").toLowerCase().trim();
    var list = FRAME_LIST.filter(function (f) {
      if (!q) return true;
      return f.name.toLowerCase().indexOf(q) !== -1 || String(f.id).indexOf(q) !== -1;
    }).slice(0, 80);
    pickerList.innerHTML = list.map(function (f) {
      return '<div class="picker-item" data-id="' + f.id + '"><div>' + f.name + '</div><span>' + f.width + '×' + f.height + ' · ' + (f.page || '') + '</span></div>';
    }).join("") || '<div style="padding:16px;color:#9ca3af">Tidak ada frame cocok</div>';
  }
  function openPicker() {
    pickerBack.classList.add("open");
    pickerInput.value = "";
    renderPicker();
    setTimeout(function () { pickerInput.focus(); }, 20);
  }
  function closePicker() { pickerBack.classList.remove("open"); }
  document.getElementById("btn-picker").addEventListener("click", openPicker);
  document.getElementById("picker-close").addEventListener("click", closePicker);
  pickerBack.addEventListener("click", function (ev) { if (ev.target === pickerBack) closePicker(); });
  pickerInput.addEventListener("input", renderPicker);
  pickerList.addEventListener("click", function (ev) {
    var item = ev.target.closest(".picker-item"); if (!item) return;
    var id = item.getAttribute("data-id");
    closePicker();
    renderFrame(id, { fit: true });
  });

  // ---------- Keyboard ----------
  document.addEventListener("keydown", function (ev) {
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) {
      if (ev.key === "Escape") closePicker();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); openPicker(); return; }
    if (ev.key === "Escape") {
      if (pickerBack.classList.contains("open")) { closePicker(); return; }
      if (overlayStack.length) { closeAllOverlays(); return; }
      return;
    }
    if (overlayStack.length) return; // overlay open: ignore frame stepping shortcuts
    if (ev.key === "ArrowRight" || ev.key === " " || ev.key === "n" || ev.key === "N") {
      ev.preventDefault(); stepFrame(1); return;
    }
    if (ev.key === "ArrowLeft") { ev.preventDefault(); stepFrame(-1); return; }
    if (ev.key === "r" || ev.key === "R") { ev.preventDefault(); fitToStage(); return; }
    if (ev.key === "+" || ev.key === "=") { if (overlayStack.length) { overlayZoomAt(1.2); } else { zoomAt(1.2); } return; }
    if (ev.key === "-") { if (overlayStack.length) { overlayZoomAt(0.83); } else { zoomAt(0.83); } return; }
    if (ev.key === "0") { if (overlayStack.length) { fitOverlay(); return; } }
    if (ev.key === "h" || ev.key === "H") { hintsBtn.click(); return; }
  });
  function stepFrame(delta) {
    var list = activePage === "all" ? FRAME_LIST : pageList();
    if (!list.length) list = FRAME_LIST;
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (String(list[i].id) === String(currentId)) { idx = i; break; } }
    if (idx < 0) { renderFrame(String(list[0].id), { fit: true }); return; }
    var t = Math.max(0, Math.min(list.length - 1, idx + delta));
    if (t === idx) return;
    renderFrame(String(list[t].id), { fit: true });
  }

  // ---------- Init ----------
  setLoading(true, "Memuat data board r49…");
  loadAll().then(function () {
    setLoading(false);
    var params = new URLSearchParams(location.search);
    var initial = params.get("start") || params.get("frame") || params.get("file") || "";
    if (initial && /PAIISOL/i.test(initial)) {
      // ?file=PAIISOL-Service-Hub-r49.figcraft -> default flow start (Portal Utama)
      initial = (FLOWS[0] && FLOWS[0].start) ? String(FLOWS[0].start) : "3";
    }
    if (!initial) {
      // restore last state if no explicit param
      var st = loadState();
      if (st && st.frameId && FRAMES[String(st.frameId)]) {
        initial = String(st.frameId);
        // restore overlays after rendering
        if (st.overlays && st.overlays.length) {
          renderFrame(initial, { fit: false, noHistory: true });
          if (st.view) { view = st.view; applyView(); } else fitToStage();
          st.overlays.forEach(function (oid) { if (FRAMES[String(oid)]) openOverlay(String(oid)); });
          history = Array.isArray(st.history) ? st.history : [];
          toast("Melanjutkan sesi terakhir — " + (FRAMES[initial] || {}).name);
          return;
        }
        if (st.view) { renderFrame(initial, { fit: false, noHistory: true, view: st.view, history: st.history || [] }); return; }
      }
      initial = (FLOWS[0] && FLOWS[0].start) ? String(FLOWS[0].start) : "3";
    }
    if (!findFrame(initial)) initial = "3";
    renderFrame(initial, { fit: true, noHistory: true });
    if (flowSel) {
      var matched = false;
      for (var i = 0; i < flowSel.options.length; i++) {
        if (flowSel.options[i].value === String(initial)) { flowSel.selectedIndex = i; matched = true; break; }
      }
    }
    window.addEventListener("resize", function () { /* keep current zoom; Fit button to refit */ });
    toast("Board r49 siap — klik hotspot pada layar untuk navigasi");
  }).catch(function (e) {
    setLoading(true, "Gagal memuat board: " + (e && e.message ? e.message : e));
    toast("Gagal memuat board", true);
  });
})();
