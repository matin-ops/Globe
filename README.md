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
| `js/flights.js` | Flugdaten laden, merken und auswerten: Ziele, Zwischenstopps, Erreichbarkeit |
| `js/flight-map.js` | Flugbögen und Farben für die Flugkarte |
| `js/cities.js` | Deutsche Städtenamen |
| `js/ui/` | Ansichten, Meine Länder, Länderdetails, Suche, Flüge |
| `data/countries.json` | Alle Länderangaben, eine Zeile pro Land, von Hand änderbar |
| `data/warnings.json` | Reisewarnungen, wird täglich von GitHub Actions erneuert |

## Persönliche Daten

Markierungen, Notizen und die aktuelle Basis liegen nur im Browser des jeweiligen Geräts, nicht in diesem Repository. Über Export und Import lassen sie sich übertragen. Beim Import gilt pro Land die neuere Änderung.

## Datenstand

- **Reisewarnungen:** Auswärtiges Amt (Open Data), täglich.
- **Visum:** [passport-index-data](https://github.com/imorte/passport-index-data) (MIT), Stand 17.02.2026. Aufenthaltsdauer teils aus der ersten Version der App.
- **Budget, Reisezeit, Regionen, Naturgefahren:** von Hand gepflegte Richtwerte.
- **Internet, Temperaturen:** aus der ersten Version der App übernommen. Fehlende Temperaturen werden nach Breitengrad geschätzt und sind so gekennzeichnet.

## Flugdaten

Quelle ist [airline-route-data](https://github.com/Jonty/airline-route-data), unregelmäßig erneuert. Der Datensatz nennt keine Lizenz und liegt deshalb **nicht** in diesem Repository, auch nicht gekürzt. Die App lädt ihn erst auf Knopfdruck direkt von dort (etwa 1,5 MB), verkleinert ihn und merkt ihn sich im Browser (Cache API). Strecken ohne Airline oder mit unmöglicher Flugzeit fallen weg. Die Tests nutzen erfundene Daten.

Erreichbarkeit für andere Ansichten, z. B. den Zielfinder:

```js
const net = await savedFlights(); // null, solange nichts geladen wurde
const place = net && findPlace(net, store.base); // null ohne Basis
reachCountry(net, place, 'JP', { avoid }); // { min, stops: 0 | 1, path: ['FRA', 'HND'] } oder null
reachability(net, place, { avoid }); // dasselbe für alle Länder auf einmal
```

`avoid(a2)` schließt Länder als Zwischenstopp aus, z. B. bei Reisewarnung. `min` ist reine Flugzeit in Minuten.

## Lizenzen der verwendeten Bausteine

Karte: Natural Earth über world-atlas (ISC). Länderstammdaten: [world-countries](https://github.com/mledoze/countries) (ODbL). Flaggen: country-flag-icons (MIT). Schrift: Cause (SIL OFL 1.1). Code: d3-geo und topojson-client (ISC), Preact (MIT), htm (Apache 2.0).
