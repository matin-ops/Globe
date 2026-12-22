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
| `js/finder.js` | Zielfinder: Zeitraum, Aufenthaltsdauer, Bewertung (ohne Oberfläche) |
| `js/live.js` | Wetter, Wechselkurs, Feiertage mit Zwischenspeicher, Uhrzeit, Stecker |
| `js/layers.js` | Kartenansichten: Farben, Marker, Legenden |
| `js/store.js` | Persönliche Daten speichern, sichern, zusammenführen |
| `js/data.js` | Länderdaten laden, Kategorien, Suche |
| `js/ui/` | Ansichten, Zielfinder, Meine Länder, Länderprofil, Suche |
| `data/countries.json` | Alle Länderangaben, eine Zeile pro Land, von Hand änderbar |
| `data/profiles.json` | Ort für Wetter und Uhrzeit (`city`, `at`, `tz`), Währung (`cur`), Stecker (`plug`), Notruf (`sos`: Polizei, Rettung, Feuerwehr oder eine Nummer für alles), Merkmale (`has`: 2 = besonders stark, 1 = gut), Kurztext (`top`) |
| `data/warnings.json` | Reisewarnungen, wird täglich von GitHub Actions erneuert |

## Zielfinder

Jedes Kriterium in `CRITERIA` (`js/finder.js`) liefert einen Wert von 0 bis 1, die Punkte sind der gewichtete Durchschnitt mal 100.

- **Kosten:** Budgetstufe. **Wetter und Reisezeit:** Anteil der passenden Monate, bei Ländern mit Regionen zählt die beste Region. **Internet:** 10 Mbit/s = 0, 250 Mbit/s = 1, ohne Angabe 0. **Sicherheit:** Reisewarnungen, Abzug in der Saison von Naturgefahren. **Interessen:** Merkmale aus `data/profiles.json`.
- **Erreichbarkeit per Flug** ist vorbereitet: `rank()` nimmt `flights[id] = { value, text, short }` entgegen. Ohne diese Werte zählt das Kriterium nicht mit.
- Länder mit voller Reisewarnung und „Kein Interesse“ fehlen in der Liste. Fehlen bei der Aufenthaltsdauer höchstens drei Tage, gilt sie als knapp.

## Persönliche Daten

Markierungen und Notizen liegen nur im Browser des jeweiligen Geräts, nicht in diesem Repository. Über Export und Import lassen sie sich übertragen. Beim Import gilt pro Land die neuere Änderung.

## Datenstand

- **Reisewarnungen:** Auswärtiges Amt (Open Data), täglich.
- **Visum:** [passport-index-data](https://github.com/imorte/passport-index-data) (MIT), Stand 17.02.2026. Aufenthaltsdauer teils aus der ersten Version der App.
- **Budget, Reisezeit, Regionen, Naturgefahren:** von Hand gepflegte Richtwerte.
- **Wetter:** [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, nur nicht kommerziell). **Wechselkurse:** [Frankfurter](https://frankfurter.dev/). **Feiertage:** [Nager.Date](https://date.nager.at/), dort fehlen gut 30 Länder, z. B. Thailand, Malaysia und Indien. Die Quellen werden im Browser direkt abgefragt und zwischengespeichert.
- **Stecker, Notruf, Merkmale:** von Hand gepflegte Richtwerte, unsichere Notrufnummern bleiben leer.
- **Internet, Temperaturen:** aus der ersten Version der App übernommen. Fehlende Temperaturen werden nach Breitengrad geschätzt und sind so gekennzeichnet.

## Lizenzen der verwendeten Bausteine

Karte: Natural Earth über world-atlas (ISC). Länderstammdaten: [world-countries](https://github.com/mledoze/countries) (ODbL). Flaggen: country-flag-icons (MIT). Schrift: Cause (SIL OFL 1.1). Code: d3-geo und topojson-client (ISC), Preact (MIT), htm (Apache 2.0).
