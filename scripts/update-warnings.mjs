// Holt die Reise- und Sicherheitshinweise des Auswärtigen Amts und schreibt data/warnings.json.
// Läuft täglich über GitHub Actions, weil die Schnittstelle keinen direkten Abruf aus dem Browser erlaubt.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const SOURCE = 'https://www.auswaertiges-amt.de/opendata/travelwarning';
const file = (name) => new URL(`../data/${name}`, import.meta.url);

// Ergebnis je Land: [Stufe, Seiten-ID, Datum]. Stufe 2 = Warnung, 1 = Teilwarnung, 0 = keine.
export function convert(feed, countries) {
  const byIso = Object.fromEntries(Object.entries(countries).map(([id, c]) => [c.a3, id]));
  const byA2 = Object.fromEntries(Object.entries(countries).map(([id, c]) => [c.a2, id]));
  const out = {};
  for (const [page, e] of Object.entries(feed?.response ?? {})) {
    const id = byIso[e?.iso3CountryCode] ?? byA2[e?.countryCode];
    if (!id) continue;
    const level = e.warning || e.situationWarning ? 2 : e.partialWarning || e.situationPartWarning ? 1 : 0;
    out[id] = [level, page, new Date(e.lastModified * 1000).toISOString().slice(0, 10)];
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { countries } = JSON.parse(await readFile(file('countries.json'), 'utf8'));
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Auswärtiges Amt antwortet mit ${res.status}`);
  const list = convert(await res.json(), countries);
  // Die Schnittstelle liefert bei Störungen ein leeres Objekt. Dann lieber den alten Stand behalten.
  if (Object.keys(list).length < 150) throw new Error(`Nur ${Object.keys(list).length} Länder erhalten, Datei bleibt unverändert.`);
  const lines = Object.entries(list).map(([id, v]) => `"${id}":${JSON.stringify(v)}`).join(',\n');
  await writeFile(file('warnings.json'), `{\n"checked":"${new Date().toISOString().slice(0, 10)}",\n"countries":{\n${lines}\n}}\n`);
  const n = (l) => Object.values(list).filter((v) => v[0] === l).length;
  console.log(`${Object.keys(list).length} Länder, ${n(2)} Warnungen, ${n(1)} Teilwarnungen`);
}
