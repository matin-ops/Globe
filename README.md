# mein globus.

Persönlicher Reiseplaner auf einem Globus: besuchte Länder, Wunschziele, beste Reisezeit, Budget, Internet, Visum (deutscher Pass), Reisewarnungen und Naturgefahren für 197 Länder.

## Starten

Die App besteht aus einfachen Dateien ohne Build-Schritt. GitHub Pages liefert sie direkt aus dem Hauptverzeichnis aus. Lokal braucht sie einen kleinen Webserver:

```bash
npm start
```

Danach http://localhost:8000 öffnen. Tests laufen mit `npm test`.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `js/app.js` | Startpunkt, Aufteilung für Laptop und Handy |
| `js/globe.js` | Globus zeichnen, drehen, zoomen, Länder erkennen |
| `js/layers.js` | Kartenansichten: Farben, Marker, Legenden |
| `js/store.js` | Persönliche Daten speichern, sichern, zusammenführen |
| `js/data.js` | Länderdaten laden, Kategorien, Suche |
| `js/ui/` | Ansichten, Meine Länder, Länderdetails, Suche |
| `data/countries.json` | Alle Länderangaben, eine Zeile pro Land, von Hand änderbar |
| `data/warnings.json` | Reisewarnungen, wird täglich von GitHub Actions erneuert |

## Persönliche Daten

Markierungen und Notizen liegen nur im Browser des jeweiligen Geräts, nicht in diesem Repository. Über Export und Import lassen sie sich übertragen. Beim Import gilt pro Land die neuere Änderung.

## Datenstand

- **Reisewarnungen:** Auswärtiges Amt (Open Data), täglich.
- **Visum:** [passport-index-data](https://github.com/imorte/passport-index-data) (MIT), Stand 17.02.2026. Aufenthaltsdauer teils aus der ersten Version der App.
- **Budget, Reisezeit, Regionen, Naturgefahren:** von Hand gepflegte Richtwerte.
- **Internet, Temperaturen:** aus der ersten Version der App übernommen. Fehlende Temperaturen werden nach Breitengrad geschätzt und sind so gekennzeichnet.

## Lizenzen der verwendeten Bausteine

Karte: Natural Earth über world-atlas (ISC). Länderstammdaten: [world-countries](https://github.com/mledoze/countries) (ODbL). Flaggen: country-flag-icons (MIT). Schrift: Cause (SIL OFL 1.1). Code: d3-geo und topojson-client (ISC), Preact (MIT), htm (Apache 2.0).
