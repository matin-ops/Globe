# mein globus.

Persönlicher Reiseplaner auf einem Globus: besuchte Länder, Wunschziele, beste Reisezeit, Budget, Internet, Visum (deutscher Pass), Reisewarnungen und Naturgefahren für 197 Länder.

## Starten

Die App besteht aus einfachen Dateien, die der Browser ohne Übersetzung lädt. Lokal braucht sie einen kleinen Webserver:

```bash
npm start
```

Danach http://localhost:8000 öffnen. Tests laufen mit `npm test`.

## Veröffentlichen

Cloudflare Workers liefert die Seite aus, auch bei privatem Repository. `npm run build` stellt dafür in `dist/` nur die öffentlichen Dateien zusammen, `wrangler.jsonc` enthält die Einstellungen. Das Projekt bei Cloudflare muss `my-globe` heißen und mit diesem Repository verbunden sein (Produktionszweig `main`, Build-Befehl `npm run build`, Deploy-Befehl `npx wrangler deploy`). Danach geht jede Änderung in `main` von selbst online.

Bis zum Umzug liefert GitHub Pages die Seite aus dem Hauptverzeichnis von `main` aus. Persönliche Daten liegen im Browser und gelten je Adresse: vor dem Umzug sichern, an der neuen Adresse einlesen.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `js/app.js` | Startpunkt, Aufteilung für Laptop und Handy |
| `js/globe.js` | Globus zeichnen, drehen, zoomen, Länder erkennen |
| `js/anchor.js` | Platz für Ländernamen im sichtbaren Teil eines Landes |
| `js/finder.js` | Zielfinder: Zeitraum, Aufenthaltsdauer, Bewertung (ohne Oberfläche) |
| `js/live.js` | Wetter, Wechselkurs, Feiertage mit Zwischenspeicher, Uhrzeit, Stecker |
| `js/layers.js` | Kartenansichten: Farben, Marker, Legenden |
| `js/store.js` | Persönliche Daten speichern, sichern, zusammenführen |
| `js/data.js` | Länderdaten laden, Kategorien, Suche |
| `js/flights.js` | Flugdaten laden, merken und auswerten: Ziele, Zwischenstopps, Erreichbarkeit |
| `js/flight-map.js` | Flugbögen und Farben für Flugkarte und Reiseroute |
| `js/trip.js` | Reiseroute: Termine, Aufenthaltstage, Kosten, Flüge zwischen Stationen (ohne Oberfläche) |
| `js/calendar.js` | Reiseroute als Kalenderdatei: Aufenthalte, Reisetage, letzte erlaubte Tage, Reisepass (ohne Oberfläche) |
| `js/nearby.js` | Ausflüge ohne Flug: Entfernung, Tagesausflug oder Wochenende, Links |
| `js/cities.js` | Deutsche Städtenamen |
| `js/ui/` | Ansichten, Zielfinder, Flüge, Reiseroute, Meine Länder, Länderprofil, Suche |
| `data/countries.json` | Alle Länderangaben, eine Zeile pro Land, von Hand änderbar |
| `data/profiles.json` | Ort für Wetter und Uhrzeit (`city`, `at`, `tz`), Währung (`cur`), Stecker (`plug`), Notruf (`sos`: Polizei, Rettung, Feuerwehr oder eine Nummer für alles), Merkmale (`has`: 2 = besonders stark, 1 = gut), Kurztext (`top`) |
| `js/city.js` | Städte: Klima und Bewertung für den Zielfinder |
| `data/cities.json` | Nomadenstädte, eine Zeile pro Stadt: Flughäfen (`iata`), Kosten in € pro Monat (`cost`), Nomaden-Szene 1 bis 3 (`scene`), Viertel (`areas`), Tageshöchstwerte (`hi`), Regen in mm (`rain`), Internet in Mbit/s (`fixed`, `mobile`) |
| `js/costs.js` | Preisniveau, Kostenpunkte der Städte, eigene Zahlen, Airbnb-Link (ohne Oberfläche) |
| `data/costs.json` | Preisniveau je Land (Deutschland = 100) und Kosten je Stadt, erzeugt von `npm run costs` |
| `data/nearby.json` | Ausflugsziele je Stadt: Wikivoyage-Seite, Länge, Breite, Kurztext. Erzeugt von `npm run nearby -- orte.json` |
| `data/warnings.json` | Reisewarnungen, wird täglich von GitHub Actions erneuert |

## Zielfinder

Jedes Kriterium in `CRITERIA` (`js/finder.js`) liefert einen Wert von 0 bis 1, die Punkte sind der gewichtete Durchschnitt mal 100.

