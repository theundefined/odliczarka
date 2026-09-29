// Uruchamianie: node --test
// Strefa czasowa ustawiona na sztywno, żeby testy zmiany czasu działały wszędzie.
process.env.TZ = "Europe/Warsaw";

const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../calc.js");

const d = O.parseISODate;
const H = 3600;
const at = (iso, hh = 0, mm = 0, ss = 0) => {
  const p = O.fromDayNumber(d(iso));
  return new Date(p.y, p.m - 1, p.d, hh, mm, ss);
};
const work = (extra = {}) => ({ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", skipHolidays: true, ...extra });
const counter = (extra = {}) => ({ name: "Urlop", date: "2026-10-05", time: "00:00", work: null, ...extra });

test("święta zgodne z biblioteką Python holidays (PL, 2000–2070)", () => {
  // Wzorzec wygenerowany: holidays.country_holidays('PL', years=range(2000, 2071))
  const expected = require("./pl_holidays_2000_2070.json");
  const actual = [];
  for (let y = 2000; y <= 2070; y++) {
    O.polishHolidays(y).forEach((dn) => actual.push(O.formatISODate(dn)));
  }
  assert.deepEqual(actual.sort(), expected);
});

test("liczba dni roboczych zgodna z calculate_working_days z CLI dni-do-emerytury", () => {
  const cases = [
    ["2026-09-28", "2050-01-01", 5857],
    ["2024-12-20", "2025-01-10", 12],
    ["2030-03-01", "2061-02-28", 7802],
    ["2026-01-01", "2026-12-31", 253],
  ];
  for (const [a, b, n] of cases) {
    assert.equal(O.countWorkingDays(d(a), d(b)), n, `${a}..${b}`);
  }
});

test("dni robocze bez pomijania świąt", () => {
  // 2026-11-09..2026-11-13: pn–pt, w tym 11 listopada (środa)
  assert.equal(O.countWorkingDays(d("2026-11-09"), d("2026-11-13"), [1, 2, 3, 4, 5], true), 4);
  assert.equal(O.countWorkingDays(d("2026-11-09"), d("2026-11-13"), [1, 2, 3, 4, 5], false), 5);
});

test("parsowanie dat i godzin odrzuca niepoprawne wartości", () => {
  assert.equal(d("2023-02-29"), null);
  assert.equal(d("2024-13-01"), null);
  assert.equal(d("abc"), null);
  assert.notEqual(d("2024-02-29"), null);
  assert.equal(O.parseTime("25:00"), null);
  assert.equal(O.parseTime("12:60"), null);
  assert.equal(O.parseTime("24:00"), 24 * H);
});

test("walidacja licznika", () => {
  assert.deepEqual(O.validateCounter(counter()), []);
  assert.deepEqual(O.validateCounter(counter({ work: work() })), []);
  assert.equal(O.validateCounter(counter({ name: "  " })).length, 1);
  assert.equal(O.validateCounter(counter({ name: "x".repeat(61) })).length, 1);
  assert.equal(O.validateCounter(counter({ date: "2026-02-30" })).length, 1);
  assert.equal(O.validateCounter(counter({ time: "24:00" })).length, 1);
  assert.equal(O.validateCounter(counter({ work: work({ start: "17:00", end: "09:00" }) })).length, 1);
  assert.equal(O.validateCounter(counter({ work: work({ days: [] }) })).length, 1);
  assert.equal(O.validateCounter(counter({ work: work({ days: [1, 1] }) })).length, 1);
  assert.equal(O.validateCounter(null).length, 1);
});

test("compute — dni i czas do terminu", () => {
  const r = O.compute(counter({ time: "08:30" }), at("2026-09-29", 12));
  assert.equal(r.past, false);
  assert.equal(r.daysLeft, 6);
  assert.equal(r.msLeft, (6 * 24 - 12 + 8.5) * H * 1000);
});

test("compute — zmiana czasu na zimowy (25.10.2026) daje dobę 25-godzinną", () => {
  const r = O.compute(counter({ date: "2026-10-26" }), at("2026-10-25"));
  assert.equal(r.daysLeft, 1);
  assert.equal(r.msLeft, 25 * H * 1000);
});

test("compute — termin minął", () => {
  const r = O.compute(counter({ date: "2026-09-20" }), at("2026-09-29", 10));
  assert.equal(r.past, true);
  assert.equal(r.msLeft, 0);
  assert.equal(r.daysLeft, 0);
  assert.equal(r.daysSince, 9);
  // ten sam dzień, godzina docelowa już minęła
  assert.equal(O.compute(counter({ date: "2026-09-29", time: "09:00" }), at("2026-09-29", 10)).past, true);
});

function left(c, now) {
  return O.workingLeft(O.workPlan(c, O.todayDayNumber(now)), O.secondsOfDay(now));
}

test("workingLeft — bez godzin pracy zwraca null w planie", () => {
  assert.equal(O.workPlan(counter(), d("2026-09-29")), null);
  assert.deepEqual(O.workingLeft(null, 0), { seconds: 0, days: 0 });
});

test("workingLeft — kilka dni, termin o północy", () => {
  // wt 29.09, 12:00 -> pn 5.10 00:00: dziś 5 h + śr, czw, pt po 8 h; poniedziałek się nie liczy
  const c = counter({ work: work() });
  assert.deepEqual(left(c, at("2026-09-29", 12)), { seconds: 5 * H + 3 * 8 * H, days: 4 });
  // przed pracą — cały dzisiejszy dzień
  assert.deepEqual(left(c, at("2026-09-29", 7)), { seconds: 4 * 8 * H, days: 4 });
  // po pracy — dzisiejszy dzień już się nie liczy
  assert.deepEqual(left(c, at("2026-09-29", 18)), { seconds: 3 * 8 * H, days: 3 });
});

test("workingLeft — godzina docelowa w trakcie pracy", () => {
  const c = counter({ date: "2026-10-05", time: "13:30", work: work() });
  assert.deepEqual(left(c, at("2026-10-02", 17)), { seconds: 4.5 * H, days: 1 });
  // cel przed rozpoczęciem pracy — dzień docelowy nic nie wnosi
  const early = counter({ date: "2026-10-05", time: "08:00", work: work() });
  assert.deepEqual(left(early, at("2026-10-02", 17)), { seconds: 0, days: 0 });
});

test("workingLeft — termin dziś", () => {
  const c = counter({ date: "2026-09-29", time: "15:00", work: work() });
  assert.deepEqual(left(c, at("2026-09-29", 7)), { seconds: 6 * H, days: 1 });
  assert.deepEqual(left(c, at("2026-09-29", 14, 59, 30)), { seconds: 30, days: 1 });
  assert.deepEqual(left(c, at("2026-09-29", 16)), { seconds: 0, days: 0 });
  // dziś sobota
  const sat = counter({ date: "2026-10-03", time: "15:00", work: work() });
  assert.deepEqual(left(sat, at("2026-10-03", 7)), { seconds: 0, days: 0 });
});

test("workingLeft — święto w dniu docelowym i opcja liczenia świąt", () => {
  // śr 11.11.2026 (Święto Niepodległości), cel 12:00; teraz wt 10.11 po pracy
  const c = counter({ date: "2026-11-11", time: "12:00", work: work() });
  assert.deepEqual(left(c, at("2026-11-10", 18)), { seconds: 0, days: 0 });
  const noSkip = counter({ date: "2026-11-11", time: "12:00", work: work({ skipHolidays: false }) });
  assert.deepEqual(left(noSkip, at("2026-11-10", 18)), { seconds: 3 * H, days: 1 });
});

test("workingLeft — wybrane dni tygodnia", () => {
  // tylko sobota i niedziela, 10–14; od pn 28.09 do pn 12.10 00:00 -> 2 weekendy
  const c = counter({ date: "2026-10-12", work: work({ days: [0, 6], start: "10:00", end: "14:00" }) });
  assert.deepEqual(left(c, at("2026-09-28", 12)), { seconds: 4 * 4 * H, days: 4 });
});

test("workingLeft — termin minął", () => {
  const c = counter({ date: "2026-09-20", work: work() });
  assert.deepEqual(left(c, at("2026-09-29", 12)), { seconds: 0, days: 0 });
});

test("udostępnianie — kodowanie i dekodowanie (polskie znaki)", () => {
  const c = { id: "abc", name: "Wyjazd — Zakopane & żółć", date: "2026-12-24", time: "08:00",
    work: work({ days: [5, 1, 3], start: "08:30", end: "16:30", skipHolidays: false }) };
  const encoded = O.encodeShare(c);
  assert.ok(!encoded.includes("abc"));
  const back = O.decodeShare(encoded);
  assert.deepEqual(back, { name: c.name, date: c.date, time: "08:00",
    work: { days: [1, 3, 5], start: "08:30", end: "16:30", skipHolidays: false } });
  assert.ok(O.sameCounter(c, back));
});

test("udostępnianie — minimalny link", () => {
  assert.equal(O.encodeShare(counter()), "n=Urlop&d=2026-10-05");
  assert.deepEqual(O.decodeShare("n=Urlop&d=2026-10-05"), counter());
  assert.deepEqual(O.decodeShare("n=Urlop&d=2026-10-05&w=12345").work, work());
});

test("udostępnianie — odrzuca śmieci", () => {
  assert.equal(O.decodeShare(""), null);
  assert.equal(O.decodeShare("n=Urlop"), null);
  assert.equal(O.decodeShare("n=&d=2026-10-05"), null);
  assert.equal(O.decodeShare("n=Urlop&d=2026-99-05"), null);
  assert.equal(O.decodeShare("n=Urlop&d=2026-10-05&t=99:99"), null);
  assert.equal(O.decodeShare("n=Urlop&d=2026-10-05&w=78"), null);
  assert.equal(O.decodeShare("n=Urlop&d=2026-10-05&w=11"), null);
  assert.equal(O.decodeShare("n=Urlop&d=2026-10-05&w=1&ws=18:00&we=09:00"), null);
  assert.equal(O.decodeShare("n=" + "x".repeat(61) + "&d=2026-10-05"), null);
});

test("sameCounter rozróżnia różne terminy", () => {
  assert.ok(O.sameCounter(counter({ id: "a" }), counter({ id: "b" })));
  assert.ok(!O.sameCounter(counter(), counter({ time: "10:00" })));
  assert.ok(!O.sameCounter(counter(), counter({ work: work() })));
});
