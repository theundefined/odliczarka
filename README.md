# Odliczarka

Statyczna strona z własnymi licznikami czasu do ważnych chwil („Urlop”, „Wyjazd”, „Koniec
projektu”…). Dla każdego licznika pokazuje, ile zostało dni, godzin (z odliczaniem na żywo)
oraz — opcjonalnie — dni i godzin roboczych w wybrane dni tygodnia i godziny pracy,
z pominięciem polskich świąt ustawowych. Liczników może być dowolnie wiele, a na ekranie
widać jeden naraz (przełącznik u góry).

Siostrzany projekt: [dni-do-emerytury-web](https://github.com/theundefined/dni-do-emerytury-web).

## Udostępnianie

Przycisk „Udostępnij” tworzy link, w którym cały licznik jest zapisany we fragmencie adresu
(`#s?n=Urlop&d=2026-12-24&t=08:00&w=12345&ws=09:00&we=17:00`), więc nie trafia na serwer.
Kto otworzy link, widzi odliczanie bez zapisywania czegokolwiek w swojej przeglądarce —
licznik trafia do jego listy dopiero po kliknięciu „Dodaj do moich liczników”.

Parametry linku: `n` nazwa, `d` data, `t` godzina (pomijana dla 00:00), `w` dni pracy
(cyfry 0–6, 0 = niedziela), `ws`/`we` godziny pracy, `h=0` — nie pomijaj świąt.
Termin jest liczony w strefie czasowej przeglądarki odbiorcy.

## Przechowywanie danych

Liczniki są zapisywane wyłącznie w `localStorage` przeglądarki pod kluczem
`odliczarka:counters` (wybrany licznik: `odliczarka:active`). Nic nie jest wysyłane na serwer,
nie są używane ciasteczka. Wszystko można usunąć przyciskiem „Usuń wszystkie liczniki”.

## Instalacja na telefonie

Strona jest aplikacją PWA — można ją dodać do ekranu głównego i używać offline:

- **Android (Chrome, Edge, Samsung Internet):** przycisk „Zainstaluj” w nagłówku strony
  albo menu przeglądarki → „Zainstaluj aplikację” / „Dodaj do ekranu głównego”.
- **iPhone / iPad (Safari):** „Udostępnij” → „Do ekranu początkowego”.

## Uruchomienie lokalne

```bash
python3 -m http.server 8000
```

## Testy

Logika obliczeń (`calc.js`) jest testowana w Node (bez zależności):

```bash
node --test
```

## Wdrożenie na GitHub Pages

Workflow `.github/workflows/pages.yml` uruchamia testy i publikuje stronę przy każdym
pushu (merge'u) do gałęzi `main`. W ustawieniach repozytorium: **Settings → Pages → Source:
GitHub Actions**.

## Licencja

MIT