- **Kosten:** Preisniveau 40 = 1, 130 = 0 (Deutschland = 100). Ohne Messwert zählt die grobe Budgetstufe. **Wetter und Reisezeit:** Anteil der passenden Monate, bei Ländern mit Regionen zählt die beste Region. **Internet:** 10 Mbit/s = 0, 250 Mbit/s = 1, ohne Angabe 0. **Sicherheit:** Reisewarnungen, Abzug in der Saison von Naturgefahren. **Interessen:** Merkmale aus `data/profiles.json`.
- **Flug:** reine Flugzeit ab der Basis, ein Stopp zählt wie 2,5 Stunden mehr. Zählt erst mit, wenn Flugdaten geladen sind und eine Basis gewählt ist.
- Länder mit voller Reisewarnung und „Kein Interesse“ fehlen in der Liste. Fehlen bei der Aufenthaltsdauer höchstens drei Tage, gilt sie als knapp.

## Reiseroute

Unter „Trip“ liegt eine Route aus Städten oder Ländern mit An- und Abreise. Gerechnet wird in UTC-Tagen.

- **Termine:** Eine geänderte Station verschiebt alle folgenden um dieselben Tage. Beim Entfernen bleibt eine Lücke, „Close gap“ schließt sie.
- **Tage je Land:** An- und Abreisetag zählen beide. Grundlage ist die erlaubte Dauer aus `data/countries.json`, EU, EWR und Schweiz sind unbegrenzt. Mehrere Besuche werden zusammengezählt. Regeln wie „90 in 180 Tagen“ und frühere Besuche stehen nicht in den Daten, darauf weist die App hin.
- **183 Tage im Kalenderjahr:** nur ein Hinweis auf eine häufige Steuerschwelle, keine Steuerberatung.
- **Kosten:** `cost` der Stadt geteilt durch 30,4 mal Nächte. Länder haben keinen Richtwert und fehlen in der Summe.
- **Flugzeit:** nur mit geladenen Flugdaten, direkt oder mit einem Stopp. Länder mit voller Reisewarnung dienen nicht als Zwischenstopp.

## Kalender

Unter „Trip“ speichert „Save calendar file“ eine `.ics`-Datei mit ganztägigen Terminen. Sie entsteht im Browser, nichts wird verschickt.

- **Letzter erlaubter Tag:** Anreisetag plus erlaubte Dauer, der Anreisetag zählt mit. Liegt die Grenze bei rund 90 Tagen, zählen frühere Tage derselben Route aus den letzten 180 Tagen vorsichtshalber mit. Besuche vor der Route kennt die App nicht.
- **Reisepass:** Das Ablaufdatum liegt bei den persönlichen Daten. Gewarnt wird, wenn bei einem Aufenthalt außerhalb der EU weniger als sechs Monate übrig sind.
- **Erneutes Einlesen:** Die Kennungen enthalten Ort und laufende Nummer, kein Datum. So können Kalender einen Termin verschieben, statt ihn zu verdoppeln. Entfernte Stationen muss man im Kalender selbst löschen.

## Beschriftungen auf dem Globus

Namen bleiben auch beim Drehen und Zoomen stehen. Größere Länder haben Vorrang, Städtenamen weichen Ländernamen. Ist ein Land nur teilweise zu sehen, rückt sein Name in den sichtbaren Teil. Texte werden einmal gezeichnet und als Bild gemerkt (`sprite()` in `js/globe.js`).

## Persönliche Daten

Markierungen, Notizen, Reiseroute und die aktuelle Basis liegen nur im Browser des jeweiligen Geräts, nicht in diesem Repository. Über Export und Import lassen sie sich übertragen. Beim Import gilt pro Land die neuere Änderung, die Reiseroute wird als Ganzes durch die jüngere ersetzt.

## Datenstand

