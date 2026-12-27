"use strict";
// Uruchamia app.js z minimalną atrapą DOM (stan początkowy elementów z index.html).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

function start({ hash = "", storageBroken = false } = {}) {
  const html = read("index.html");
  const elements = {};
  function element() {
    const listeners = {};
    const el = {
      scrolls: [],
      scrollIntoView(options) { this.scrolls.push(options.block); },
      hidden: false, textContent: "", value: "", dataset: {}, parentElement: { hidden: false },
      addEventListener: (type, fn) => { listeners[type] = fn; },
      click: () => listeners.click.call(el),
      submit: () => listeners.submit.call(el, { preventDefault() {} }),
      replaceChildren() {}, appendChild() {}, setAttribute() {}, focus() {}, select() {},
      querySelectorAll: () => [],
      elements: {},
    };
    return el;
  }
  const byId = (id) => {
    if (!elements[id]) {
      const tag = html.match(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`));
      if (!tag) return null;
      elements[id] = element();
      elements[id].hidden = /\shidden[\s>]/.test(tag[0]);
    }
    return elements[id];
  };
  const form = byId("counter-form");
  for (const name of ["name", "date", "time", "workEnabled", "workStart", "workEnd", "skipHolidays"]) {
    form[name] = element();
  }
  const store = {};
  const context = {
    document: {
      getElementById: byId, querySelectorAll: () => [], createElement: element,
      createTextNode: (t) => t, title: "",
    },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { if (storageBroken) throw new Error("QuotaExceededError"); store[k] = v; },
      removeItem: (k) => { delete store[k]; },
    },
    location: { hash, pathname: "/", search: "", protocol: "file:", origin: "http://x" },
    history: { replaceState: () => { context.location.hash = ""; } },
    navigator: { userAgent: "test" },
    setInterval: () => 1,
    clearInterval: () => {},
    URLSearchParams,
    Intl,
  };
  context.window = context;
  context.addEventListener = () => {};
  context.matchMedia = () => ({ matches: false });
  vm.createContext(context);
  vm.runInContext(read("calc.js"), context);
  vm.runInContext(read("app.js"), context);
  byId.form = form;
  return byId;
}

test("niepoprawny link pokazuje komunikat także bez zapisanych liczników", () => {
  const $ = start({ hash: "#s?n=Urlop" });
  assert.equal($("view").hidden, false);
  assert.equal($("shared-banner").hidden, false);
  assert.match($("shared-text").textContent, /niepoprawny/);
});

test("nieudany zapis jest widoczny i przewinięty na ekran", () => {
  const $ = start({ hash: "#s?n=Urlop&d=2099-01-01", storageBroken: true });
  assert.equal($("save-warning").hidden, true);
  $("add-shared-btn").click();
  assert.equal($("view").hidden, false);
  assert.equal($("save-warning").hidden, false);
  assert.deepEqual($("save-warning").scrolls, ["center"]);
});

test("ostrzeżenie widać po usunięciu ostatniego licznika", () => {
  const $ = start({ hash: "#s?n=Urlop&d=2099-01-01", storageBroken: true });
  $("add-shared-btn").click();
  $("edit-btn").click();
  $("delete-btn").click();
  $("delete-btn").click();
  assert.equal($("editor").hidden, false);
  assert.equal($("save-warning").hidden, false);
  assert.equal($("save-warning").scrolls.length, 2);
  const html = read("index.html");
  assert.ok(html.indexOf('id="save-warning"') < html.indexOf('id="editor"'), "ostrzeżenie poza widokami");
});

test("zapis z formularza też przewija do ostrzeżenia", () => {
  const $ = start({ storageBroken: true });
  Object.assign($.form.name, { value: "Urlop" });
  Object.assign($.form.date, { value: "2099-01-01" });
  $("counter-form").submit();
  assert.deepEqual($("save-warning").scrolls, ["center"]);
});

test("udany zapis nie pokazuje ostrzeżenia", () => {
  const $ = start({ hash: "#s?n=Urlop&d=2099-01-01" });
  $("add-shared-btn").click();
  assert.equal($("save-warning").hidden, true);
  assert.deepEqual($("save-warning").scrolls, []);
});
