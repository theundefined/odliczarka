(function () {
  "use strict";

  var O = window.Odliczarka;
  // Strona może dzielić origin z innymi projektami na GitHub Pages — każdy klucz ma prefiks.
  var COUNTERS_KEY = "odliczarka:counters";
  var ACTIVE_KEY = "odliczarka:active";
  var HINT_KEY = "odliczarka:install-hint-dismissed";
  var SHARE_PREFIX = "#s?";

  var nf = new Intl.NumberFormat("pl-PL");
  var dateFmt = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  var timeFmt = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" });

  var $ = function (id) { return document.getElementById(id); };
  var form = $("counter-form");
  var state = {
    counters: [],
    activeId: null,
    shared: null,        // licznik z linku (tylko do podglądu)
    sharedInvalid: false,
    editingId: null,     // id edytowanego licznika; null = nowy
    view: null,          // "view" | "editor"
    timer: null,
    plan: null,
    planKey: null
  };

  /* ---------- pamięć (localStorage) ---------- */

  function loadCounters() {
    try {
      var list = JSON.parse(localStorage.getItem(COUNTERS_KEY) || "[]");
      if (!Array.isArray(list)) return [];
      return list.map(O.normalizeCounter).filter(function (c) {
        return typeof c.id === "string" && O.validateCounter(c).length === 0;
      });
    } catch (e) {
      return [];
    }
  }

  function loadActiveId() {
    try { return localStorage.getItem(ACTIVE_KEY); } catch (e) { return null; }
  }

  /** Zapisuje stan; nieudany zapis pokazuje ostrzeżenie. Zwraca false, gdy się nie udał. */
  function persist() {
    var ok = true;
    try {
      localStorage.setItem(COUNTERS_KEY, JSON.stringify(state.counters));
      if (state.activeId) localStorage.setItem(ACTIVE_KEY, state.activeId);
      else localStorage.removeItem(ACTIVE_KEY);
    } catch (e) {
      ok = false;
    }
    $("save-warning").hidden = ok;
    return ok;
  }

  /** Na telefonie strona bywa przewinięta w dół, a ostrzeżenie jest na górze. */
  function revealSaveWarning() {
    $("save-warning").scrollIntoView({ block: "center" });
  }

  function clearStorage() {
    try {
      localStorage.removeItem(COUNTERS_KEY);
      localStorage.removeItem(ACTIVE_KEY);
    } catch (e) { /* brak dostępu */ }
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function findCounter(id) {
    for (var i = 0; i < state.counters.length; i++) {
      if (state.counters[i].id === id) return state.counters[i];
    }
    return null;
  }

  function activeCounter() {
    return findCounter(state.activeId) || state.counters[0] || null;
  }

  function ownedCopyOf(c) {
    for (var i = 0; i < state.counters.length; i++) {
      if (O.sameCounter(state.counters[i], c)) return state.counters[i];
    }
    return null;
  }

  /* ---------- formatowanie ---------- */

  function daysWord(n) { return n === 1 ? "dzień" : "dni"; }
  function pad(n) { return String(n).padStart(2, "0"); }

  function formatTarget(c) {
    var t = O.targetDate(c);
    var s = dateFmt.format(t);
    if (c.time !== O.DEFAULT_TIME) s += ", godz. " + timeFmt.format(t);
    return s;
  }

  var DAY_NAMES = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
  /** [1,2,3,4,5] -> "pn–pt", [1,3,5] -> "pn, śr, pt" (tydzień od poniedziałku). */
  function formatWorkDays(days) {
    if (days.length === 7) return "codziennie";
    var order = [1, 2, 3, 4, 5, 6, 0].filter(function (d) { return days.indexOf(d) !== -1; });
    var idx = function (d) { return (d + 6) % 7; };
    var parts = [], i = 0;
    while (i < order.length) {
      var j = i;
      while (j + 1 < order.length && idx(order[j + 1]) === idx(order[j]) + 1) j++;
      if (j - i >= 2) parts.push(DAY_NAMES[order[i]] + "–" + DAY_NAMES[order[j]]);
      else for (var k = i; k <= j; k++) parts.push(DAY_NAMES[order[k]]);
      i = j + 1;
    }
    return parts.join(", ");
  }

  /** Buduje "12 h 05 min 09 s" z elementów DOM (bez innerHTML). */
  function setCounterParts(el, parts) {
    el.replaceChildren();
    parts.forEach(function (p, i) {
      if (i % 2 === 0) {
        el.appendChild(document.createTextNode(p));
      } else {
        var small = document.createElement("small");
        small.textContent = p;
        el.appendChild(small);
      }
    });
  }

  function setCountdown(el, ms) {
    var totalSec = Math.floor(ms / 1000);
    var parts = [nf.format(Math.floor(totalSec / 3600)), " godz. ",
      pad(Math.floor((totalSec % 3600) / 60)), " min ", pad(totalSec % 60), " s"];
    el.replaceChildren();
    parts.forEach(function (p, i) {
      var node = i % 2 === 0 ? document.createElement("b") : document.createTextNode(p);
      if (i % 2 === 0) node.textContent = p;
      el.appendChild(node);
    });
  }

  /* ---------- routing (hash z udostępnionym licznikiem) ---------- */

  function readHash() {
    var h = location.hash;
    state.shared = null;
    state.sharedInvalid = false;
    if (h.indexOf(SHARE_PREFIX) === 0) {
      state.shared = O.decodeShare(h.slice(SHARE_PREFIX.length));
      state.sharedInvalid = state.shared === null;
    }
  }

  function clearHash() {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    state.shared = null;
    state.sharedInvalid = false;
  }

  function route() {
    readHash();
    if (state.shared || state.sharedInvalid || state.counters.length) showView();
    else showEditor(null);
  }

  /* ---------- przełącznik liczników ---------- */

  function renderSwitcher() {
    var nav = $("switcher");
    nav.replaceChildren();
    nav.hidden = state.counters.length === 0;
    var current = state.view === "view" && !state.shared ? activeCounter() : null;
    state.counters.forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "switch-chip";
      b.textContent = c.name;
      if (current && c.id === current.id) b.setAttribute("aria-current", "true");
      b.addEventListener("click", function () {
        state.activeId = c.id;
        persist();
        clearHash();
        showView();
      });
      nav.appendChild(b);
    });
    $("new-btn").hidden = state.view === "editor" && state.editingId === null;
    $("clear-btn").hidden = state.counters.length === 0;
  }

  /* ---------- formularz ---------- */

  function setDays(days) {
    form.querySelectorAll('input[name="workDay"]').forEach(function (el) {
      el.checked = days.indexOf(Number(el.value)) !== -1;
    });
  }

  function fillForm(c) {
    var w = c && c.work;
    form.name.value = c ? c.name : "";
    form.date.value = c ? c.date : "";
    form.time.value = c ? c.time : O.DEFAULT_TIME;
    form.workEnabled.checked = !!w;
    setDays(w ? w.days : O.DEFAULT_WORK_DAYS);
    form.workStart.value = w ? w.start : O.DEFAULT_WORK_START;
    form.workEnd.value = w ? w.end : O.DEFAULT_WORK_END;
    form.skipHolidays.checked = w ? w.skipHolidays : true;
    $("work-fields").hidden = !w;
    $("form-errors").replaceChildren();
    disarm($("delete-btn"), "Usuń licznik");
  }

  function readForm() {
    var c = {
      name: form.name.value,
      date: form.date.value,
      time: form.time.value || O.DEFAULT_TIME,
      work: null
    };
    if (form.workEnabled.checked) {
      c.work = {
        days: Array.prototype.map.call(
          form.querySelectorAll('input[name="workDay"]:checked'),
          function (el) { return Number(el.value); }
        ),
        start: form.workStart.value,
        end: form.workEnd.value,
        skipHolidays: form.skipHolidays.checked
      };
    }
    return O.normalizeCounter(c);
  }

  function showErrors(list) {
    var ul = $("form-errors");
    ul.replaceChildren();
    list.forEach(function (msg) {
      var li = document.createElement("li");
      li.textContent = msg;
      ul.appendChild(li);
    });
  }

  form.workEnabled.addEventListener("change", function () {
    $("work-fields").hidden = !form.workEnabled.checked;
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var c = readForm();
    var errors = O.validateCounter(c);
    showErrors(errors);
    if (errors.length) return;
    var existing = state.editingId && findCounter(state.editingId);
    if (existing) {
      c.id = existing.id;
      state.counters[state.counters.indexOf(existing)] = c;
    } else {
      c.id = newId();
      state.counters.push(c);
    }
    state.activeId = c.id;
    var saved = persist();
    clearHash();
    showView();
    if (!saved) revealSaveWarning();
  });

  /** Przycisk wymagający dwóch kliknięć (zamiast okna confirm()). */
  function armed(btn, confirmText, action) {
    if (btn.dataset.armed === "1") { action(); return; }
    btn.dataset.armed = "1";
    btn.dataset.label = btn.textContent;
    btn.textContent = confirmText;
  }
  function disarm(btn, label) {
    delete btn.dataset.armed;
    btn.textContent = label;
  }

  $("delete-btn").addEventListener("click", function () {
    armed(this, "Na pewno usunąć?", function () {
      state.counters = state.counters.filter(function (c) { return c.id !== state.editingId; });
      if (state.activeId === state.editingId) state.activeId = state.counters.length ? state.counters[0].id : null;
      var saved = persist();
      route();
      if (!saved) revealSaveWarning();
    });
  });

  $("cancel-btn").addEventListener("click", function () { route(); });
  $("new-btn").addEventListener("click", function () { showEditor(null); });
  $("edit-btn").addEventListener("click", function () {
    var c = activeCounter();
    if (c) showEditor(c);
  });

  $("clear-btn").addEventListener("click", function () {
    var btn = this;
    armed(btn, "Na pewno usunąć wszystkie liczniki?", function () {
      disarm(btn, "Usuń wszystkie liczniki");
      state.counters = [];
      state.activeId = null;
      clearStorage();
      route();
    });
  });

  /* ---------- widoki ---------- */

  function showEditor(c) {
    stopTimer();
    state.view = "editor";
    state.editingId = c ? c.id : null;
    fillForm(c);
    $("editor-title").textContent = c ? "Edytuj licznik" : "Nowy licznik";
    $("cancel-btn").hidden = !(state.counters.length || state.shared);
    $("delete-btn").hidden = !c;
    $("view").hidden = true;
    $("editor").hidden = false;
    renderSwitcher();
    document.title = "Odliczarka";
    form.name.focus();
  }

  function showView() {
    state.view = "view";
    state.editingId = null;
    $("editor").hidden = true;
    $("view").hidden = false;
    $("share-box").hidden = true;
    renderSharedBanner();
    renderSwitcher();
    render();
    startTimer();
  }

  function currentCounter() {
    return state.shared || activeCounter();
  }

  function renderSharedBanner() {
    var banner = $("shared-banner");
    var shared = state.shared;
    banner.hidden = !shared && !state.sharedInvalid;
    if (banner.hidden) return;
    var owned = shared && ownedCopyOf(shared);
    $("add-shared-btn").hidden = !shared || !!owned;
    $("open-owned-btn").hidden = !owned;
    $("close-shared-btn").hidden = !state.counters.length || !!owned;
    if (state.sharedInvalid) {
      $("shared-text").textContent = "Ten link do licznika jest niepoprawny albo niepełny.";
    } else if (owned) {
      $("shared-text").textContent = "Masz już ten licznik na swojej liście.";
    } else {
      $("shared-text").textContent = "Ktoś udostępnił Ci ten licznik. Możesz go tylko oglądać albo dodać do swoich liczników.";
    }
  }

  $("add-shared-btn").addEventListener("click", function () {
    var c = O.normalizeCounter(state.shared);
    c.id = newId();
    state.counters.push(c);
    state.activeId = c.id;
    var saved = persist();
    clearHash();
    showView();
    if (!saved) revealSaveWarning();
  });
  $("open-owned-btn").addEventListener("click", function () {
    var owned = state.shared && ownedCopyOf(state.shared);
    if (owned) state.activeId = owned.id;
    persist();
    clearHash();
    showView();
  });
  $("close-shared-btn").addEventListener("click", function () {
    clearHash();
    route();
  });

  function render() {
    var c = currentCounter();
    var hasCounter = !!c;
    $("counter-name").parentElement.hidden = !hasCounter;
    $("tiles").hidden = !hasCounter;
    $("edit-btn").parentElement.hidden = !hasCounter;
    if (!hasCounter) { document.title = "Odliczarka"; return; }
    document.title = c.name + " · Odliczarka";
    $("counter-name").textContent = c.name;
    $("edit-btn").hidden = !!state.shared;
    var w = c.work;
    document.querySelectorAll("[data-work]").forEach(function (el) { el.hidden = !w; });
    if (w) {
      $("working-hours-sub").textContent = formatWorkDays(w.days) + " " + w.start + "–" + w.end +
        (w.skipHolidays ? ", bez świąt" : "");
      $("working-days-sub").textContent = w.skipHolidays ? "bez dni wolnych i świąt" : "bez dni wolnych";
    }
    tick();
  }

  /* Odświeżanie co sekundę. */
  function tick() {
    var c = currentCounter();
    if (!c || state.view !== "view") return;
    var now = new Date();
    var r = O.compute(c, now);

    $("tiles").hidden = r.past;
    $("countdown").hidden = r.past;
    if (r.past) {
      $("hero-number").textContent = r.daysSince === 0 ? "Dziś" : nf.format(r.daysSince);
      $("hero-unit").textContent = r.daysSince === 0 ? "" : daysWord(r.daysSince) + " temu";
      $("hero-sub").textContent = "Już nastąpiło: " + formatTarget(c);
      return;
    }
    $("hero-number").textContent = r.daysLeft === 0 ? "Dziś" : nf.format(r.daysLeft);
    $("hero-unit").textContent = r.daysLeft === 0 ? "" : daysWord(r.daysLeft);
    $("hero-sub").textContent = formatTarget(c);
    setCountdown($("countdown"), r.msLeft);
    $("calendar-hours").textContent = nf.format(Math.floor(r.msLeft / 3600000));

    if (c.work) {
      var key = O.encodeShare(c) + "|" + r.today;
      if (state.planKey !== key) {
        state.plan = O.workPlan(c, r.today);
        state.planKey = key;
      }
      var left = O.workingLeft(state.plan, O.secondsOfDay(now));
      $("working-days").textContent = nf.format(left.days);
      var s = left.seconds;
      setCounterParts($("working-hours"), [
        nf.format(Math.floor(s / 3600)), " h ", pad(Math.floor((s % 3600) / 60)), " min ", pad(s % 60), " s"
      ]);
    }
  }

  function startTimer() {
    stopTimer();
    state.timer = setInterval(tick, 1000);
  }
  function stopTimer() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
  }

  /* ---------- udostępnianie ---------- */

  function shareUrl(c) {
    return location.origin + location.pathname + location.search + SHARE_PREFIX + O.encodeShare(c);
  }

  $("share-btn").addEventListener("click", function () {
    var c = currentCounter();
    if (!c) return;
    var url = shareUrl(c);
    var input = $("share-url");
    var status = $("share-status");
    input.value = url;
    status.textContent = "";
    $("share-box").hidden = false;

    function fallback() {
      input.focus();
      input.select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          status.textContent = "Skopiowano link do schowka.";
        }, function () {
          status.textContent = "Skopiuj link powyżej.";
        });
      } else {
        status.textContent = "Skopiuj link powyżej.";
      }
    }

    if (navigator.share) {
      navigator.share({ title: c.name, text: "Odliczanie: " + c.name, url: url }).catch(function (err) {
        if (!err || err.name !== "AbortError") fallback();
      });
    } else {
      fallback();
    }
  });

  $("share-url").addEventListener("focus", function () { this.select(); });

  /* ---------- zmiany z zewnątrz ---------- */

  window.addEventListener("hashchange", route);

  // Zmiany zrobione w innej karcie tej samej przeglądarki.
  window.addEventListener("storage", function (ev) {
    if (ev.key !== COUNTERS_KEY && ev.key !== null) return;
    state.counters = loadCounters();
    if (state.view === "editor") { renderSwitcher(); return; }
    route();
  });

  /* ---------- instalacja jako aplikacja (PWA) ---------- */

  var installPrompt = null;

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  }

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(function () { /* offline niedostępny */ });
  }

  // Chrome/Edge/Samsung Internet: własny przycisk „Zainstaluj”.
  window.addEventListener("beforeinstallprompt", function (ev) {
    ev.preventDefault();
    installPrompt = ev;
    $("install-btn").hidden = false;
    $("install-hint").hidden = true;
  });
  $("install-btn").addEventListener("click", function () {
    if (!installPrompt) return;
    installPrompt.prompt();
    installPrompt.userChoice.finally(function () {
      installPrompt = null;
      $("install-btn").hidden = true;
    });
  });
  window.addEventListener("appinstalled", function () {
    $("install-btn").hidden = true;
    $("install-hint").hidden = true;
  });

  // iPhone/iPad (Safari nie ma przycisku instalacji) — pokaż instrukcję.
  function showInstallHint() {
    var dismissed = false;
    try { dismissed = localStorage.getItem(HINT_KEY) === "1"; } catch (e) { /* brak dostępu */ }
    var ua = navigator.userAgent;
    var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (dismissed || isStandalone() || !isIOS) return;
    $("install-hint-text").textContent =
      "W Safari stuknij „Udostępnij” (kwadrat ze strzałką), a potem „Do ekranu początkowego”.";
    $("install-hint").hidden = false;
  }
  $("install-hint-close").addEventListener("click", function () {
    try { localStorage.setItem(HINT_KEY, "1"); } catch (e) { /* brak dostępu */ }
    $("install-hint").hidden = true;
  });
  showInstallHint();

  /* ---------- start ---------- */

  state.counters = loadCounters();
  state.activeId = loadActiveId();
  route();
})();