- **Reisewarnungen:** Auswärtiges Amt (Open Data), täglich.
- **Visum:** [passport-index-data](https://github.com/imorte/passport-index-data) (MIT), Stand 17.02.2026. Aufenthaltsdauer teils aus der ersten Version der App. Am 24.12.2026 nach den Angaben des Auswärtigen Amts verkürzt: Thailand, Kirgisistan, El Salvador, Antigua und Barbuda, Dominica, Gambia, Vanuatu.
- **Preisniveau der Länder:** [WhereNext](https://getwherenext.com/data/cost-of-living-2026) (CC BY 4.0), 89 Länder. Für die übrigen gilt eine von Hand gepflegte Budgetstufe.
- **Kosten der Städte** (`data/costs.json`, € pro Monat): Zentrumsmiete `rent` von WhereToEmigrate über [Nostos](https://nostos.navoy.io/data), sonst Stadtdurchschnitt von [Mundevo](https://www.mundevo.com/cost-of-living-index) (`wide` 1, bei geschätzten Werten 2). Lebensmittel `food` je Land von Mundevo, sonst aus WhereNext umgerechnet. Monatskarte `transit` und Index `index` (New York = 100) von Mundevo, bei `est` aus unserem Monatsbudget geschätzt (Abweichung im Mittel 12 %). Alle CC BY 4.0.
- **Airbnb-Monatspreise** (`airbnb`: unteres Viertel, Mitte, oberes Viertel, Anzahl): [Inside Airbnb](https://insideairbnb.com) (CC BY 4.0), ganze Wohnungen bis ein Schlafzimmer im Umkreis von 15 km, Preisabfragen über 28 bis 31 Nächte. Nur Städte ab 30 Angeboten.
- **Eigene Zahlen**, etwa von Numbeo, gibt man im Stadtprofil ein. Sie bleiben im Browser und gehören nicht in dieses Repository.
- **Links:** Airbnb und Google Flights bekommen Ort und Zeitraum über die Adresse. Beide Formate sind nicht offiziell beschrieben und können sich ändern.
- **Ausflüge in der Nähe** (`data/nearby.json`): [Wikivoyage](https://en.wikivoyage.org/), Abschnitte „Go next“, Texte gekürzt. Städte mit weniger als sechs Vorschlägen bekommen die Orte im Umkreis von 120 km mit den ausführlichsten Seiten dazu. Koordinaten und Kurztexte aus [wikivoyage-geotagged](https://huggingface.co/datasets/yuiseki/wikivoyage-geotagged), Stand 01.09.2026 (Aufruf in `scripts/nearby-places.py`). Diese Datei steht unter [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Entfernungen sind Luftlinie: bis 70 km Tagesausflug, bis 250 km Wochenende. Der Weg dorthin öffnet sich in Google Maps ([beschriebenes Linkformat](https://developers.google.com/maps/documentation/urls)).
- **Budgetstufe, Reisezeit, Regionen, Naturgefahren:** von Hand gepflegte Richtwerte.
- **Wetter:** [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, nur nicht kommerziell). **Wechselkurse:** [Frankfurter](https://frankfurter.dev/). **Feiertage:** [Nager.Date](https://date.nager.at/), dort fehlen gut 30 Länder, z. B. Thailand, Malaysia und Indien. Die Quellen werden im Browser direkt abgefragt und zwischengespeichert.
- **Stecker, Notruf, Merkmale:** von Hand gepflegte Richtwerte, unsichere Notrufnummern bleiben leer.
- **Internet, Temperaturen:** aus der ersten Version der App übernommen. Fehlende Temperaturen werden nach Breitengrad geschätzt und sind so gekennzeichnet.

- **Städte:** Internet aus [Ookla Open Data](https://github.com/teamookla/ookla-open-data), 3. Quartal 2026, Mittel im Umkreis von rund 8 km, gewichtet nach Anzahl der Tests. Tageshöchstwerte aus NOAA GHCN-Daily ab 2006, nächstgelegene Station, auf die Höhe der Stadt umgerechnet. Bei `est` sind es geschätzte Werte. Regen aus NASA POWER (IMERG). Kosten, Szene, Viertel und Merkmale sind eigene Richtwerte.

## Flugdaten

Quelle ist [airline-route-data](https://github.com/Jonty/airline-route-data), unregelmäßig erneuert. Der Datensatz nennt keine Lizenz und liegt deshalb **nicht** in diesem Repository, auch nicht gekürzt. Die App lädt ihn erst auf Knopfdruck direkt von dort (etwa 1,5 MB), verkleinert ihn und merkt ihn sich im Browser (Cache API). Strecken ohne Airline oder mit unmöglicher Flugzeit fallen weg. Die Tests nutzen erfundene Daten.

Erreichbarkeit für andere Ansichten:

```js
const net = await savedFlights(); // null, solange nichts geladen wurde
const place = net && findPlace(net, store.base); // null ohne Basis
reachCountry(net, place, 'JP', { avoid }); // { min, stops: 0 | 1, path: ['FRA', 'HND'] } oder null
reachability(net, place, { avoid }); // dasselbe für alle Länder auf einmal
```

`avoid(a2)` schließt Länder als Zwischenstopp aus, z. B. bei Reisewarnung. `min` ist reine Flugzeit in Minuten.

## Lizenzen der verwendeten Bausteine

Internetwerte der Städte: Speedtest® by Ookla® Global Fixed and Mobile Network Performance Maps, CC BY-NC-SA 4.0, nur nicht kommerziell. Klima: NOAA (gemeinfrei), NASA POWER (CC BY 4.0).

Karte: Natural Earth über world-atlas (ISC). Länderstammdaten: [world-countries](https://github.com/mledoze/countries) (ODbL). Flaggen: country-flag-icons (MIT). Schriften: Cause und Figtree (SIL OFL 1.1). Code: d3-geo und topojson-client (ISC), Preact (MIT), htm (Apache 2.0).
