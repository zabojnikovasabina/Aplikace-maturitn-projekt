# Pokyny pro GitHub Copilot: projekt MotoDojezd

Jde o jednoduchou webovou aplikaci (HTML, CSS, JavaScript bez frameworku) pro majitele starších motorek bez palivoměru. Po natankování sleduje GPS ujetou vzdálenost, počítá zbývající dojezd a hlasem varuje řidiče přes intercom. Používá se v telefonu na motorce, často v rukavicích a na slunci.

## Soubory
- `index.html`: struktura stránky
- `style.css`: **vzhled (sem se pracuje)**
- `app.js`: logika (výpočty, GPS, hlas, ukládání)
- `motorky.js`: databáze motorek
- `fotky/`: fotky motorek

## Pravidla
- Pracuj **jen v `style.css`**. Soubory `app.js` a `motorky.js` nepřepisuj ani neoptimalizuj, pokud o to výslovně nepožádám.
- V `index.html` **neměň hodnoty `id`** ani názvy tříd `skryte`, `karta`, `foto`, `zelene`, `cervene`, `sedy`, `popisek`, `varovani`, `chyba`. Používá je `app.js`. Nové třídy přidávat smíš.
- Nepoužívej externí knihovny ani frameworky (Bootstrap, Tailwind, jQuery). Písma jen systémová nebo jednoduchý odkaz na Google Fonts.
- Design je mobile-first: velká tlačítka (min. 56 px výška), velké písmo, vysoký kontrast (čitelnost na slunci), žádné ovládání, které vyžaduje přesné klepání.
- Barvy a rozměry piš jako proměnné v `:root` na začátku `style.css`.
- Všechny komentáře a texty v češtině, jednoduše vysvětlené (jde o maturitní projekt a autorka se učí).
- Po každé změně stručně vysvětli, co jsi upravil a proč.
