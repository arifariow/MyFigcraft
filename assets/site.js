// Shared theme toggle, editor embed loader, and PAIISOL r49 runner helpers.
(function () {
  var THEME_KEY = "theme";

  function applyTheme(mode) {
    var root = document.documentElement;
    if (mode === "system") {
      mode = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    root.classList.toggle("dark", mode === "dark");
    root.style.colorScheme = mode;
    var mc = document.querySelector('meta[name="theme-color"]');
    if (mc) mc.setAttribute("content", mode === "dark" ? "#1e1e1e" : "#ffffff");
  }

  function initTheme() {
    var stored = localStorage.getItem(THEME_KEY) || "light";
    applyTheme(stored);
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (e) {
      if ((localStorage.getItem(THEME_KEY) || "light") === "system") {
        applyTheme(e.matches ? "dark" : "light");
      }
    });
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var current = document.documentElement.classList.contains("dark") ? "dark" : "light";
        var next = current === "dark" ? "light" : "dark";
        localStorage.setItem(THEME_KEY, next);
        applyTheme(next);
      });
    });
    // Cycle light → dark → system via dedicated data-theme-cycle buttons
    document.querySelectorAll("[data-theme-cycle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var cur = localStorage.getItem(THEME_KEY) || "light";
        var next = cur === "light" ? "dark" : cur === "dark" ? "system" : "light";
        localStorage.setItem(THEME_KEY, next);
        applyTheme(next);
        if (btn.dataset.label) btn.dataset.label = next;
      });
    });
  }

  // Mobile hamburger sheet injected on every page
  function initMobileNav() {
    var header = document.querySelector(".site-header .inner");
    if (!header) return;
    if (!header.querySelector(".menu-btn")) {
      var nav = header.querySelector(".nav-main");
      var links = nav ? Array.from(nav.querySelectorAll("a")).map(function (a) {
        return { href: a.getAttribute("href"), text: a.textContent.trim(), active: a.classList.contains("active") };
      }) : [];
      if (!links.length) {
        links = [
          { href: "./files.html", text: "Files" },
          { href: "./templates.html", text: "Templates" },
          { href: "./guides.html", text: "Guides" },
          { href: "./download.html", text: "Download" },
          { href: "./about.html", text: "About" }
        ];
      }
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "icon-btn menu-btn";
      btn.setAttribute("aria-label", "Menu");
      btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
      header.appendChild(btn);

      var sheet = document.createElement("div");
      sheet.className = "mobile-sheet";
      var linksHtml = links.map(function (l) {
        return '<a href="' + l.href + '"' + (l.active ? ' class="active"' : '') + '>' + l.text + '</a>';
      }).join("");
      sheet.innerHTML = '<div class="backdrop"></div><div class="panel" role="dialog" aria-modal="true" aria-label="Menu">' +
        '<button type="button" class="icon-btn close" aria-label="Tutup">✕</button>' +
        linksHtml +
        '<a href="./run.html" style="margin-top:8px;background:var(--brand);color:#fff;font-weight:600">Open editor</a>' +
      '</div>';
      document.body.appendChild(sheet);
      function closeSheet() { sheet.classList.remove("open"); }
      btn.addEventListener("click", function () { sheet.classList.add("open"); });
      sheet.querySelector(".backdrop").addEventListener("click", closeSheet);
      sheet.querySelector(".close").addEventListener("click", closeSheet);
    }
  }

  // Embedded official FigCraft web build inside a same-origin iframe.
  function initEditorEmbed(card) {
    if (!card) return;
    var frame = card.querySelector("iframe[data-editor-src]");
    if (!frame) return; // managed by page-specific script (e.g. home-editor.js)
    var skel = card.querySelector(".editor-skeleton");
    var title = card.querySelector(".loader-title");
    var bar = card.querySelector(".progress > div");
    var pct = 0;
    var started = false;

    function setProgress(v) {
      pct = Math.max(0, Math.min(100, v));
      if (bar) bar.style.transform = "scaleX(" + (pct / 100) + ")";
      if (title) {
        if (pct >= 100) title.textContent = "Starting the editor\u2026";
        else if (pct > 0) title.textContent = "Loading FigCraft\u2026 " + Math.round(pct) + "%";
        else title.textContent = "Preparing FigCraft\u2026";
      }
    }

    function start() {
      if (started) return;
      started = true;
      setProgress(5);
      frame.src = frame.getAttribute("data-editor-src");
      var tick = 0;
      var timer = setInterval(function () {
        tick++;
        // Animate while waiting for same-origin iframe load.
        if (!frame.dataset.ready) {
          setProgress(Math.min(92, 8 + tick * 7));
        } else {
          var doc = null;
          try { doc = frame.contentDocument; } catch (e) {}
          var loader = doc && doc.getElementById("figcraft_loading");
          var visible = loader && loader.isConnected && loader.style.display !== "none" && loader.offsetParent !== null;
          if (!visible) {
            clearInterval(timer);
            setProgress(100);
            card.classList.add("loaded");
            if (skel) skel.classList.add("is-done");
            frame.dataset.ready = "1";
          }
        }
        if (tick > 120) { clearInterval(timer); card.classList.add("loaded"); }
      }, 200);

      frame.addEventListener("load", function () {
        frame.dataset.ready = "1";
      });
    }

    if (frame.getAttribute("data-eager") === "true") {
      if (document.readyState === "complete") start();
      else window.addEventListener("load", start, { once: true });
    } else {
      var trigger = card.querySelector("[data-editor-start]");
      if (trigger) trigger.addEventListener("click", function () {
        trigger.style.display = "none";
        start();
      });
    }

    window.addEventListener("message", function (ev) {
      if (ev.origin !== window.location.origin) return;
      var d = ev.data;
      if (!d || d.source !== "craft-editor") return;
      if (d.type === "progress" && d.total > 0) setProgress(Math.floor((d.loaded / d.total) * 100));
      if (d.type === "starting") setProgress(100);
      if (d.type === "ready") { card.classList.add("loaded"); if (skel) skel.classList.add("is-done"); }
      if (d.type === "error") {
        if (title) title.textContent = "The editor could not load";
        if (bar) bar.parentElement.style.display = "none";
      }
    });
  }

  function initFullscreen() {
    document.querySelectorAll("[data-fullscreen]").forEach(function (btn) {
      var card = document.querySelector(btn.getAttribute("data-fullscreen"));
      if (!card) return;
      btn.addEventListener("click", function () {
        if (document.fullscreenElement) {
          document.exitFullscreen();
        } else {
          card.classList.add("fullscreen");
          if (card.requestFullscreen) card.requestFullscreen().catch(function () {});
        }
      });
      document.addEventListener("fullscreenchange", function () {
        if (!document.fullscreenElement) card.classList.remove("fullscreen");
        btn.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
      });
    });
  }

  window.MYFIGCRAFT_EDITOR_BASE = "./editor/index.html";
  window.MYFIGCRAFT_PAIISOL_FILE = "projects/PAIISOL-Service-Hub-r49.figcraft";

  window.initTheme = initTheme;
  initTheme();
  initMobileNav();
  document.querySelectorAll(".editor-card").forEach(initEditorEmbed);
  initFullscreen();

  // Register service worker for offline/PWA (only over http/https)
  if ("serviceWorker" in navigator && /^https?:/.test(location.protocol)) {
    window.addEventListener("load", function () {
      // Resolve sw.js against site root so subdirectory pages (guides/*) work too
      var swUrl = (location.pathname.indexOf("/guides/") !== -1 ? "../sw.js" : "./sw.js");
      navigator.serviceWorker.register(swUrl).catch(function () {});
    });
  }
})();
