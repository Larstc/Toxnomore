# Toxnomore (testversion)

Web-app til gravide og forældre: scan en stregkode og se, hvad **eksterne kilder** siger om produktets ingredienser. Appen laver ingen egne vurderinger og ingen samlet score.

**Kilder**
- Produktdata: Open Food Facts og Open Beauty Facts (ODbL), hentes direkte i browseren
- EU CosIng, bilag II (forbudte) og III (begrænsede) kosmetikstoffer
- EFSA-vurdering af tilsætningsstoffer via Open Food Facts' taxonomy
- Kostråd til gravide og småbørn fra danske og norske myndigheder (se `rules.js`)

**Sådan virker det**
- `index.html`, `app.js`, `rules.js` – selve appen (statisk, ingen server)
- `scripts/build_data.py` – henter CosIng og tilsætningsstof-data til `data/*.json`
- `.github/workflows/deploy.yml` – bygger data og udruller til GitHub Pages ved hvert push og hver mandag

Test lokalt: `python scripts/build_data.py && python -m http.server` og åbn http://localhost:8000.

Information, ikke medicinsk rådgivning.
