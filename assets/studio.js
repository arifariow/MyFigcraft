// MyFigcraft Studio — full control layer for the hosted FigCraft editor (?host=parent&control&save=managed)
// Uses the official window.figcraft control API inside the same-origin editor iframe.
(function () {
  var frame = document.getElementById("editor-frame");
  var wrap = document.getElementById("frame-wrap");
  var statusEl = document.getElementById("status");
  var fileSel = document.getElementById("file-select");
  var dlBtn = document.getElementById("btn-download-saved");
  var toastEl = document.getElementById("toast");
  var params = new URLSearchParams(window.location.search);

  var r49Bytes = null, r49Name = "", lastBlobUrl = null, lastIdbKey = "";
  var fc = null; // window.figcraft proxy from iframe
  var editorReady = false; // true after figcraft:ready
  var autoSync = false;
  var pushTimer = null;
  var pendingPushBytes = null;
  var lastPushAt = 0;
  var lastSavedBytes = null, lastSavedName = ""; // latest saved .figcraft bytes available for push
  var initialFileParam = new URLSearchParams(window.location.search).get("file");
  var SYNC_KEY = "myfigcraft_autosync";
  var SECRET_KEY = "myfigcraft_publish_secret";
  var AUTOSAVE_ONLY_ON_SAVE = true;
  try { autoSync = localStorage.getItem(SYNC_KEY) === "1"; } catch (e) {}

  function $(id) { return document.getElementById(id); }
  function setStatus(t) { if (statusEl) statusEl.textContent = t; }
  var toastTimer = null;
  function toast(msg, isErr) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.className = "toast show" + (isErr ? " err" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = "toast"; }, 2600);
  }

  // ---- File selection / fetching ----
  function normalizePath(v) { return String(v || "").trim().replace(/^\.\//, "").replace(/^\/+/, ""); }
  function applyInitialFile() {
    var initial = params.get("file");
    if (!initial) return;
    var norm = normalizePath(initial);
    var matched = false;
    for (var i = 0; i < fileSel.options.length; i++) {
      if (normalizePath(fileSel.options[i].value) === norm ||
          fileSel.options[i].value.split("/").pop() === norm.split("/").pop()) {
        fileSel.selectedIndex = i; matched = true; break;
      }
    }
    if (!matched) {
      var opt = document.createElement("option");
      opt.value = norm.startsWith("projects/") ? norm : ("projects/" + norm);
      opt.textContent = opt.value.split("/").pop();
      fileSel.appendChild(opt);
      fileSel.value = opt.value;
    }
  }
  applyInitialFile();

  function currentFile() { return fileSel.value; }
  function currentName() { return currentFile().split("/").pop(); }

  function fetchFile(path) {
    var name = path.split("/").pop();
    setStatus("Mengunduh " + name + "…");
    return fetch("./" + path, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
      .then(function (buf) {
        r49Bytes = buf; r49Name = name;
        if (dlBtn) { dlBtn.href = "./" + path; dlBtn.download = name; dlBtn.textContent = "Unduh " + name; dlBtn.hidden = false; }
        setStatus(name + " siap (" + (buf.byteLength / 1048576).toFixed(1) + " MB) — menunggu editor…");
        return buf;
      });
  }

  function postHostHello() {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage({ type: "figcraft:host", version: "1", handoff: false, export: true }, window.location.origin);
  }

  // Poll for window.figcraft availability (needed because ?control installs it during wasm startup,
  // slightly before/after figcraft:ready).
  function ensureApi(timeoutMs) {
    return new Promise(function (resolve, reject) {
      var deadline = Date.now() + (timeoutMs || 8000);
      (function poll() {
        fc = getApi();
        if (fc) return resolve(fc);
        if (Date.now() > deadline) return reject(new Error("Control API belum siap — tunggu editor selesai memuat / klik Reload"));
        setTimeout(poll, 120);
      })();
    });
  }
  function openViaControl(fileName, bytes) {
    // Prefer official control API openFile(name, Uint8Array) when available; fallback to host message.
    return ensureApi(12000).then(function (api) {
      try {
        if (typeof api.openFile === "function") {
          return api.openFile(fileName, new Uint8Array(bytes.slice(0))).then(function (r) {
            setStatus("PAIISOL · " + fileName + " dibuka via control API");
            return r;
          });
        }
      } catch (e) {}
      postHostHello();
      frame.contentWindow.postMessage({ type: "figcraft:open", name: fileName, bytes: new Uint8Array(bytes.slice(0)) }, window.location.origin);
      setStatus("PAIISOL · " + fileName + " dibuka di editor");
      return null;
    }).catch(function (e) {
      // fallback silently to host message so file still opens
      postHostHello();
      if (frame.contentWindow && bytes) {
        frame.contentWindow.postMessage({ type: "figcraft:open", name: fileName, bytes: new Uint8Array(bytes.slice(0)) }, window.location.origin);
      }
      setStatus("PAIISOL · " + fileName + " dibuka (host fallback)");
      return null;
    });
  }

  function sendOpen() {
    if (!r49Bytes || !frame.contentWindow) return;
    postHostHello();
    // Try to focus the view on the first frame/page and zoom fit after opening
    openViaControl(r49Name, r49Bytes).then(function () {
      return ensureApi(10000);
    }).then(function (api) {
      return api.execute("view.zoomFit", {}).catch(function () {});
    }).catch(function () {});
  }

  function triggerDownload(name, bytes) {
    if (lastBlobUrl) URL.revokeObjectURL(lastBlobUrl);
    var blob = new Blob([bytes], { type: "application/octet-stream" });
    lastBlobUrl = URL.createObjectURL(blob);
    var outName = name || r49Name;
    if (dlBtn) { dlBtn.href = lastBlobUrl; dlBtn.download = outName; dlBtn.textContent = "Unduh " + outName; dlBtn.hidden = false; }
    try {
      var a = document.createElement("a");
      a.href = lastBlobUrl; a.download = outName; a.style.display = "none";
      document.body.appendChild(a); a.click();
      setTimeout(function () { a.remove(); }, 1000);
    } catch (e) {}
  }

  function saveToIndexedDb(name, buffer) {
    try {
      if (!window.indexedDB) return;
      var req = indexedDB.open("myfigcraft-paiisol", 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      };
      req.onsuccess = function () {
        try {
          var db = req.result, tx = db.transaction("files", "readwrite");
          tx.objectStore("files").put({ name: name, savedAt: Date.now(), bytes: buffer }, name);
          lastIdbKey = name;
        } catch (e) {}
      };
    } catch (e) {}
  }

  // ---- Host bridge messages ----
  window.addEventListener("message", function (ev) {
    if (ev.origin !== window.location.origin) return;
    if (ev.source !== frame.contentWindow) return;
    var d = ev.data;
    if (!d || typeof d.type !== "string") return;

    if (d.type === "figcraft:ready") {
      editorReady = true;
      setStatus("Editor siap — membuka " + r49Name + "…");
      postHostHello();
      if (r49Bytes) sendOpen();
      else fetchFile(currentFile()).then(sendOpen).catch(function (e) { setStatus("Gagal memuat: " + e.message); });
      return;
    }
    if (d.type === "figcraft:dirty") {
      setStatus(d.dirty ? "Ada perubahan belum disimpan" : "Semua perubahan tersimpan");
      if (d.dirty && autoSync) scheduleAutoSave();
      return;
    }
    if (d.type === "figcraft:save") {
      var raw = d.bytes, bytes = null;
      if (raw instanceof ArrayBuffer) bytes = raw;
      else if (raw && typeof raw.byteLength === "number") bytes = raw.buffer ? raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) : raw;
      if (!bytes) return;
      var outName = d.name || r49Name;
      lastSavedBytes = bytes; lastSavedName = outName;
      triggerDownload(outName, bytes);
      saveToIndexedDb(outName, bytes);
      if (d.id) frame.contentWindow.postMessage({ type: "figcraft:saved", id: d.id }, window.location.origin);
      setStatus(d.export ? "Ekspor siap: " + outName : "Tersimpan: " + outName);
      if (!d.export && outName.toLowerCase().endsWith(".figcraft")) {
        if (autoSync) pushToGitHub(outName, bytes);
        else updateSyncInfo("Auto-Sync OFF — file lokal tersimpan (" + new Date().toLocaleTimeString("id-ID") + ")");
      }
      return;
    }
    if (d.type === "figcraft:failed") { setStatus("Editor error: " + (d.error || "tidak diketahui")); toast("Editor error: " + (d.error || "?"), true); return; }
    if (d.type === "figcraft:published") {
      if (d.error) toast("Publish gagal: " + d.error, true);
      else toast("Terpublish: " + (d.edit || d.file || ""));
      return;
    }
  });

  // ---- Control API proxy (same-origin iframe) ----
  function getApi() {
    try {
      var w = frame.contentWindow;
      if (w && w.figcraft && typeof w.figcraft.execute === "function") return w.figcraft;
    } catch (e) {}
    return null;
  }
  function requireApi() {
    fc = getApi();
    if (!fc) { toast("Control API belum siap — tunggu editor selesai memuat", true); return null; }
    return fc;
  }
  function exec(cmd, p) {
    return ensureApi(8000).then(function (api) {
      return api.execute(cmd, p || {});
    }).then(function (r) { toast(cmd + " ✓"); return r; })
      .catch(function (e) { toast(cmd + ": " + (e && e.message ? e.message : e), true); throw e; });
  }
  function req(method, p) {
    return ensureApi(8000).then(function (api) {
      return api.request(method, p || {});
    });
  }
  function selectionIds() { return ensureApi(8000).then(function (api) { return api.docInspect({ depth: 0, fields: ["name", "type", "x", "y", "width", "height"] }); }).then(function (d) { return d.selection || []; }); }

  function runWithSelection(cmd, extraParams) {
    return ensureApi(8000).then(function (api) {
      return api.docInspect({ depth: 0, fields: ["name"] }).then(function (doc) {
        var sel = doc.selection && doc.selection.length ? doc.selection : null;
        var p = Object.assign({}, extraParams || {});
        if (sel && p.ids === undefined) p.ids = sel;
        if (sel && p.id === undefined) p.id = sel[0];
        return api.execute(cmd, p);
      });
    }).then(function (r) { toast(cmd + " ✓"); if (cmd === "inspect.code") showCode(r); if (cmd === "proto.link") showLinkResult(r); return r; })
      .catch(function (e) { toast(cmd + ": " + (e && e.message ? e.message : e), true); });
  }

  // ---- Paste hub (CSS / SVG / Image / Text / .figcraft / HTML design layers) ----
  function base64FromArrayBuffer(buf) {
    var b = new Uint8Array(buf), s = "", chunk = 0x8000;
    for (var i = 0; i < b.length; i += chunk) s += String.fromCharCode.apply(null, b.subarray(i, i + chunk));
    return btoa(s);
  }
  function pasteCss(css, x, y) {
    return ensureApi(8000).then(function (api) {
      var p = { css: css };
      if (typeof x === "number" && typeof y === "number") { p.x = x; p.y = y; }
      return api.execute("edit.pasteCss", p).then(function (r) { toast("CSS ditempel ✓"); return r; });
    }).catch(function (e) { toast("pasteCss: " + (e && e.message ? e.message : e), true); });
  }
  function pasteSvgText(svg) {
    return ensureApi(8000).then(function (api) {
      return api.execute("file.import", { data: btoa(unescape(encodeURIComponent(svg))), name: "pasted.svg" }).then(function (r) { toast("SVG ditempel ✓"); return r; });
    }).catch(function (e) { toast("SVG: " + (e && e.message ? e.message : e), true); });
  }
  function pasteImageBytes(name, buf) {
    return ensureApi(8000).then(function (api) {
      return api.execute("image.place", { data: base64FromArrayBuffer(buf), name: name || "pasted-image" }).then(function (r) { toast("Gambar ditempel ✓"); return r; });
    }).catch(function (e) { toast("Gambar: " + (e && e.message ? e.message : e), true); });
  }
  function pasteText(text) {
    return ensureApi(8000).then(function (api) {
      return api.execute("text.create", { text: text }).then(function (r) { toast("Teks ditempel ✓"); return r; });
    }).catch(function (e) { toast("Teks: " + (e && e.message ? e.message : e), true); });
  }
  function pasteDesignHtml(html) {
    return ensureApi(8000).then(function (api) {
      return api.execute("edit.pasteDesignLayers", { html: html }).then(function (r) { toast("HTML design layers ditempel ✓"); return r; });
    }).catch(function (e) { toast("HTML design layers: " + (e && e.message ? e.message : e), true); });
  }
  function openFigcraftBytes(name, buf) {
    setStatus("Membuka " + name + "…");
    openViaControl(name, new Uint8Array(buf.slice(0))).catch(function () {});
  }

  // Smart paste from OS clipboard (text / SVG / image / CSS / .figcraft file)
  function smartPasteFromClipboard(asText) {
    ensureApi(8000).then(function () {
      if (navigator.clipboard && navigator.clipboard.read) {
      navigator.clipboard.read().then(function (items) {
        var handled = false;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          if (it.types.indexOf("image/png") !== -1) {
            return it.getType("image/png").then(function (blob) { return blob.arrayBuffer(); })
              .then(function (buf) { handled = true; return pasteImageBytes("clipboard.png", buf); })
              .then(function () { toast("Gambar clipboard ditempel ✓"); });
          }
          if (it.types.indexOf("text/html") !== -1 && !handled) {
            return it.getType("text/html").then(function (b) { return b.text(); }).then(function (html) {
              handled = true;
              return pasteDesignHtml(html).then(function () { toast("HTML clipboard ditempel ✓"); })
                .catch(function () { return pasteText(html.replace(/<[^>]+>/g, " ")); });
            });
          }
          if (it.types.indexOf("text/plain") !== -1 && !handled) {
            return it.getType("text/plain").then(function (b) { return b.text(); }).then(function (txt) {
              handled = true; return pasteAnyText(txt);
            });
          }
        }
        if (!handled) {
          return navigator.clipboard.readText().then(pasteAnyText);
        }
      }).catch(function (e) {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(pasteAnyText).catch(function (e2) {
            toast("Izin clipboard ditolak: pakai Ctrl+V di dalam kanvas atau Paste Hub", true);
          });
        } else {
          toast("Browser tidak mendukung clipboard.read — pakai Paste Hub", true);
        }
      });
    } else if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(pasteAnyText).catch(function () { toast("Clipboard tidak bisa dibaca — pakai Paste Hub", true); });
    } else {
      toast("Clipboard API tidak tersedia — pakai Paste Hub", true);
    }
    });
  }

  function pasteAnyText(txt) {
    if (!txt || !txt.trim()) { toast("Clipboard kosong", true); return; }
    var t = txt.trim();
    if (/^<svg[\s>]/i.test(t) || /<svg[\s\S]*<\/svg>/i.test(t)) return pasteSvgText(t);
    if (/^data:image\//.test(t)) {
      var b64 = t.split(",")[1]; return exec("image.place", { data: b64 });
    }
    if (/^[^{}]*\{[^{}]*(?:color|background|width|height|padding|margin|font|border|display|flex|grid)[^{}]*\}/i.test(t)) {
      return pasteCss(t);
    }
    // Markdown document if starts with heading
    if (/^#{1,3}\s/.test(t)) {
      return exec("node.create", { type: "document", markdown: t }).then(function () { toast("Markdown ditempel ✓"); });
    }
    return pasteText(t).then(function () { toast("Teks ditempel ✓"); });
  }

  // Real file drop / paste events on iframe document (forward image/file drops into editor commands)
  function attachDropAndPaste() {
    wrap.addEventListener("dragover", function (e) { e.preventDefault(); wrap.classList.add("dragover"); });
    wrap.addEventListener("dragleave", function (e) { if (e.target === wrap) wrap.classList.remove("dragover"); });
    wrap.addEventListener("drop", function (e) {
      e.preventDefault(); wrap.classList.remove("dragover");
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) handleDroppedFiles(files);
    });
    // Listen on iframe document too so drops inside the app are captured
    frame.addEventListener("load", function () {
      try {
        var doc = frame.contentDocument;
        if (!doc) return;
        doc.addEventListener("dragover", function (e) { e.preventDefault(); });
        doc.addEventListener("drop", function (e) {
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            e.preventDefault(); e.stopPropagation();
            handleDroppedFiles(e.dataTransfer.files);
          }
        }, true);
        doc.addEventListener("paste", function (e) {
          var dt = e.clipboardData;
          if (!dt) return;
          var files = dt.files;
          if (files && files.length) {
            var f = files[0];
            if (!f.type || !f.type.startsWith("image/")) {
              // Let app handle text; handle file types it can't
              if (/\.(figcraft|svg|css|json)$/i.test(f.name)) { e.preventDefault(); e.stopPropagation(); handleDroppedFiles(files); }
            }
          }
        }, true);
      } catch (err) {}
    });
  }

  function handleDroppedFiles(files) {
    ensureApi(8000).then(function () {
    Array.prototype.forEach.call(files, function (f) {
      var name = f.name || "dropped";
      var lower = name.toLowerCase();
      f.arrayBuffer().then(function (buf) {
        if (lower.endsWith(".figcraft")) {
          openFigcraftBytes(name, buf);
        } else if (lower.endsWith(".svg") || f.type === "image/svg+xml") {
          var text = new TextDecoder().decode(buf);
          pasteSvgText(text);
        } else if (lower.endsWith(".css")) {
          var css = new TextDecoder().decode(buf);
          pasteCss(css);
        } else if (f.type.startsWith("image/")) {
          // figcraft-cli image.place supports png/jpg/webp/gif/bmp; convert unsupported to png via canvas
          pasteImageBytes(name, buf);
        } else if (lower.endsWith(".md")) {
          var md = new TextDecoder().decode(buf);
          exec("node.create", { type: "document", markdown: md });
        } else if (lower.endsWith(".json")) {
          exec("file.import", { data: base64FromArrayBuffer(buf), name: name });
        } else {
          var txt = new TextDecoder().decode(buf);
          pasteAnyText(txt);
        }
      }).catch(function (e) { toast("Gagal proses " + name + ": " + e.message, true); });
    });
    }).catch(function (e) { toast("Control API belum siap: " + (e && e.message ? e.message : e), true); });
  }

  // ---- Code / inspector drawer ----
  var codeDrawer = $("code-drawer"), codePre = $("code-output"), codeLang = $("code-lang");
  function showCode(result) {
    if (!codeDrawer) return;
    codeDrawer.classList.add("open");
    var text = result && result.code ? result.code : JSON.stringify(result, null, 2);
    if (codePre) codePre.textContent = text;
  }
  function showLinkResult(r) {
    if (!r) return;
    var link = r.link || "";
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).catch(function () {});
    toast("Link prototipe: " + link + " (disalin)");
  }

  function runCodeInspect(lang) {
    runWithSelection("inspect.code", { language: lang || (codeLang ? codeLang.value : "css") }).then(function (r) { showCode(r); });
  }

  // ---- Export helpers ----
  function exportAndDownload(command, p, suggestedName) {
    ensureApi(8000).then(function (api) {
      toast("Mengekspor…");
      return api.execute(command, p || {}).then(function (res) {
        if (res && typeof res.data === "string") {
          var bin = atob(res.data), len = bin.length, arr = new Uint8Array(len);
          for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
          triggerDownload(res.name || suggestedName, arr.buffer);
          toast("Ekspor selesai ✓");
        } else if (res && res.files) {
          (res.files || []).forEach(function (f) {
            if (f.data) {
              var b = atob(f.data), n = b.length, a = new Uint8Array(n);
              for (var j = 0; j < n; j++) a[j] = b.charCodeAt(j);
              triggerDownload(f.name, a.buffer);
            }
          });
          toast("Ekspor " + (res.files.length) + " file ✓");
        } else {
          toast("Ekspor: " + JSON.stringify(res).slice(0, 120));
        }
      });
    }).catch(function (e) { toast("Ekspor gagal: " + (e && e.message ? e.message : e), true); });
  }

  // ---- Command palette ----
  var cmds = [];
  fetch("./assets/commands.json").then(function (r) { return r.json(); }).then(function (d) { cmds = d || []; }).catch(function () {});
  var paletteBack = $("palette"), paletteInput = $("palette-input"), paletteList = $("palette-list");
  var paletteParamBox = $("palette-params"), paletteParamInput = $("palette-param-input"), paletteRunBtn = $("palette-run");
  var paletteSelected = null;

  function renderPalette() {
    if (!paletteList) return;
    var q = (paletteInput.value || "").toLowerCase().trim();
    var list = cmds.filter(function (c) {
      if (!q) return true;
      return c.id.toLowerCase().indexOf(q) !== -1 || (c.label || "").toLowerCase().indexOf(q) !== -1 || (c.group || "").toLowerCase().indexOf(q) !== -1;
    }).slice(0, 120);
    paletteSelected = list[0] || null;
    paletteList.innerHTML = list.map(function (c, i) {
      return '<div class="cmd-item' + (i === 0 ? ' sel' : '') + '" data-id="' + c.id + '">' +
        '<span class="cid">' + c.id + '</span>' +
        '<span class="clabel">' + (c.label || '') + '</span>' +
        '<span class="cdesc">' + (c.desc || '').replace(/</g, '&lt;') + '</span>' +
      '</div>';
    }).join("") || '<div style="padding:16px;color:var(--muted-foreground)">Tidak ada perintah cocok</div>';
    if (paletteParamBox) paletteParamBox.classList.toggle("open", !!(paletteSelected && /\{[^}]+\}/.test(paletteSelected.desc || "")));
  }
  function selectPaletteCmd(id) {
    paletteSelected = cmds.find(function (c) { return c.id === id; });
    if (!paletteSelected) return;
    if (paletteParamBox) {
      paletteParamBox.classList.toggle("open", /\{[^}]+\}/.test(paletteSelected.desc || ""));
    }
    if (paletteParamInput) paletteParamInput.value = "";
  }
  function runPaletteCmd() {
    if (!paletteSelected) return;
    var raw = paletteParamInput ? paletteParamInput.value.trim() : "";
    var p = {};
    if (raw) { try { p = JSON.parse(raw); } catch (e) { toast("Params JSON tidak valid", true); return; } }
    exec(paletteSelected.id, p).then(function (r) {
      toast(paletteSelected.id + " ✓");
      if (r && r.code) showCode(r);
      if (r && r.link) showLinkResult(r);
    }).catch(function () {});
    closeModals();
  }
  function openPalette() {
    if (!paletteBack) return;
    paletteBack.classList.add("open");
    renderPalette();
    setTimeout(function () { paletteInput && paletteInput.focus(); }, 30);
  }
  function closeModals() {
    document.querySelectorAll(".modal-back.open").forEach(function (m) { m.classList.remove("open"); });
  }
  if (paletteInput) paletteInput.addEventListener("input", renderPalette);
  if (paletteList) paletteList.addEventListener("click", function (ev) {
    var item = ev.target.closest(".cmd-item"); if (!item) return;
    selectPaletteCmd(item.getAttribute("data-id"));
    if (paletteParamBox && !paletteParamBox.classList.contains("open")) runPaletteCmd();
  });
  if (paletteInput) paletteInput.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") { if (paletteParamBox && paletteParamBox.classList.contains("open")) runPaletteCmd(); }
    if (ev.key === "Escape") closeModals();
  });
  if (paletteRunBtn) paletteRunBtn.addEventListener("click", runPaletteCmd);

  // ---- Auto-Sync (auto-save + auto-push to GitHub -> Vercel auto-redeploy) ----
  function updateSyncInfo(text) {
    var el = $("sync-info"); if (el) el.textContent = "Status: " + text;
  }
  function refreshAutoSyncButton() {
    var b = $("btn-autosync-toggle");
    if (b) b.textContent = "☁ Auto-Sync: " + (autoSync ? "ON" : "OFF");
    if (b) b.style.borderColor = autoSync ? "var(--brand)" : "";
  }
  function scheduleAutoSave() {
    // Debounce save when dirty appears: 3 seconds after last edit.
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = null;
      ensureApi(8000).then(function (api) {
        // file.save in host mode saves via host bridge -> host gets figcraft:save message.
        return api.execute("file.save", {});
      }).catch(function (e) {
        updateSyncInfo("Auto-save: " + (e && e.message ? e.message : e));
      });
    }, 3000);
    updateSyncInfo("Perubahan terdeteksi — autosave dalam 3 dtk…");
  }
  function arrayBufferToBase64(buf) {
    var b = new Uint8Array(buf), s = "", chunk = 0x8000;
    for (var i = 0; i < b.length; i += chunk) s += String.fromCharCode.apply(null, b.subarray(i, i + chunk));
    return btoa(s);
  }
  function getSecret() {
    try { return localStorage.getItem(SECRET_KEY) || ""; } catch (e) { return ""; }
  }
  function setSecret(v) {
    try { if (v) localStorage.setItem(SECRET_KEY, v); else localStorage.removeItem(SECRET_KEY); } catch (e) {}
  }
  function pushToGitHub(fileName, arrayBuffer) {
    if (!arrayBuffer) return;
    var relPath = "projects/" + fileName;
    // If activeFile has subdir (examples), never push examples back — only main PAIISOL files.
    if (currentFile().indexOf("projects/examples/") === 0) {
      updateSyncInfo("File contoh resmi tidak di-push");
      return;
    }
    var secret = getSecret();
    updateSyncInfo("Push ke GitHub: " + relPath + "…");
    var headers = { "Content-Type": "application/json" };
    if (secret) headers["Authorization"] = "Bearer " + secret;
    fetch("/api/publish", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        file: relPath,
        base64: arrayBufferToBase64(arrayBuffer),
        message: "Auto-save: update " + fileName + " (" + new Date().toISOString().slice(0, 16).replace("T", " ") + ")"
      })
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "HTTP " + r.status }; });
    }).then(function (res) {
      if (res && res.ok) {
        lastPushAt = Date.now();
        updateSyncInfo("" + new Date().toLocaleTimeString("id-ID") + " — pushed " + relPath + " (Vercel deploying…)");
        toast("Tersimpan ke GitHub ✓ Vercel auto-deploy");
      } else {
        var err = (res && res.error) || "gagal";
        updateSyncInfo("Push gagal: " + err);
        toast("Auto-push gagal: " + err, true);
      }
    }).catch(function (e) {
      updateSyncInfo("Push gagal (offline / bukan Vercel): " + (e && e.message ? e.message : e));
      toast("Auto-push tidak tersedia (harus di Vercel)", true);
    });
  }
  function pushCurrentNow() {
    if (lastSavedBytes) {
      pushToGitHub(lastSavedName || currentName(), lastSavedBytes.slice(0));
    } else if (r49Bytes && currentFile().indexOf("projects/examples/") !== 0) {
      pushToGitHub(currentName(), r49Bytes.slice(0));
    } else {
      toast("Belum ada byte file aktif", true);
    }
  }

  // ---- Global keyboard shortcuts (captured when focus is on studio chrome, plus Ctrl+Shift+P anywhere) ----
  document.addEventListener("keydown", function (ev) {
    if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "p") { ev.preventDefault(); openPalette(); }
    if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "e") { ev.preventDefault(); exportAndDownload("file.export", { format: "png", scale: 1 }, "export.png"); }
    if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "k") { ev.preventDefault(); wrap && wrap.querySelector("input[type=file]") && wrap.querySelector("input[type=file]").click(); }
    if (ev.key === "Escape") closeModals();
  });

  // ---- Wire buttons ----
  function bind(id, fn) { var el = $(id); if (el) el.addEventListener("click", fn); }
  bind("btn-reload", function () { postHostHello(); fetchFile(currentFile()).then(sendOpen).catch(function (e) { setStatus("Gagal muat ulang: " + e.message); }); });
  bind("btn-webgl", function () { frame.src = "./editor/index.html?host=parent&save=managed&control&webgl"; r49Bytes = null; editorReady = false; });
  bind("btn-open-palette", openPalette);
  bind("btn-open-code", function () { codeDrawer.classList.toggle("open"); });
  bind("btn-close-code", function () { codeDrawer.classList.remove("open"); });
  bind("btn-copy-code", function () { if (codePre && navigator.clipboard) navigator.clipboard.writeText(codePre.textContent).then(function () { toast("Disalin ✓"); }); });
  bind("btn-open-pastehub", function () { var d = $("paste-drawer"); if (d) d.classList.toggle("open"); });
  bind("btn-close-pastehub", function () { var d = $("paste-drawer"); if (d) d.classList.remove("open"); });
  bind("btn-open-shortcuts", function () { var m = $("shortcuts"); if (m) m.classList.add("open"); });
  bind("btn-close-shortcuts", closeModals);
  bind("btn-smart-paste", function () { smartPasteFromClipboard(); });
  bind("btn-autosync-toggle", function () {
    autoSync = !autoSync;
    try { localStorage.setItem(SYNC_KEY, autoSync ? "1" : "0"); } catch (e) {}
    refreshAutoSyncButton();
    if (autoSync) {
      updateSyncInfo("ON — setiap Save akan push ke GitHub/Vercel");
      toast("Auto-Sync ON: Save akan auto-push ke GitHub");
    } else {
      updateSyncInfo("OFF");
      toast("Auto-Sync OFF");
    }
  });
  bind("btn-save-secret", function () {
    var el = $("publish-secret-input");
    setSecret(el ? el.value.trim() : "");
    toast("Secret disimpan di localStorage ✓");
  });
  bind("btn-push-now", pushCurrentNow);

  // prefill secret input + refresh sync button
  (function () {
    var s = $("publish-secret-input"); if (s) s.value = getSecret();
    refreshAutoSyncButton();
    if (autoSync) updateSyncInfo("ON — menunggu perubahan");
    else updateSyncInfo("OFF");
  })();

  // Toolbar actions with selection
  bind("act-undo", function () { runWithSelection("edit.undo"); });
  bind("act-redo", function () { runWithSelection("edit.redo"); });
  bind("act-save", function () { postHostHello(); runWithSelection("file.save"); });
  bind("act-copy", function () { runWithSelection("edit.copy"); toast("Disalin ke clipboard FigCraft ✓"); });
  bind("act-cut", function () { runWithSelection("edit.cut"); });
  bind("act-paste", function () { runWithSelection("edit.paste"); });
  bind("act-duplicate", function () { runWithSelection("edit.duplicate"); });
  bind("act-delete", function () { runWithSelection("edit.delete"); });
  bind("act-zoom-in", function () { runWithSelection("view.zoomIn"); updateZoom(); });
  bind("act-zoom-out", function () { runWithSelection("view.zoomOut"); updateZoom(); });
  bind("act-zoom-fit", function () { runWithSelection("view.zoomFit"); updateZoom(); });
  bind("act-zoom-sel", function () { runWithSelection("view.zoomSelection"); updateZoom(); });
  bind("act-zoom-100", function () { runWithSelection("view.zoom100"); updateZoom(); });

  bind("act-export-png", function () { exportAndDownload("file.export", { format: "png", scale: 1 }, "export.png"); });
  bind("act-export-svg", function () { exportAndDownload("file.export", { format: "svg" }, "export.svg"); });
  bind("act-export-pdf", function () {
    ensureApi(8000).then(function (api) {
      toast("Mengekspor PDF…");
      return api.execute("file.exportFramesPdf", {}).then(function (res) {
        if (res && res.data) {
          var b = atob(res.data), n = b.length, a = new Uint8Array(n);
          for (var i = 0; i < n; i++) a[i] = b.charCodeAt(i);
          triggerDownload((r49Name || "export").replace(/\.figcraft$/i, "") + ".pdf", a.buffer);
          toast("PDF diunduh ✓");
        }
      });
    }).catch(function (e) { toast("PDF gagal: " + (e && e.message ? e.message : e), true); });
  });
  bind("act-export-proto", function () {
    ensureApi(8000).then(function (api) {
      toast("Mengekspor HTML prototipe…");
      return api.execute("file.exportPrototypeHtml", {}).then(function (res) {
        if (res && res.data) {
          var b = atob(res.data), n = b.length, a = new Uint8Array(n);
          for (var i = 0; i < n; i++) a[i] = b.charCodeAt(i);
          triggerDownload((r49Name || "prototype").replace(/\.figcraft$/i, "") + "-prototype.html", a.buffer);
          toast("HTML prototipe diunduh ✓");
        }
      });
    }).catch(function (e) { toast("Ekspor prototipe gagal: " + (e && e.message ? e.message : e), true); });
  });
  bind("act-link-proto", function () { ensureApi(8000).then(function (api) { return api.execute("proto.link", {}).then(showLinkResult); }).catch(function (e) { toast("Link gagal: " + (e && e.message ? e.message : e), true); }); });
  bind("act-present", function () { ensureApi(8000).then(function (api) { return api.execute("proto.present", {}); }).catch(function (e) { toast("Present gagal: " + (e && e.message ? e.message : e), true); }); });
  bind("act-preview", function () { ensureApi(8000).then(function (api) { return api.execute("proto.preview", {}); }).catch(function (e) { toast(e.message, true); }); });
  bind("act-canvas-shot", function () { ensureApi(8000).then(function (api) { toast("Mengambil screenshot kanvas…"); return api.screenshot().then(function (r) { if (r && r.data) { var b = atob(r.data), n = b.length, a = new Uint8Array(n); for (var i = 0; i < n; i++) a[i] = b.charCodeAt(i); triggerDownload("canvas-screenshot.png", a.buffer); toast("Screenshot diunduh ✓"); } else toast("Screenshot: " + JSON.stringify(r).slice(0,100)); }); }).catch(function (e) { toast("Screenshot gagal: " + (e && e.message ? e.message : e), true); }); });
  bind("act-inspect", function () { ensureApi(8000).then(function () { return runWithSelection("inspect.properties"); }).then(function (r) { showCode({ code: JSON.stringify(r, null, 2) }); }).catch(function () {}); });
  bind("act-find", function () { openPalette(); if (paletteInput) { paletteInput.value = "edit.findReplace"; renderPalette(); } });
  bind("act-dev-ready", function () { runWithSelection("node.set", { props: { devStatus: "readyForDev" } }).then(function () { toast("Ditandai Ready for dev ✓"); }); });
  bind("act-vars", function () { ensureApi(8000).then(function (api) { return api.request("ui.set", { variables: true }).then(function () { toast("Panel variabel dibuka ✓"); }); }).catch(function (e) { toast(e.message, true); }); });
  bind("act-board", function () { ensureApi(8000).then(function (api) { return api.execute("file.newBoard", {}); }).catch(function (e) { toast(e.message, true); }); });

  // Paste Hub buttons
  bind("paste-css-btn", function () {
    var css = ($("paste-css-input") || {}).value || ""; if (!css.trim()) return toast("Isi CSS dulu", true);
    pasteCss(css).then(function () { toast("CSS layer ditambahkan ✓"); }).catch(function () {});
  });
  bind("paste-svg-btn", function () {
    var svg = ($("paste-svg-input") || {}).value || ""; if (!svg.trim()) return toast("Isi SVG dulu", true);
    pasteSvgText(svg).then(function () { toast("SVG ditambahkan ✓"); }).catch(function () {});
  });
  bind("paste-text-btn", function () {
    var txt = ($("paste-text-input") || {}).value || ""; if (!txt.trim()) return toast("Isi teks dulu", true);
    pasteAnyText(txt);
  });
  bind("paste-md-btn", function () {
    var md = ($("paste-md-input") || {}).value || ""; if (!md.trim()) return toast("Isi markdown dulu", true);
    exec("node.create", { type: "document", markdown: md }).then(function () { toast("Dokumen markdown dibuat ✓"); }).catch(function () {});
  });
  bind("paste-html-btn", function () {
    var html = ($("paste-html-input") || {}).value || ""; if (!html.trim()) return toast("Isi HTML dulu", true);
    pasteDesignHtml(html).then(function () { toast("HTML design layers ditempel ✓"); }).catch(function () { toast("HTML bukan design layers dari Figma/design app", true); });
  });
  bind("paste-file-input-btn", function () {
    var inp = $("paste-file-input"); if (!inp) return;
    inp.click();
  });

  var pasteFileInput = $("paste-file-input");
  if (pasteFileInput) pasteFileInput.addEventListener("change", function () {
    if (pasteFileInput.files && pasteFileInput.files.length) handleDroppedFiles(pasteFileInput.files);
    pasteFileInput.value = "";
  });

  // Code language inspect
  var codeLangSel = $("code-lang");
  if (codeLangSel) codeLangSel.addEventListener("change", function () { runCodeInspect(codeLangSel.value); });
  bind("btn-run-code", function () { runCodeInspect(codeLangSel ? codeLangSel.value : "css"); });

  // Zoom indicator
  function updateZoom() {
    ensureApi(8000).then(function (api) {
      return api.execute("view.get", {});
    }).then(function (v) {
      var el = $("zoom-label");
      if (el && v && typeof v.zoom === "number") el.textContent = Math.round(v.zoom * 100) + "%";
    }).catch(function () {});
  }

  // File switch
  fileSel.addEventListener("change", function () {
    var path = fileSel.value;
    r49Name = path.split("/").pop();
    r49Bytes = null;
    editorReady = false;
    lastSavedBytes = null; lastSavedName = "";
    var url = new URL(window.location.href);
    url.searchParams.set("file", path);
    history.replaceState(null, "", url.toString());
    fc = null;
    frame.src = "./editor/index.html?host=parent&save=managed&control";
    fetchFile(path).catch(function (e) { setStatus("Gagal memuat: " + e.message); });
  });

  // Prefetch & clipboard image drop support + periodic zoom poll
  fetchFile(currentFile()).catch(function (e) { setStatus("Gagal memuat: " + e.message); });
  attachDropAndPaste();
  setInterval(function () { if (editorReady) updateZoom(); }, 1500);
  // After the editor reports ready, try to ensure control API and zoom fit to r49 content
  function postReadyInit() {
    ensureApi(15000).then(function (api) {
      return api.execute("view.zoomFit", {}).catch(function () {});
    }).then(function () {
      return ensureApi(15000).then(function (api) { return api.execute("view.get", {}); });
    }).then(function (v) {
      var el = $("zoom-label");
      if (el && v && typeof v.zoom === "number") el.textContent = Math.round(v.zoom * 100) + "%";
    }).catch(function () {});
  }
  // Hook ready once editor becomes ready
  var readyPoll = setInterval(function () {
    if (editorReady) { clearInterval(readyPoll); setTimeout(postReadyInit, 900); }
  }, 300);
})();
