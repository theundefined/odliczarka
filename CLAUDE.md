# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projekt

Odliczarka — statyczna strona (vanilla JS, bez bundlera, bez zależności, bez `package.json`)
z dowolną liczbą nazwanych liczników do daty/godziny, publikowana na GitHub Pages.
UI i komentarze w kodzie są po polsku. Siostrzany projekt, z którego wywodzi się szkielet:
`../dni-do-emerytury-web`.

## Komendy

```bash
node --test                                  # wszystkie testy (tests/*.test.js)
node --test --test-name-pattern="workingLeft" # pojedynczy test / grupa po nazwie
python3 -m http.server 8000                   # lokalny podgląd
```

Testy ustawiają `process.env.TZ = "Europe/Warsaw"` na początku pliku — obliczenia zależą
od lokalnej strefy (m.in. test zmiany czasu 25.10.2026), więc nie usuwaj tego.

## Architektura

- `calc.js` — czysta logika, UMD-lite: w przeglądarce globalny `Odliczarka`, w Node
  `module.exports`. Wszystko, co da się przetestować, ma trafić tutaj, nie do `app.js`.
  - Daty kalendarzowe to **numery dni** (dni od 1970-01-01 UTC) — odporne na DST.
    Moment docelowy licznika to natomiast `new Date(y, m-1, d, hh, mm)` w czasie lokalnym
    (`targetDate`); różnice godzinowe liczy się z milisekund, nie z numerów dni.
  - Model licznika: `{ id, name, date: "YYYY-MM-DD", time: "HH:MM", work: null | { days, start, end, skipHolidays } }`.
    `normalizeCounter` uzupełnia domyślne, `validateCounter` zwraca listę komunikatów po polsku.
  - Godziny robocze w dwóch krokach: `workPlan(counter, today)` (pełne dni pomiędzy dziś
    a dniem docelowym, liczone raz na dzień) + `workingLeft(plan, nowSec)` (O(1), wołane
    co sekundę; dziś liczy tylko to, co nie minęło, w dniu docelowym tylko pracę przed godziną docelową).
  - Święta PL (`polishHolidays`) są zweryfikowane względem pythonowego `holidays`
    (`tests/pl_holidays_2000_2070.json`) — przy zmianach w świętach aktualizuj oba.
  - `encodeShare`/`decodeShare` — licznik ⇄ `URLSearchParams` (bez id). `decodeShare`
    waliduje wejście, bo link to niezaufane dane. `sameCounter` porównuje po zakodowanej postaci.
- `app.js` — DOM i stan w IIFE. Widoki: `editor` (formularz) i `view` (jeden licznik naraz,
  przełącznik chipów w `#switcher`). Udostępniony licznik przychodzi w hashu `#s?...`;
  `route()` jest wołane na starcie i na `hashchange`. Podgląd udostępnionego licznika
  niczego nie zapisuje — zapis dopiero po „Dodaj do moich liczników” (potem `clearHash()`).
  Treści od użytkownika (nazwa) wstawiaj wyłącznie przez `textContent`.
- `sw.js` — service worker „najpierw sieć”. Przy zmianie listy plików podbij wersję `CACHE`.

## Wspólny origin na GitHub Pages

Strona może działać pod tym samym originem co inne projekty (`<user>.github.io/<repo>/`),
więc `localStorage` i Cache API są współdzielone:
- wszystkie klucze `localStorage` mają prefiks `odliczarka:`; nigdy `localStorage.clear()`,
- `sw.js` usuwa tylko cache z prefiksem `odliczarka-`.

## Wdrożenie

`.github/workflows/pages.yml`: `node --test`, potem deploy na Pages przy pushu do `main`.
Lista publikowanych plików jest wpisana na sztywno w kroku `cp` — nowy plik strony trzeba
tam dopisać (oraz do `ASSETS` w `sw.js`). Ikony PNG generowane z `icons/icon.svg`
i `icons/icon-maskable.svg` przez `inkscape <svg> -w N -h N -o <png>`.
