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
  var btnPrev = document.getElementById("btn-prev");
  var btnNext = document.getElementById("btn-next");
  var btnInspect = document.getElementById("btn-inspect");
  var btnHelp = document.getElementById("btn-help");
  var btnTheme = document.getElementById("btn-theme");
  var btnHints = document.getElementById("btn-hints");

  var overviewBack = document.getElementById("overview-back");
  var helpBack = document.getElementById("help-back");
  var overviewGrid = document.getElementById("overview-grid");
  var overviewPages = document.getElementById("overview-pages");
  var pageTabsEl = document.getElementById("page-tabs");
  var overviewTitle = document.getElementById("overview-title");
  var overviewCount = document.getElementById("overview-count");

  var inspector = document.getElementById("inspector");
  var inspTitle = document.getElementById("insp-title");
  var inspBody = document.getElementById("insp-body");
  var largeNav = document.getElementById("large-nav");
  var lnSub = document.getElementById("ln-sub");
  var sideEl = document.getElementById("board-side");
  var sidePagesEl = document.getElementById("side-pages");
  var sideLayersEl = document.getElementById("side-layers");
  var sidePagesCount = document.getElementById("side-pages-count");
  var sideLayersCount = document.getElementById("side-layers-count");
  var btnSide = document.getElementById("btn-side");
  var LAYERS = {};            // frameId -> {n, k:[tree]}
  var selectedLayerId = null;
  var collapsedLayers = {};   // layerId -> true

  var FRAMES = {};      // id -> meta
  var FRAME_LIST = [];
  var HOTSPOTS = {};
  var FLOWS = [];
  var overlayStack = []; // [{id, hotspots, ov}]

  var currentId = null;
  var view = { scale: 1, tx: 0, ty: 0 };
  var ov = { scale: 1, tx: 0, ty: 0 };
  var activePage = "all";
  var history = [];
  var toastTimer = null;
  var inspFrameId = null;

  // ---- State persistence (localStorage) ----
  var STORE_KEY = "paiisol_board_state_v1";
  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        frameId: currentId,
        page: activePage,
        view: view,
        overlays: overlayStack.map(function (o) { return o.id; }),
        history: history.slice(-30)
      }));
    } catch (e) {}
  }
  // Deep link: ?frame=<id> or ?frame=<id>&overlay=<id> stays in the address bar
  function syncDeepLink() {
    if (!currentId) return;
    try {
      var p = new URLSearchParams(location.search);
      p.delete("start"); p.delete("file");
      p.set("frame", String(currentId));
      if (overlayStack.length) p.set("overlay", overlayStack[overlayStack.length - 1].id);
      else p.delete("overlay");
      var qs = p.toString();
      window.history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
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
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function frameSrc(f, hd) {
    return (hd === false ? "./assets/frames/" : "./assets/frames-hd/") + encodeURIComponent(f.file);
  }
  function findFrame(id) { return FRAMES[String(id)] || null; }
  function status(text) { if (statusEl) statusEl.textContent = text; }
  function hotspotCount(id) { return (HOTSPOTS[String(id)] || []).length; }
  function pageList() {
    return FRAME_LIST.filter(function (f) { return activePage === "all" || f.page === activePage; });
  }
  function actSummary(acts) {
    return (acts || []).map(function (a) { return a.type === "closeOverlay" ? "tutup" : a.type; }).join(", ");
  }
  function destLabel(a) {
    var d = findFrame(a.dest);
    if (a.type === "closeOverlay") return "Tutup overlay";
    if (d) return d.name + " (" + a.type + ")";
    return (a.type || "aksi") + " → " + a.dest;
  }

  function buildPageSelect() {
    if (!pageSel) return;
    var counts = {};
    FRAME_LIST.forEach(function (f) { var p = f.page || "Lainnya"; counts[p] = (counts[p] || 0) + 1; });
    var html = '<option value="all">Semua halaman (' + FRAME_LIST.length + ')</option>';
    var pages = Object.keys(counts).sort();
    pages.forEach(function (p) {
      html += '<option value="' + esc(p) + '">' + esc(p) + ' (' + counts[p] + ')</option>';
    });
    pageSel.innerHTML = html;
    pageSel.value = activePage;
    if (pageSel.value !== activePage) { activePage = "all"; pageSel.value = "all"; }
    pageSel.addEventListener("change", function () {
      setPageFilter(pageSel.value || "all");
    });
    buildPageTabs(pages, counts);
  }
  function buildPageTabs(pages, counts) {
    if (!pageTabsEl) return;
    var allCount = FRAME_LIST.length;
    pageTabsEl.innerHTML =
      '<button type="button" class="page-tab' + (activePage === "all" ? " on" : "") + '" data-page="all">Semua <span class="cnt">' + allCount + '</span></button>' +
      '<span class="page-sep"></span>' +
      pages.map(function (p) {
        return '<button type="button" class="page-tab' + (activePage === p ? " on" : "") + '" data-page="' + esc(p) + '" title="' + esc(p) + ' · ' + counts[p] + ' frame">' + esc(p) + ' <span class="cnt">' + counts[p] + '</span></button>';
      }).join("");
    pageTabsEl.querySelectorAll(".page-tab").forEach(function (btn) {
      btn.addEventListener("click", function () { setPageFilter(btn.getAttribute("data-page") || "all"); });
    });
  }
  function refreshPageTabs() {
    if (!pageTabsEl) return;
    pageTabsEl.querySelectorAll(".page-tab").forEach(function (btn) {
      btn.classList.toggle("on", (btn.getAttribute("data-page") || "all") === activePage);
    });
  }
  function setPageFilter(page) {
    activePage = page || "all";
    if (pageSel) pageSel.value = activePage;
    refreshPageTabs();
    renderSidePages();
    var list = pageList();
    if (!list.length) return;
    var inPage = list.some(function (f) { return String(f.id) === String(currentId); });
    if (!inPage) navigateTo(String(list[0].id), true);
    if (overviewBack && overviewBack.classList.contains("open")) renderOverview();
    toast(activePage === "all" ? "Menampilkan semua " + list.length + " frame" : activePage + " · " + list.length + " frame");
    scheduleSaveState();
  }

  // ---------- Left sidebar: Pages + Layers ----------
  function renderSidePages() {
    if (!sidePagesEl) return;
    var counts = {};
    FRAME_LIST.forEach(function (f) { var p = f.page || "Lainnya"; counts[p] = (counts[p] || 0) + 1; });
    var pages = Object.keys(counts).sort();
    if (sidePagesCount) sidePagesCount.textContent = pages.length + " halaman";
    var html = '<button type="button" class="side-page' + (activePage === "all" ? " on" : "") + '" data-page="all">Semua <span>' + FRAME_LIST.length + '</span></button>';
    pages.forEach(function (p) {
      html += '<button type="button" class="side-page' + (activePage === p ? " on" : "") + '" data-page="' + esc(p) + '">' + esc(p) + ' <span>' + counts[p] + '</span></button>';
    });
    sidePagesEl.innerHTML = html;
    sidePagesEl.querySelectorAll(".side-page").forEach(function (btn) {
      btn.addEventListener("click", function () { setPageFilter(btn.getAttribute("data-page") || "all"); });
    });
  }

  function countLayers(nodes) {
    var n = 0;
    (nodes || []).forEach(function (x) { n++; if (x.k) n += countLayers(x.k); });
    return n;
  }

  function renderSideLayers() {
    if (!sideLayersEl) return;
    var data = LAYERS[String(currentId)];
    var roots = (data && data.k) || [];
    if (sideLayersCount) sideLayersCount.textContent = roots.length ? countLayers(roots) + " layer" : "0 layer";
    if (!roots.length) {
      sideLayersEl.innerHTML = '<div class="side-empty">Frame ini belum punya data layer.</div>';
      return;
    }
    var html = '';
    function row(node, depth) {
      var id = String(node.id);
      var hasKids = node.k && node.k.length;
      var isCol = !!(collapsedLayers[id]);
      var pickable = node.w > 0 && node.h > 0;
      html += '<div class="side-layer' + (pickable ? ' pickable' : '') + (selectedLayerId === id ? ' sel' : '') + '" data-layer-id="' + esc(id) + '" data-pickable="' + (pickable ? '1' : '0') + '" style="padding-left:' + (depth * 13 + 4) + 'px" title="' + esc(node.n) + ' · ' + (node.t || '') + ' ' + (node.w || 0) + '×' + (node.h || 0) + '">' +
        '<span class="tw" data-tw="' + esc(id) + '">' + (hasKids ? (isCol ? '▸' : '▾') : '') + '</span>' +
        '<span class="ty">' + esc(node.t || '·') + '</span>' +
        (node.c ? '<span class="sw" style="background:' + esc(node.c) + '"></span>' : '') +
        '<span class="nm">' + esc(node.n || 'Layer') + '</span>' +
        '<span class="sz">' + Math.round(node.w || 0) + '×' + Math.round(node.h || 0) + '</span>' +
        '</div>';
      if (hasKids && !isCol) node.k.forEach(function (c) { row(c, depth + 1); });
    }
    roots.forEach(function (r) { row(r, 0); });
    sideLayersEl.innerHTML = html;
    sideLayersEl.querySelectorAll(".tw").forEach(function (tw) {
      tw.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var id = tw.getAttribute("data-tw");
        if (!id) return;
        collapsedLayers[id] = !collapsedLayers[id];
        renderSideLayers();
      });
    });
    sideLayersEl.querySelectorAll(".side-layer").forEach(function (el) {
      el.addEventListener("click", function () {
        if (el.getAttribute("data-pickable") !== "1") return;
        selectLayer(el.getAttribute("data-layer-id"));
      });
    });
  }

  function findLayer(nodes, id) {
    for (var i = 0; i < (nodes || []).length; i++) {
      if (String(nodes[i].id) === String(id)) return nodes[i];
      if (nodes[i].k) { var r = findLayer(nodes[i].k, id); if (r) return r; }
    }
    return null;
  }
  function selectLayer(id) {
    selectedLayerId = String(id);
    renderSideLayers();
    drawLayerSelection();
    var data = LAYERS[String(currentId)];
    var node = findLayer((data && data.k) || [], id);
    if (node) toast((node.n || 'Layer') + " · " + (node.t || '') + " " + node.w + "×" + node.h);
  }
  function drawLayerSelection() {
    frameBox.querySelectorAll(".layer-sel-box").forEach(function (el) { el.remove(); });
    if (!selectedLayerId) return;
    var data = LAYERS[String(currentId)];
    var node = findLayer((data && data.k) || [], selectedLayerId);
    if (!node || !node.w || !node.h) return;
    var px = node.px !== undefined ? node.px : Math.max(0, (findFrame(currentId).width - node.w) / 2);
    var py = node.py !== undefined ? node.py : Math.max(0, (findFrame(currentId).height - node.h) / 2);
    var box = document.createElement("div");
    box.className = "layer-sel-box";
    box.style.left = px + "px";
    box.style.top = py + "px";
    box.style.width = node.w + "px";
    box.style.height = node.h + "px";
    box.setAttribute("data-l", node.n || "Layer");
    frameBox.appendChild(box);
  }

  // ---------- Data loading ----------
  function loadAll() {
    // Load PAIISOL-Service-Hub-r49 data directly (works whether served at / or /board.html)
    return Promise.all([
      fetch("./r49-frames.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
      fetch("./assets/r49-hotspots.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch("./flows.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return []; }),
      fetch("./assets/r49-layers.json", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return {}; })
    ]).then(function (res) {
      var frames = res[0] || [];
      HOTSPOTS = res[1] || {};
      FLOWS = res[2] || [];
      LAYERS = res[3] || {};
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
    opt0.value = ""; opt0.textContent = "— Flow (" + FLOWS.length + ") —";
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
  function syncFlowSelect(id) {
    if (!flowSel || !flowSel.options.length) return;
    flowSel.value = "";
    for (var i = 0; i < flowSel.options.length; i++) {
      if (flowSel.options[i].value === String(id)) { flowSel.selectedIndex = i; return; }
    }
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
    if (activePage !== "all" && f.page !== activePage) {
      activePage = "all";
      if (pageSel) pageSel.value = "all";
      if (!opts.noHistory) toast("Pindah lintas halaman — filter diset ke Semua halaman");
    }
    status(f.name + " · " + f.width + "×" + f.height + " · " + (f.page || ""));
    syncFlowSelect(currentId);

    frameBox.style.width = f.width + "px";
    frameBox.style.height = f.height + "px";
    frameImg.onerror = function () {
      // fallback to 0.5x frames if HD missing (once)
      if (frameImg.src.indexOf("frames-hd") !== -1) frameImg.src = frameSrc(f, false);
    };
    frameImg.src = frameSrc(f, true);
    frameImg.alt = f.name;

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
      lbl.textContent = (h.name || "") + " → " + actSummary(h.acts);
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
    updateLargeNav(f);
    selectedLayerId = null;
    renderSidePages();
    renderSideLayers();
    if (inspector && inspector.classList.contains("open")) renderInspector(currentId);
    if (overviewBack && overviewBack.classList.contains("open")) renderOverview();
    updateNavButtons();
    syncDeepLink();
    scheduleSaveState();
  }

  // Large frame (e.g. 3800x3800 Wireflow): quadrant navigator visible only on huge frames
  function updateLargeNav(f) {
    if (!largeNav) return;
    var isLarge = f && (f.width > 2200 || f.height > 2200);
    largeNav.classList.toggle("on", !!isLarge);
    if (isLarge) {
      if (lnSub) lnSub.textContent = f.width + "×" + f.height;
      view.scale = Math.min(1, Math.max(view.scale, 0.28));
    }
  }
  function jumpQuadrant(qx, qy) {
    var f = findFrame(currentId);
    if (!f) return;
    var rect = stage.getBoundingClientRect();
    var pad = 24;
    var targetScale = Math.max(0.28, Math.min(1, Math.min((rect.width - pad * 2) / (f.width / 2), (rect.height - pad * 2) / (f.height / 2))));
    view.scale = targetScale;
    view.tx = (rect.width - f.width * targetScale) / 2 - (qx ? 1 : -1) * (f.width * targetScale) / 4 + (qx ? 0 : 0);
    view.ty = (rect.height - f.height * targetScale) / 2 - (qy ? 1 : -1) * (f.height * targetScale) / 4;
    applyView();
  }
  if (largeNav) {
    largeNav.querySelectorAll("button[data-quad]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = btn.getAttribute("data-quad").split(",");
        jumpQuadrant(parseInt(p[0], 10), parseInt(p[1], 10));
      });
    });
    var lnFit = document.getElementById("ln-fit");
    if (lnFit) lnFit.addEventListener("click", fitToStage);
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
      syncDeepLink();
      return;
    }
    var top = overlayStack[overlayStack.length - 1];
    var f = findFrame(top.id);
    if (!f) { overlayStack.pop(); renderOverlayTop(resetView); return; }
    overlayBack.classList.add("open");
    if (overlayTitle) overlayTitle.textContent = f.name + " · " + f.width + "×" + f.height + (overlayStack.length > 1 ? " · +" + (overlayStack.length - 1) : "");
    overlayStage.style.width = f.width + "px";
    overlayStage.style.height = f.height + "px";
    overlayImg.onerror = function () {
      if (overlayImg.src.indexOf("frames-hd") !== -1) overlayImg.src = frameSrc(f, false);
    };
    overlayImg.src = frameSrc(f, true);
    overlayImg.alt = f.name;
    overlayStage.querySelectorAll(".hotspot").forEach(function (el) { el.remove(); });
    top.hotspots.forEach(function (h) {
      var el = document.createElement("div");
      el.className = "hotspot";
      el.style.left = h.x + "px"; el.style.top = h.y + "px";
      el.style.width = h.w + "px"; el.style.height = h.h + "px";
      el.title = h.name || "hotspot";
      var lbl = document.createElement("span");
      lbl.className = "hotspot-label";
      lbl.textContent = (h.name || "") + " → " + actSummary(h.acts);
      el.appendChild(lbl);
      el.addEventListener("click", function (ev) { ev.stopPropagation(); runHotspot(h); });
      overlayStage.appendChild(el);
    });
    if (resetView || !top.ov) fitOverlay();
    else { ov = top.ov; applyOverlayTransform(); }
    syncDeepLink();
    if (inspector && inspector.classList.contains("open")) renderInspector(top.id);
  }
  if (overlayBack) overlayBack.addEventListener("click", function (ev) {
    if (ev.target === overlayBack) closeAllOverlays();
  });
  document.getElementById("overlay-close").addEventListener("click", closeAllOverlays);
  document.getElementById("ov-zin").addEventListener("click", function () { overlayZoomAt(1.25); });
  document.getElementById("ov-zout").addEventListener("click", function () { overlayZoomAt(0.8); });
  document.getElementById("ov-fit").addEventListener("click", fitOverlay);
  document.getElementById("ov-actual").addEventListener("click", setOverlayActual);
  document.getElementById("ov-inspect").addEventListener("click", function () {
    if (!overlayStack.length) return;
    var id = overlayStack[overlayStack.length - 1].id;
    closeAllOverlays();
    openInspector(id);
  });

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
    if (ev.target.closest("#overview-back") || ev.target.closest("#inspector")) return;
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
    if (ev.target.closest(".hotspot") || ev.target.closest(".board-overlay-box") || ev.target.closest("button") || ev.target.closest(".overview-back") || ev.target.closest(".inspector")) return;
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
  function navigateTo(id) {
    renderFrame(String(id), { fit: true });
  }
  function pageIndexInList() {
    var list = activePage === "all" ? FRAME_LIST : pageList();
    if (!list.length) list = FRAME_LIST;
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (String(list[i].id) === String(currentId)) { idx = i; break; } }
    return { list: list, idx: idx };
  }
  function updateNavButtons() {
    var pi = pageIndexInList();
    if (btnPrev) btnPrev.disabled = pi.idx <= 0;
    if (btnNext) btnNext.disabled = pi.idx < 0 || pi.idx >= pi.list.length - 1;
  }
  document.getElementById("btn-back").addEventListener("click", function () {
    if (overlayStack.length) { closeAllOverlays(); return; }
    if (!history.length) { toast("Tidak ada riwayat"); return; }
    var prev = history.pop();
    renderFrame(prev.id, { noHistory: true, fit: false, view: prev.view });
    scheduleSaveState();
  });
  if (btnPrev) btnPrev.addEventListener("click", function () { stepFrame(-1); });
  if (btnNext) btnNext.addEventListener("click", function () { stepFrame(1); });
  document.getElementById("btn-fullscreen").addEventListener("click", function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {});
  });
  if (btnSide && sideEl) {
    btnSide.addEventListener("click", function () {
      var collapsed = sideEl.classList.toggle("collapsed");
      btnSide.classList.toggle("on", !collapsed);
      setTimeout(function () { if (currentId) fitToStage(); }, 30);
    });
  }
  btnHints.addEventListener("click", function () {
    var on = stage.classList.toggle("show-hotspots");
    btnHints.classList.toggle("active", on);
  });

  // ---------- Theme cycle (light → dark → system) ----------
  function applyTheme(mode) {
    var resolved = mode === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.style.colorScheme = resolved;
  }
  function themeLabel() {
    var cur = localStorage.getItem("theme") || "light";
    return cur === "light" ? "◐ Terang" : cur === "dark" ? "◑ Gelap" : "◒ Sistem";
  }
  if (btnTheme) {
    btnTheme.textContent = "◐";
    btnTheme.title = "Tema: " + themeLabel();
    btnTheme.addEventListener("click", function () {
      var cur = localStorage.getItem("theme") || "light";
      var next = cur === "light" ? "dark" : cur === "dark" ? "system" : "light";
      localStorage.setItem("theme", next);
      applyTheme(next);
      btnTheme.title = "Tema: " + themeLabel();
      toast("Tema: " + (next === "light" ? "Terang" : next === "dark" ? "Gelap" : "Ikut sistem"));
    });
  }

  // ---------- Overview grid ----------
  function openOverview() {
    if (!overviewBack) return;
    overviewBack.classList.add("open");
    renderOverview();
  }
  function closeOverview() {
    if (overviewBack) overviewBack.classList.remove("open");
  }
  function toggleOverview() {
    if (!overviewBack) return;
    if (overviewBack.classList.contains("open")) closeOverview(); else openOverview();
  }
  function renderOverview() {
    if (!overviewBack) return;
    var list = activePage === "all" ? FRAME_LIST : pageList();
    if (overviewTitle) overviewTitle.textContent = activePage === "all" ? "Overview · Semua halaman" : "Overview · " + activePage;
    if (overviewCount) overviewCount.textContent = list.length + " frame · klik untuk membuka";
    var counts = {};
    FRAME_LIST.forEach(function (f) { var p = f.page || "Lainnya"; counts[p] = (counts[p] || 0) + 1; });
    if (overviewPages) {
      var pages = Object.keys(counts).sort();
      overviewPages.innerHTML =
        '<button type="button" class="page-tab' + (activePage === "all" ? " on" : "") + '" data-page="all">Semua <span class="cnt">' + FRAME_LIST.length + '</span></button>' +
        pages.map(function (p) {
          return '<button type="button" class="page-tab' + (activePage === p ? " on" : "") + '" data-page="' + esc(p) + '">' + esc(p) + ' <span class="cnt">' + counts[p] + '</span></button>';
        }).join("");
      overviewPages.querySelectorAll(".page-tab").forEach(function (btn) {
        btn.addEventListener("click", function () {
          setPageFilter(btn.getAttribute("data-page") || "all");
        });
      });
    }
    overviewGrid.innerHTML = list.map(function (f) {
      return '<button type="button" class="ov-card' + (String(f.id) === String(currentId) ? ' current' : '') + '" data-id="' + esc(f.id) + '">' +
        '<img loading="lazy" decoding="async" src="' + esc(frameSrc(f, false)) + '" alt="' + esc(f.name) + '">' +
        '<b>' + esc(f.name) + '</b>' +
        '<small>' + f.width + '×' + f.height + ' · ' + hotspotCount(f.id) + ' hotspot</small>' +
        '</button>';
    }).join("");
  }
  if (overviewBack) {
    document.getElementById("btn-overview").addEventListener("click", toggleOverview);
    document.getElementById("overview-close").addEventListener("click", closeOverview);
    overviewGrid.addEventListener("click", function (ev) {
      var card = ev.target.closest(".ov-card"); if (!card) return;
      var id = card.getAttribute("data-id");
      closeOverview();
      renderFrame(id, { fit: true });
    });
  }

  // ---------- Inspector drawer ----------
  function openInspector(id) {
    if (!inspector) return;
    inspFrameId = String(id);
    renderInspector(inspFrameId);
    inspector.classList.add("open");
    if (btnInspect) btnInspect.classList.add("tool-active");
  }
  function closeInspector() {
    if (!inspector) return;
    inspector.classList.remove("open");
    if (btnInspect) btnInspect.classList.remove("tool-active");
  }
  function toggleInspector() {
    if (!inspector) return;
    if (inspector.classList.contains("open")) closeInspector();
    else {
      var id = overlayStack.length ? overlayStack[overlayStack.length - 1].id : currentId;
      if (id) openInspector(id);
    }
  }
  function renderInspector(id) {
    var f = findFrame(id);
    if (!f) { inspBody.innerHTML = '<div class="insp-empty">Frame tidak ditemukan.</div>'; return; }
    if (inspTitle) inspTitle.textContent = "Inspeksi · " + f.name;
    var hs = HOTSPOTS[String(id)] || [];
    var flows = FLOWS.filter(function (fl) { return String(fl.start) === String(id); });
    var layerData = LAYERS[String(id)];
    var layerCount = layerData && layerData.k ? countLayers(layerData.k) : 0;

    // pages list for quick jump
    var pages = {};
    FRAME_LIST.forEach(function (x) { var p = x.page || "Lainnya"; if (!pages[p]) pages[p] = x; });
    var pageKeys = Object.keys(pages).sort();

    var html = '';
    html += '<img class="insp-thumb" src="' + esc(frameSrc(f, true)) + '" alt="' + esc(f.name) + '" onerror="this.onerror=null;this.src=\'' + esc(frameSrc(f, false)) + '\'">';
    html += '<div class="insp-meta">' +
      '<span>Halaman</span><strong>' + esc(f.page || "-") + '</strong>' +
      '<span>Ukuran</span><strong>' + f.width + ' × ' + f.height + ' px</strong>' +
      '<span>ID frame</span><strong>' + esc(f.id) + '</strong>' +
      '<span>Hotspot</span><strong>' + hs.length + '</strong>' +
      '<span>Flow</span><strong>' + flows.length + '</strong>' +
      '<span>Layer</span><strong>' + layerCount + '</strong>' +
      '</div>';

    html += '<div class="insp-section"><h4>Halaman project</h4><div class="insp-list">';
    html += '<button type="button" class="insp-item"' + (activePage === "all" ? ' style="border-color:var(--brand);background:color-mix(in srgb, var(--brand) 10%, var(--background))"' : '') + ' data-goto-page="all"><span>Semua halaman</span><small>' + FRAME_LIST.length + ' frame</small></button>';
    pageKeys.forEach(function (p) {
      var cnt = FRAME_LIST.filter(function (x) { return (x.page || "Lainnya") === p; }).length;
      var isOn = activePage === p;
      html += '<button type="button" class="insp-item' + (isOn ? '" style="border-color:var(--brand);background:color-mix(in srgb, var(--brand) 10%, var(--background))"' : '') + '" data-goto-page="' + esc(p) + '"><span>' + esc(p) + '</span><small>' + cnt + ' frame</small></button>';
    });
    html += '</div></div>';

    html += '<div class="insp-section"><h4>Utilitas</h4><div class="insp-list">' +
      '<button type="button" class="insp-item" data-act="zoom-frame">Buka sebagai frame utama <small>frame</small></button>' +
      '<button type="button" class="insp-item" data-act="open-overlay">Buka di overlay interaktif <small>overlay</small></button>' +
      '<button type="button" class="insp-item" data-act="copy-link">Salin tautan frame <small>URL</small></button>' +
      '<a class="insp-item" href="./run.html?file=' + encodeURIComponent('projects/PAIISOL-Service-Hub-r49.figcraft') + '" target="_blank" rel="noopener">Edit di Studio <small>run.html</small></a>' +
      '</div></div>';

    if (flows.length) {
      html += '<div class="insp-section"><h4>Flow dimulai di sini</h4><div class="insp-list">';
      flows.forEach(function (fl) {
        html += '<button type="button" class="insp-item" data-flow="' + esc(fl.name) + '" data-dest="' + esc(fl.start) + '"><span>' + esc(fl.name) + '</span><small>flow</small></button>';
      });
      html += '</div></div>';
    }

    html += '<div class="insp-section"><h4>Interaksi (' + hs.length + ')</h4>';
    if (!hs.length) {
      html += '<div class="insp-empty">Frame ini tidak punya hotspot.</div>';
    } else {
      html += '<div class="insp-list">';
      hs.forEach(function (h, i) {
        var acts = h.acts || [];
        var dest = acts.length ? acts.map(destLabel).join(" · ") : "—";
        html += '<button type="button" class="insp-item" data-hs="' + i + '" title="' + esc(dest) + '"><span>' + esc(h.name || ("Hotspot " + (i + 1))) + '</span><small>' + esc(acts.length ? acts[0].type : "—") + '</small></button>';
      });
      html += '</div>';
    }
    html += '</div>';

    inspBody.innerHTML = html;
    inspBody.scrollTop = 0;

    inspBody.querySelectorAll("[data-act]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-act");
        if (act === "zoom-frame") {
          closeAllOverlays();
          closeInspector();
          renderFrame(String(id), { fit: true });
        } else if (act === "open-overlay") {
          openOverlay(String(id));
        } else if (act === "copy-link") {
          var link = location.origin + location.pathname + "?frame=" + encodeURIComponent(currentId);
          if (overlayStack.length) link += "&overlay=" + encodeURIComponent(overlayStack[overlayStack.length - 1].id);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(function () { toast("Tautan disalin: ?frame=" + currentId + (overlayStack.length ? "&overlay=" + overlayStack[overlayStack.length - 1].id : "")); }, function () { toast(link); });
          } else toast(link);
        }
      });
    });
    inspBody.querySelectorAll("[data-goto-page]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setPageFilter(btn.getAttribute("data-goto-page") || "all");
      });
    });
    inspBody.querySelectorAll("[data-flow]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        closeAllOverlays();
        closeInspector();
        renderFrame(String(btn.getAttribute("data-dest")), { fit: true });
      });
    });
    inspBody.querySelectorAll("[data-hs]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = parseInt(btn.getAttribute("data-hs"), 10);
        var h = hs[idx]; if (!h) return;
        runHotspot(h);
      });
    });
  }
  if (inspector) {
    if (btnInspect) btnInspect.addEventListener("click", toggleInspector);
    document.getElementById("insp-close").addEventListener("click", closeInspector);
  }

  // ---------- Frame picker ----------
  var pickerBack = document.getElementById("picker-back");
  var pickerInput = document.getElementById("picker-input");
  var pickerList = document.getElementById("picker-list");
  var pickerResults = [];
  var pickerSel = 0;

  function renderPicker() {
    var q = (pickerInput.value || "").toLowerCase().trim();
    pickerResults = FRAME_LIST.filter(function (f) {
      if (!q) return true;
      return f.name.toLowerCase().indexOf(q) !== -1 || String(f.id).indexOf(q) !== -1 || (f.page || "").toLowerCase().indexOf(q) !== -1;
    }).slice(0, 120);
    if (pickerSel >= pickerResults.length) pickerSel = 0;

    var html = '';
    var lastPage = null;
    pickerResults.forEach(function (f, i) {
      if (f.page !== lastPage) {
        lastPage = f.page;
        html += '<div class="picker-group">' + esc(f.page || "Lainnya") + '</div>';
      }
      var cls = "picker-item" + (i === pickerSel ? " sel" : "") + (String(f.id) === String(currentId) ? " current" : "");
      html += '<div class="' + cls + '" data-idx="' + i + '" data-id="' + esc(f.id) + '"><div>' + esc(f.name) + '</div><span>' + f.width + '×' + f.height + ' · ' + hotspotCount(f.id) + ' hs</span></div>';
    });
    pickerList.innerHTML = html || '<div style="padding:16px;color:var(--muted-foreground)">Tidak ada frame cocok</div>';
  }
  function scrollPickerSel() {
    var el = pickerList.querySelector(".picker-item.sel");
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }
  function pickSelected() {
    var f = pickerResults[pickerSel];
    if (!f) return;
    closePicker();
    renderFrame(String(f.id), { fit: true });
  }
  function openPicker() {
    pickerBack.classList.add("open");
    pickerInput.value = "";
    pickerSel = 0;
    renderPicker();
    setTimeout(function () { pickerInput.focus(); }, 20);
  }
  function closePicker() { pickerBack.classList.remove("open"); }
  document.getElementById("btn-picker").addEventListener("click", openPicker);
  document.getElementById("picker-close").addEventListener("click", closePicker);
  pickerBack.addEventListener("click", function (ev) { if (ev.target === pickerBack) closePicker(); });
  pickerInput.addEventListener("input", function () { pickerSel = 0; renderPicker(); });
  pickerInput.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowDown") { ev.preventDefault(); pickerSel = Math.min(pickerResults.length - 1, pickerSel + 1); renderPicker(); scrollPickerSel(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); pickerSel = Math.max(0, pickerSel - 1); renderPicker(); scrollPickerSel(); }
    else if (ev.key === "Enter") { ev.preventDefault(); pickSelected(); }
    else if (ev.key === "Escape") { closePicker(); }
  });
  pickerList.addEventListener("click", function (ev) {
    var item = ev.target.closest(".picker-item"); if (!item) return;
    var id = item.getAttribute("data-id");
    closePicker();
    renderFrame(id, { fit: true });
  });

  // ---------- Help modal ----------
  function openHelp() { if (helpBack) helpBack.classList.add("open"); }
  function closeHelp() { if (helpBack) helpBack.classList.remove("open"); }
  if (helpBack) {
    if (btnHelp) btnHelp.addEventListener("click", openHelp);
    document.getElementById("help-close").addEventListener("click", closeHelp);
    helpBack.addEventListener("click", function (ev) { if (ev.target === helpBack) closeHelp(); });
  }

  // ---------- Keyboard ----------
  document.addEventListener("keydown", function (ev) {
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); openPicker(); return; }
    if (ev.key === "?") { ev.preventDefault(); openHelp(); return; }
    if (ev.key === "Escape") {
      if (helpBack && helpBack.classList.contains("open")) { closeHelp(); return; }
      if (pickerBack.classList.contains("open")) { closePicker(); return; }
      if (overlayStack.length) { closeAllOverlays(); return; }
      if (overviewBack && overviewBack.classList.contains("open")) { closeOverview(); return; }
      if (inspector && inspector.classList.contains("open")) { closeInspector(); return; }
      return;
    }
    if (helpBack && helpBack.classList.contains("open")) return;
    if (ev.key === "o" || ev.key === "O") { ev.preventDefault(); toggleOverview(); return; }
    if (ev.key === "i" || ev.key === "I") { ev.preventDefault(); toggleInspector(); return; }
    if (overlayStack.length) {
      if (ev.key === "+" || ev.key === "=") { overlayZoomAt(1.2); return; }
      if (ev.key === "-") { overlayZoomAt(0.83); return; }
      if (ev.key === "0") { fitOverlay(); return; }
      return;
    }
    if (overviewBack && overviewBack.classList.contains("open")) return;
    if (inspector && inspector.classList.contains("open")) return;
    if (ev.key === "ArrowRight" || ev.key === " " || ev.key === "n" || ev.key === "N") {
      ev.preventDefault(); stepFrame(1); return;
    }
    if (ev.key === "ArrowLeft") { ev.preventDefault(); stepFrame(-1); return; }
    if (ev.key === "r" || ev.key === "R") { ev.preventDefault(); fitToStage(); return; }
    if (ev.key === "+" || ev.key === "=") { zoomAt(1.2); return; }
    if (ev.key === "-") { zoomAt(0.83); return; }
    if (ev.key === "h" || ev.key === "H") { btnHints.click(); return; }
  });
  function stepFrame(delta) {
    var pi = pageIndexInList();
    var list = pi.list, idx = pi.idx;
    if (!list.length) return;
    if (idx < 0) { renderFrame(String(list[0].id), { fit: true }); return; }
    var t = Math.max(0, Math.min(list.length - 1, idx + delta));
    if (t === idx) return;
    renderFrame(String(list[t].id), { fit: true });
  }

  // ---------- Init ----------
  if (btnHelp) btnHelp.addEventListener("click", openHelp);
  setLoading(true, "Memuat data board r49…");
  loadAll().then(function () {
    setLoading(false);
    var params = new URLSearchParams(location.search);
    var initial = params.get("start") || params.get("frame") || params.get("file") || "";
    if (initial && /PAIISOL/i.test(initial)) {
      initial = (FLOWS[0] && FLOWS[0].start) ? String(FLOWS[0].start) : "3";
    }
    if (!params.get("frame") && !params.get("start") && !params.get("file")) {
      var st = loadState();
      if (st && st.frameId && FRAMES[String(st.frameId)]) {
        initial = String(st.frameId);
        if (st.page && pageSel) {
          // restore page filter if that option still exists
          for (var p = 0; p < pageSel.options.length; p++) {
            if (pageSel.options[p].value === st.page) { activePage = st.page; pageSel.selectedIndex = p; break; }
          }
        }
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
    if (params.get("overlay") && findFrame(params.get("overlay"))) {
      openOverlay(params.get("overlay"));
    }
    window.addEventListener("resize", function () { /* keep current zoom; Fit button to refit */ });
    toast("Board r49 siap — klik hotspot, 🔎 Detail untuk inspeksi frame");
  }).catch(function (e) {
    setLoading(true, "Gagal memuat board: " + (e && e.message ? e.message : e));
    toast("Gagal memuat board");
  });
})();
