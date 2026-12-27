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
      hidden: false, textContent: "", value: "", dataset: {}, parentElement: { hidden: false },
      addEventListener: (type, fn) => { listeners[type] = fn; },
      click: () => listeners.click.call(el),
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
    history: { replaceState() {} },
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
  return byId;
}

test("niepoprawny link pokazuje komunikat także bez zapisanych liczników", () => {
  const $ = start({ hash: "#s?n=Urlop" });
  assert.equal($("view").hidden, false);
  assert.equal($("shared-banner").hidden, false);
  assert.match($("shared-text").textContent, /niepoprawny/);
});

test("nieudany zapis jest widoczny w widoku licznika", () => {
  const $ = start({ hash: "#s?n=Urlop&d=2099-01-01", storageBroken: true });
  assert.equal($("save-warning").hidden, true);
  $("add-shared-btn").click();
  assert.equal($("view").hidden, false);
  assert.equal($("save-warning").hidden, false);
});

test("udany zapis nie pokazuje ostrzeżenia", () => {
  const $ = start({ hash: "#s?n=Urlop&d=2099-01-01" });
  $("add-shared-btn").click();
  assert.equal($("save-warning").hidden, true);
});
