/*
 * Logika obliczeń „Odliczarki”.
 *
 * Daty kalendarzowe są reprezentowane jako numery dni (liczba dni od 1970-01-01
 * w UTC), dzięki czemu zmiany czasu letniego/zimowego nie wpływają na liczenie
 * dni. Moment docelowy licznika to czas lokalny przeglądarki.
 *
 * Plik działa zarówno jako zwykły <script> w przeglądarce (globalny obiekt
 * `Odliczarka`), jak i jako moduł CommonJS w Node (testy).
 */
(function (root) {
  "use strict";

  var MS_PER_DAY = 86400000;
  var DEFAULT_TIME = "00:00";
  var DEFAULT_WORK_START = "09:00";
  var DEFAULT_WORK_END = "17:00";
  var DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5]; // 0 = niedziela … 6 = sobota
  var MAX_NAME_LENGTH = 60;

  function dayNumber(y, m, d) {
    return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
  }

  function fromDayNumber(dn) {
    var dt = new Date(dn * MS_PER_DAY);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  /** "YYYY-MM-DD" -> numer dnia albo null, gdy data jest niepoprawna. */
  function parseISODate(str) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || "").trim());
    if (!match) return null;
    var y = +match[1], m = +match[2], d = +match[3];
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
    return dayNumber(y, m, d);
  }

  function formatISODate(dn) {
    var p = fromDayNumber(dn);
    return p.y + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
  }

  /** Dzisiejsza data w lokalnej strefie czasowej użytkownika jako numer dnia. */
  function todayDayNumber(now) {
    now = now || new Date();
    return dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  /** Sekundy od północy (czas lokalny). */
  function secondsOfDay(now) {
    return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  }

  /** Niedziela Wielkanocna (algorytm Meeusa/Jonesa/Butchera). */
  function easterSunday(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100;
    var d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var day = ((h + l - 7 * m + 114) % 31) + 1;
    return dayNumber(y, month, day);
  }

  /** Polskie dni ustawowo wolne od pracy w danym roku (od 1990). */
  function polishHolidays(y) {
    var easter = easterSunday(y);
    var list = [
      dayNumber(y, 1, 1),   // Nowy Rok
      easter,               // Wielkanoc
      easter + 1,           // Poniedziałek Wielkanocny
      dayNumber(y, 5, 1),   // Święto Pracy
      dayNumber(y, 5, 3),   // Święto Konstytucji 3 Maja
      easter + 49,          // Zielone Świątki
      easter + 60,          // Boże Ciało
      dayNumber(y, 8, 15),  // Wniebowzięcie NMP
      dayNumber(y, 11, 1),  // Wszystkich Świętych
      dayNumber(y, 12, 25), // Boże Narodzenie
      dayNumber(y, 12, 26)  // drugi dzień Bożego Narodzenia
    ];
    if (y >= 2011) list.push(dayNumber(y, 1, 6));   // Trzech Króli
    if (y >= 2025) list.push(dayNumber(y, 12, 24)); // Wigilia
    if (y >= 1990) list.push(dayNumber(y, 11, 11)); // Święto Niepodległości
    if (y === 2018) list.push(dayNumber(y, 11, 12)); // jednorazowo: 100-lecie niepodległości
    return list;
  }

  var holidayCache = {};
  function isHoliday(dn) {
    var y = fromDayNumber(dn).y;
    if (!holidayCache[y]) {
      var set = {};
      polishHolidays(y).forEach(function (h) { set[h] = true; });
      holidayCache[y] = set;
    }
    return holidayCache[y][dn] === true;
  }

  function weekdayOf(dn) {
    return new Date(dn * MS_PER_DAY).getUTCDay(); // 0 = niedziela
  }

  /**
   * Dzień pracy: wybrany dzień tygodnia (domyślnie pn–pt), który nie jest
   * świętem — chyba że skipHolidays === false.
   */
  function isWorkingDay(dn, workDays, skipHolidays) {
    if ((workDays || DEFAULT_WORK_DAYS).indexOf(weekdayOf(dn)) === -1) return false;
    return skipHolidays === false || !isHoliday(dn);
  }

  /** Dni robocze w przedziale [start, end] — oba końce włącznie. */
  function countWorkingDays(start, end, workDays, skipHolidays) {
    var count = 0;
    for (var dn = start; dn <= end; dn++) {
      if (isWorkingDay(dn, workDays, skipHolidays)) count++;
    }
    return count;
  }

  /** "HH:MM" -> liczba sekund od północy albo null. "24:00" jest dozwolone. */
  function parseTime(str) {
    var match = /^(\d{2}):(\d{2})$/.exec(String(str || "").trim());
    if (!match) return null;
    var h = +match[1], m = +match[2];
    if (m > 59 || h > 24 || (h === 24 && m !== 0)) return null;
    return h * 3600 + m * 60;
  }

  function formatTime(sec) {
    return String(Math.floor(sec / 3600)).padStart(2, "0") + ":" +
      String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  }

  /* ---------- licznik ---------- */

  /**
   * Licznik: { id?, name, date: "YYYY-MM-DD", time: "HH:MM",
   *            work: null | { days: [0..6], start: "HH:MM", end: "HH:MM", skipHolidays } }
   * Zwraca kopię z uzupełnionymi wartościami domyślnymi.
   */
  function normalizeCounter(c) {
    c = c || {};
    var out = {
      name: String(c.name == null ? "" : c.name).trim(),
      date: String(c.date || "").trim(),
      time: c.time ? String(c.time).trim() : DEFAULT_TIME,
      work: null
    };
    if (c.id !== undefined) out.id = c.id;
    if (c.work) {
      out.work = {
        days: Array.isArray(c.work.days)
          ? c.work.days.slice().sort(function (a, b) { return a - b; })
          : DEFAULT_WORK_DAYS.slice(),
        start: c.work.start || DEFAULT_WORK_START,
        end: c.work.end || DEFAULT_WORK_END,
        skipHolidays: c.work.skipHolidays !== false
      };
    }
    return out;
  }

  /** Sprawdza licznik i zwraca listę błędów (pustą, gdy wszystko OK). */
  function validateCounter(c) {
    var errors = [];
    if (!c || typeof c !== "object") return ["Niepoprawny licznik."];
    var name = typeof c.name === "string" ? c.name.trim() : "";
    if (!name) errors.push("Podaj nazwę licznika.");
    else if (name.length > MAX_NAME_LENGTH) errors.push("Nazwa może mieć najwyżej " + MAX_NAME_LENGTH + " znaków.");
    if (parseISODate(c.date) === null) errors.push("Podaj poprawną datę.");
    var t = parseTime(c.time);
    if (t === null || t >= 24 * 3600) errors.push("Podaj poprawną godzinę (GG:MM).");
    if (c.work) {
      var w = c.work;
      var ws = parseTime(w.start), we = parseTime(w.end);
      if (ws === null || we === null) errors.push("Podaj poprawne godziny pracy (GG:MM).");
      else if (we <= ws) errors.push("Koniec pracy musi być później niż jej początek.");
      var days = w.days;
      var daysOk = Array.isArray(days) && days.length > 0 && days.every(function (d, i) {
        return Number.isInteger(d) && d >= 0 && d <= 6 && days.indexOf(d) === i;
      });
      if (!daysOk) errors.push("Wybierz co najmniej jeden dzień pracy w tygodniu.");
    }
    return errors;
  }

  /** Moment docelowy jako Date w czasie lokalnym (poprawnie przy zmianie czasu). */
  function targetDate(c) {
    var p = fromDayNumber(parseISODate(c.date));
    var sec = parseTime(c.time || DEFAULT_TIME);
    return new Date(p.y, p.m - 1, p.d, Math.floor(sec / 3600), Math.floor((sec % 3600) / 60));
  }

  /** Czas kalendarzowy do licznika w chwili `now` (Date). */
  function compute(c, now) {
    var target = targetDate(c);
    var today = todayDayNumber(now);
    var targetDay = parseISODate(c.date);
    var msLeft = target.getTime() - now.getTime();
    return {
      target: target,
      targetDay: targetDay,
      today: today,
      past: msLeft <= 0,
      msLeft: Math.max(0, msLeft),
      daysLeft: Math.max(0, targetDay - today),
      daysSince: Math.max(0, today - targetDay)
    };
  }

  /**
   * Część obliczeń czasu pracy niezależna od bieżącej godziny — liczona raz
   * dziennie, żeby odświeżanie co sekundę nie iterowało po latach dni.
   * Zwraca null, gdy licznik nie liczy godzin roboczych.
   */
  function workPlan(c, today) {
    if (!c.work) return null;
    var w = c.work;
    var targetDay = parseISODate(c.date);
    var skip = w.skipHolidays !== false;
    return {
      today: today,
      targetDay: targetDay,
      targetSec: parseTime(c.time || DEFAULT_TIME),
      start: parseTime(w.start),
      end: parseTime(w.end),
      days: w.days,
      skipHolidays: skip,
      middleDays: targetDay - today >= 2 ? countWorkingDays(today + 1, targetDay - 1, w.days, skip) : 0,
      todayWorking: isWorkingDay(today, w.days, skip),
      targetWorking: isWorkingDay(targetDay, w.days, skip)
    };
  }

  /**
   * Pozostały czas pracy (w sekundach) i liczba dni, w których jeszcze
   * się pracuje, od chwili nowSec (sekundy od północy w dniu plan.today)
   * do momentu docelowego. Dziś liczy się tylko to, co jeszcze nie minęło,
   * a w dniu docelowym — tylko praca przed godziną docelową.
   */
  function workingLeft(plan, nowSec) {
    var none = { seconds: 0, days: 0 };
    if (!plan || plan.targetDay < plan.today) return none;
    if (plan.targetDay === plan.today) {
      if (!plan.todayWorking) return none;
      var s = Math.max(0, Math.min(plan.end, plan.targetSec) - Math.max(plan.start, nowSec));
      return { seconds: s, days: s > 0 ? 1 : 0 };
    }
    var todaySec = plan.todayWorking ? Math.max(0, plan.end - Math.max(plan.start, nowSec)) : 0;
    var lastSec = plan.targetWorking ? Math.max(0, Math.min(plan.end, plan.targetSec) - plan.start) : 0;
    return {
      seconds: todaySec + plan.middleDays * (plan.end - plan.start) + lastSec,
      days: plan.middleDays + (todaySec > 0 ? 1 : 0) + (lastSec > 0 ? 1 : 0)
    };
  }

  /* ---------- udostępnianie ---------- */

  /** Licznik -> parametry do linku (bez id), np. "n=Urlop&d=2026-12-24&t=08%3A00". */
  function encodeShare(c) {
    c = normalizeCounter(c);
    var p = new URLSearchParams();
    p.set("n", c.name);
    p.set("d", c.date);
    if (c.time !== DEFAULT_TIME) p.set("t", c.time);
    if (c.work) {
      p.set("w", c.work.days.join(""));
      p.set("ws", c.work.start);
      p.set("we", c.work.end);
      if (!c.work.skipHolidays) p.set("h", "0");
    }
    return p.toString();
  }

  /** Parametry z linku -> licznik (bez id) albo null, gdy dane są niepoprawne. */
  function decodeShare(str) {
    var p;
    try { p = new URLSearchParams(String(str || "")); } catch (e) { return null; }
    if (!p.has("n") || !p.has("d")) return null;
    var c = { name: p.get("n"), date: p.get("d"), time: p.get("t") || DEFAULT_TIME, work: null };
    if (p.has("w")) {
      var w = p.get("w");
      if (!/^[0-6]{1,7}$/.test(w)) return null;
      c.work = {
        days: w.split("").map(Number),
        start: p.get("ws") || DEFAULT_WORK_START,
        end: p.get("we") || DEFAULT_WORK_END,
        skipHolidays: p.get("h") !== "0"
      };
    }
    if (validateCounter(c).length) return null;
    return normalizeCounter(c);
  }

  /** Czy dwa liczniki opisują to samo odliczanie (niezależnie od id). */
  function sameCounter(a, b) {
    return encodeShare(a) === encodeShare(b);
  }

  var api = {
    DEFAULT_TIME: DEFAULT_TIME,
    DEFAULT_WORK_START: DEFAULT_WORK_START,
    DEFAULT_WORK_END: DEFAULT_WORK_END,
    DEFAULT_WORK_DAYS: DEFAULT_WORK_DAYS,
    MAX_NAME_LENGTH: MAX_NAME_LENGTH,
    MS_PER_DAY: MS_PER_DAY,
    dayNumber: dayNumber,
    fromDayNumber: fromDayNumber,
    parseISODate: parseISODate,
    formatISODate: formatISODate,
    todayDayNumber: todayDayNumber,
    secondsOfDay: secondsOfDay,
    easterSunday: easterSunday,
    polishHolidays: polishHolidays,
    isWorkingDay: isWorkingDay,
    countWorkingDays: countWorkingDays,
    parseTime: parseTime,
    formatTime: formatTime,
    normalizeCounter: normalizeCounter,
    validateCounter: validateCounter,
    targetDate: targetDate,
    compute: compute,
    workPlan: workPlan,
    workingLeft: workingLeft,
    encodeShare: encodeShare,
    decodeShare: decodeShare,
    sameCounter: sameCounter
  };

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.Odliczarka = api;
  }
})(this);
