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
  }

  // Embedded official FigCraft web build inside a same-origin iframe.
  function initEditorEmbed(card) {
    if (!card) return;
    var frame = card.querySelector("iframe[data-editor-src]");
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
  document.querySelectorAll(".editor-card").forEach(initEditorEmbed);
  initFullscreen();
})();
