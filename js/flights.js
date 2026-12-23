// Flugdaten: laden, verkleinern, im Browser merken und auswerten. Ohne Oberfläche, ohne Karte.
import { cityName, germanName } from './cities.js';
import { isoDay } from './live.js';

const SOURCE = 'https://raw.githubusercontent.com/Jonty/airline-route-data/main/airline_routes.json';
const HISTORY = 'https://api.github.com/repos/Jonty/airline-route-data/commits?path=airline_routes.json&per_page=1';
export const SOURCE_PAGE = 'https://github.com/Jonty/airline-route-data';
export const DOWNLOAD_MB = '1.5'; // gemessen am 22.12.2026: 1,44 MB gepackt übertragen
export const KNOWN_DATE = '2026-09-25'; // älter kann die Quelle nicht sein, falls ihr Datum nicht abrufbar ist
const RAW_BYTES = 22950294; // entpackt, nur für die Fortschrittsanzeige
const FORMAT = 1; // erhöhen, wenn sich der Aufbau von compact() ändert
const CACHE = 'globus-fluege', CACHE_KEY = 'flugdaten';

/* ---------- Verkleinern und Aufbauen ---------- */

const RAD = Math.PI / 180;
export function distanceKm([lon1, lat1], [lon2, lat2]) {
  const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Einzelne Zeiten der Quelle sind offensichtlich falsch, z. B. 1:30 Stunden für 7.800 km
function plausible(min, km) {
  return Number.isFinite(min) && min >= (km / 1000) * 60 && min <= 3 * ((km / 850) * 60 + 30);
}

// Behält nur, was die App braucht. Strecken ohne Airline oder mit unmöglicher Flugzeit fallen weg.
export function compact(raw, date = null) {
  const airlines = {}, airports = {};
  const valid = (code) => /^[A-Z0-9]{3}$/.test(code);
  for (const [code, a] of Object.entries(raw ?? {})) {
    const lat = parseFloat(a?.latitude), lon = parseFloat(a?.longitude);
    if (valid(code) && Number.isFinite(lat) && Number.isFinite(lon) && /^[A-Z]{2}$/.test(a.country_code)) {
      airports[code] = [String(a.city_name || a.name || code), a.country_code, +lat.toFixed(3), +lon.toFixed(3), String(a.name ?? ''), []];
    }
  }
  for (const code in airports) {
    const from = airports[code], routes = new Map();
    for (const r of raw[code].routes ?? []) {
      const to = r.iata !== code && Object.hasOwn(airports, r.iata) && airports[r.iata];
      if (!to || !r.carriers?.length || !plausible(r.min, distanceKm([from[3], from[2]], [to[3], to[2]]))) continue;
      const known = routes.get(r.iata) ?? [r.iata, r.min, []];
      known[1] = Math.min(known[1], r.min);
      for (const c of r.carriers) if (c.iata && !known[2].includes(c.iata)) { known[2].push(c.iata); airlines[c.iata] = String(c.name ?? c.iata); }
      routes.set(r.iata, known);
    }
    from[5] = [...routes.values()];
  }
  if (!Object.values(airports).some((a) => a[5].length)) throw new Error('The flight data has an unexpected format. The source has probably changed.');
  return { format: FORMAT, date, loaded: new Date().toISOString().slice(0, 10), airlines, airports };
}

const SAME_CITY_KM = 120; // trennt z. B. die vier Orte namens Columbus in den USA

// Macht aus den gespeicherten Daten ein Netz aus Flughäfen und Städten
export function buildNet({ date, loaded, airlines, airports: list }) {
  const airports = {}, groups = new Map(), cities = [];
  const used = new Set();
  for (const code in list) if (list[code][5].length) { used.add(code); for (const [to] of list[code][5]) used.add(to); }
  for (const code of used) {
    const [name, country, lat, lon, title, routes] = list[code];
    // Der Flughafen Basel liegt in Frankreich, wer dort landet, will aber in der Regel in die Schweiz
    const a2 = code === 'BSL' ? 'CH' : country;
    const clean = cityName(name, country);
    airports[code] = { code, a2, title, ll: [lon, lat], name: clean, also: [name, germanName(clean, a2)], routes: routes.map(([to, min, by]) => ({ to, min, by })) };
  }
  for (const a of Object.values(airports).sort((x, y) => y.routes.length - x.routes.length)) {
    const key = `${a.a2}:${a.name}`, near = groups.get(key) ?? [];
    let city = near.find((c) => distanceKm(c.ll, a.ll) <= SAME_CITY_KM);
    if (!city) {
      city = { id: `@${a.code}`, name: a.name, a2: a.a2, ll: a.ll, airports: [], routes: 0 };
      cities.push(city); groups.set(key, [...near, city]);
    }
    city.airports.push(a.code); city.routes += a.routes.length; a.city = city;
  }
  return { date, loaded, airlines, airports, cities };
}

/* ---------- Orte ---------- */

// Ein Ort ist entweder eine ganze Stadt („@BKK“: alle Flughäfen der Stadt von BKK) oder ein Flughafen („DMK“).
export function findPlace(net, id) {
  const whole = id?.[0] === '@', code = whole ? id.slice(1) : id;
  const airport = code && Object.hasOwn(net.airports, code) && net.airports[code];
  if (!airport) return null;
  const { city } = airport;
  return whole ? { id, name: city.name, a2: city.a2, ll: city.ll, airports: city.airports, city }
    : { id, name: city.airports.length > 1 ? `${city.name} ${code}` : city.name, title: airport.title, a2: airport.a2, ll: airport.ll, airports: [code], city };
}

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');

// Städte zuerst, bei mehreren Flughäfen danach auch einzeln wählbar. countryNames(a2) liefert alle Namen des Landes.
export function searchPlaces(net, query, countryNames, limit = 8) {
  const q = plain(query.trim());
  if (!q) return [];
  const hits = [];
  for (const city of net.cities) {
    const names = city.airports.flatMap((c) => [net.airports[c].name, ...net.airports[c].also, net.airports[c].title]).map(plain);
    const code = city.airports.find((c) => c.toLowerCase() === q);
    const rank = code ? 0 : plain(city.name).startsWith(q) || names.some((n) => n.startsWith(q)) ? 1
      : names.some((n) => n.split(/[\s(/-]+/).some((w) => w.startsWith(q))) ? 2 : countryNames(city.a2).some((n) => plain(n).startsWith(q)) ? 3 : 9;
    if (rank < 9) hits.push({ city, rank, code });
  }
  hits.sort((a, b) => a.rank - b.rank || b.city.routes - a.city.routes);
  return hits.slice(0, limit).flatMap(({ city, code }) => {
    const single = city.airports.length > 1 ? [...city.airports] : [];
    const whole = findPlace(net, city.id);
    // Wer „DMK“ tippt, meint diesen Flughafen
    if (code && single.length) return [findPlace(net, code), whole, ...single.filter((c) => c !== code).map((c) => findPlace(net, c))];
    return [whole, ...single.map((c) => findPlace(net, c))];
  }).slice(0, limit);
}

/* ---------- Auswerten ---------- */

export const TRIPS = [
  { id: 'day', label: 'Day trip', hint: 'Flights up to 1h 30m', max: 90 },
  { id: 'weekend', label: 'Weekend', hint: 'Flights up to 3h', max: 180 },
  { id: 'long', label: 'Longer trip', hint: 'Flights over 3h', max: Infinity },
];
export const tripFor = (min) => TRIPS.find((t) => min <= t.max).id;
export function duration(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return [h && `${h}h`, (m || !h) && `${m}m`].filter(Boolean).join('\u00a0');
}

// Alle direkt erreichbaren Städte mit der jeweils schnellsten Verbindung, nach Flugzeit sortiert
export function directCities(net, place) {
  const best = new Map();
  for (const from of place.airports) {
    for (const { to, min, by } of net.airports[from].routes) {
      const { city } = net.airports[to];
      if (city !== place.city && !(best.get(city)?.min <= min)) best.set(city, { city, from, to, min, by });
    }
  }
  return [...best.values()].sort((a, b) => a.min - b.min);
}

// Fasst Städte je Land zusammen. Die Gruppe richtet sich nach dem schnellsten Ziel im Land.
export function directCountries(net, place) {
  const out = new Map();
  for (const hit of directCities(net, place)) {
    if (!out.has(hit.city.a2)) out.set(hit.city.a2, { a2: hit.city.a2, min: hit.min, trip: tripFor(hit.min), cities: [] });
    out.get(hit.city.a2).cities.push(hit);
  }
  return [...out.values()];
}

// Mögliche Zwischenstopps, je Stadt die beste Kombination. Ein Flughafenwechsel nur, wenn es nicht anders geht.
export function stopovers(net, start, end) {
  if (start.city === end.city) return [];
  const into = new Map(); // Stadt -> Ankünfte aus dem Start
  for (const from of start.airports) {
    for (const r of net.airports[from].routes) {
      const { city } = net.airports[r.to];
      if (city !== start.city && city !== end.city) into.set(city, [...(into.get(city) ?? []), { from, ...r }]);
    }
  }
  const straight = distanceKm(start.ll, end.ll), out = [];
  for (const [city, arrivals] of into) {
    let best = null;
    for (const code of city.airports) {
      for (const leg of net.airports[code].routes) {
        if (!end.airports.includes(leg.to)) continue;
        for (const first of arrivals) {
          const change = first.to !== code, min = first.min + leg.min;
          if (!best || Number(change) - Number(best.change) < 0 || (change === best.change && min < best.min)) {
            best = { city, min, change, legs: [first, { from: code, ...leg }] };
          }
        }
      }
    }
    if (!best) continue;
    best.detour = Math.max(0, Math.round(distanceKm(start.ll, city.ll) + distanceKm(city.ll, end.ll) - straight));
    best.airline = best.legs[0].by.find((c) => best.legs[1].by.includes(c)) ?? null;
    out.push(best);
  }
  return out.sort((a, b) => a.min - b.min);
}

// Kürzeste reine Flugzeit von einem Startort in jedes Land, direkt oder mit einem Stopp.
// Ergebnis: { TH: { min, stops: 0 | 1, path: ['FRA', 'BKK'] }, … }. Nicht erreichbare Länder fehlen.
// Ein Direktflug geht immer vor. Länder, für die avoid(a2) wahr ist, dienen nicht als Zwischenstopp.
// key bestimmt, wonach zusammengefasst wird: Land (Standard) oder z. B. einzelner Flughafen.
export function reachability(net, place, { avoid = () => false, key = (a) => a.a2 } = {}) {
  const out = Object.fromEntries(place.airports.map((code) => [key(net.airports[code]), { min: 0, stops: 0, path: [] }]));
  const offer = (a2, min, stops, path) => {
    const old = out[a2];
    if (!old || stops < old.stops || (stops === old.stops && min < old.min)) out[a2] = { min, stops, path };
  };
  for (const from of place.airports) for (const { to, min } of net.airports[from].routes) offer(key(net.airports[to]), min, 0, [from, to]);
  for (const from of place.airports) {
    for (const first of net.airports[from].routes) {
      const via = net.airports[first.to];
      if (avoid(via.a2)) continue;
      for (const { to, min } of via.routes) offer(key(net.airports[to]), first.min + min, 1, [from, first.to, to]);
    }
  }
  return out;
}
// Dasselbe für ein einzelnes Land, null wenn es mit höchstens einem Stopp nicht erreichbar ist
export const reachCountry = (net, place, a2, options) => reachability(net, place, options)[a2] ?? null;

// Bewertung für den Zielfinder je Land: bis 2 Stunden volle Punkte, ab 20 Stunden keine.
// Ein Stopp zählt wie 2,5 Stunden mehr. Länder ohne Linienflughafen werden nicht bewertet.
function rateFlight(hit) {
  if (!hit) return { value: 0, text: 'several stops needed', short: 'Several stops' };
  if (!hit.min) return { value: 1, text: 'no flight needed', short: 'Already there' };
  const time = duration(hit.min);
  return {
    value: Math.max(0, Math.min(1, 1 - (hit.min + hit.stops * 150 - 120) / 1080)),
    text: `${hit.stops ? 'flight with one stop' : 'direct flight'} (${time})`, short: `${time}, ${hit.stops ? '1 stop' : 'direct'}`,
  };
}
export function flightRatings(net, place, countries, avoid) {
  const reach = reachability(net, place, { avoid }), served = new Set(Object.values(net.airports).map((a) => a.a2)), out = {};
  for (const [id, { a2 }] of Object.entries(countries)) if (served.has(a2)) out[id] = rateFlight(reach[a2]);
  return out;
}
// Dasselbe für Städte, gemessen am günstigsten Flughafen in der Nähe
export function cityFlightRatings(net, place, cities, avoid) {
  const reach = reachability(net, place, { avoid, key: (a) => a.code }), out = {};
  for (const [id, { iata }] of Object.entries(cities)) {
    const served = iata.filter((code) => Object.hasOwn(net.airports, code));
    if (served.length) out[id] = rateFlight(served.map((code) => reach[code]).filter(Boolean).sort((a, b) => a.stops - b.stops || a.min - b.min)[0]);
  }
  return out;
}

// Google Flights versteht Suchanfragen als Text. Preise und Termine zeigt erst die Suche dort.
// Termine als „2027-01-31“. Vergangene Tage bleiben weg, denn dafür findet Google nichts. Das Format ist nicht offiziell beschrieben.
export function flightSearchUrl(from, to, { on, back } = {}, today = isoDay(new Date())) {
  const go = on >= today ? on : null, home = go && back >= go ? back : null;
  const q = `${go && !home ? 'One way flights' : 'Flights'} from ${from} to ${to}${go ? ` on ${go}` : ''}${home ? ` through ${home}` : ''}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q, hl: 'en', curr: 'EUR' })}`;
}

/* ---------- Laden und Merken ---------- */

let current = null; // zuletzt geöffnetes Netz, damit mehrere Ansichten es teilen

// Liefert die gemerkten Flugdaten oder null. Lädt nie von selbst aus dem Netz.
export async function savedFlights() {
  if (current) return current;
  try {
    const hit = await (await caches.open(CACHE)).match(CACHE_KEY);
    const data = hit && await hit.json();
    if (data?.format === FORMAT) current = buildNet(data);
  } catch { /* Speicher gesperrt oder beschädigt: wie nicht geladen */ }
  return current;
}

async function sourceDate() {
  try {
    const res = await fetch(HISTORY, { signal: AbortSignal.timeout(8000) });
    const day = (await res.json())[0].commit.committer.date.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  } catch { return null; }
}

// Liest die Antwort stückweise für den Fortschritt und bricht ab, wenn 30 Sekunden nichts mehr kommt
async function download(onProgress) {
  const abort = new AbortController();
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => abort.abort(), 30000); };
  try {
    alive();
    const res = await fetch(SOURCE, { signal: abort.signal });
    if (!res.ok) throw new Error(`The data source is not responding right now (error ${res.status}). Please try again later.`);
    const reader = res.body.getReader(), chunks = [];
    for (let bytes = 0; ;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      chunks.push(value); bytes += value.length;
      onProgress(Math.min(0.97, bytes / RAW_BYTES));
    }
    return await new Blob(chunks).text();
  } catch (err) {
    if (err.message?.startsWith('The data source')) throw err;
    throw new Error('The flight data could not be loaded. Check your internet connection and try again.');
  } finally { clearTimeout(timer); }
}

// Lädt die Daten frisch von der Quelle. saved: false heißt, der Browser konnte sie nicht dauerhaft merken.
export async function loadFlights(onProgress = () => {}) {
  const [text, date] = await Promise.all([download(onProgress), sourceDate()]);
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('The flight data arrived incomplete. Please try again.'); }
  const data = compact(raw, date), net = buildNet(data);
  let saved = true;
  try {
    await (await caches.open(CACHE)).put(CACHE_KEY, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
  } catch { saved = false; }
  current = net;
  onProgress(1);
  return { net, saved };
}
