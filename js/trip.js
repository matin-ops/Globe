// Reiseroute: Stationen, Termine, Aufenthaltstage und Flüge dazwischen. Reine Rechenlogik ohne Oberfläche.
// Termine sind Texte wie „2027-01-31“, gerechnet wird in ganzen UTC-Tagen. So verschiebt die Sommerzeit nichts.
import { MONTHS_SHORT } from './data.js';
import { comfort, isCity } from './city.js';
import { hazardsIn, parseStay, seasonMatch } from './finder.js';
import { reachability } from './flights.js';

export const TAX_DAYS = 183;
const MAX_STOPS = 60;
export const MAX_NIGHTS = 1100;

export const toDay = (iso) => Date.parse(`${iso}T00:00:00Z`) / 864e5;
export const toIso = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
export const nights = (stop) => toDay(stop.to) - toDay(stop.from);
export const validDate = (iso) => /^20\d\d-\d\d-\d\d$/.test(iso ?? '') && Number.isFinite(toDay(iso)) && toIso(toDay(iso)) === iso;

// Gleicher Tag n Monate später. Gibt es ihn nicht, zählt der letzte des Monats: 31. Januar → 28. Februar
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

// Nimmt nur gültige Stationen an, egal ob aus dem Speicher oder aus einer importierten Datei
export function cleanTrip(raw) {
  const stops = (Array.isArray(raw?.stops) ? raw.stops : [])
    .filter((s) => typeof s?.place === 'string' && /^(\d{3}|[a-z][a-z-]{1,40})$/.test(s.place) && validDate(s.from) && validDate(s.to) && nights(s) >= 1 && nights(s) <= MAX_NIGHTS)
    .slice(0, MAX_STOPS).map(({ place, from, to }) => ({ place, from, to }));
  return { stops, t: Number.isFinite(raw?.t) ? raw.t : 0 };
}

/* ---------- Bearbeiten ---------- */

const shift = (stop, days) => ({ ...stop, from: toIso(toDay(stop.from) + days), to: toIso(toDay(stop.to) + days) });

// Neue Station am Ende: ab der letzten Abreise, sonst ab dem nächsten Monatsersten. Zunächst für einen Monat.
export function addStop(stops, place, today = new Date()) {
  const from = stops.at(-1)?.to ?? new Date(Date.UTC(today.getFullYear(), today.getMonth() + 1, 1)).toISOString().slice(0, 10);
  return [...stops, { place, from, to: addMonths(from, 1) }];
}
// Neue Ankunft verschiebt den ganzen Aufenthalt, neue Abreise verlängert ihn. Alles danach rückt um dieselben Tage nach.
export function setArrival(stops, i, from) {
  const days = toDay(from) - toDay(stops[i].from);
  return stops.map((s, k) => (k < i ? s : shift(s, days)));
}
export function setDeparture(stops, i, to) {
  const days = toDay(to) - toDay(stops[i].to);
  return stops.map((s, k) => (k < i ? s : k === i ? { ...s, to } : shift(s, days)));
}
export const setPlace = (stops, i, place) => stops.map((s, k) => (k === i ? { ...s, place } : s));
export const removeStop = (stops, i) => stops.filter((_, k) => k !== i);
// Tauscht zwei Nachbarn. Dauer und Abstand bleiben, daher verschiebt sich danach nichts.
export function swapStops(stops, i) {
  const [a, b] = [stops[i], stops[i + 1]], gap = toDay(b.from) - toDay(a.to);
  const first = shift(b, toDay(a.from) - toDay(b.from)), second = shift(a, toDay(first.to) + gap - toDay(a.from));
  return stops.map((s, k) => (k === i ? first : k === i + 1 ? second : s));
}
// Schließt eine Lücke oder Überschneidung vor Station i
export const joinStop = (stops, i) => setArrival(stops, i, stops[i - 1].to);

/* ---------- Auswerten ---------- */

// Nächte je Kalendermonat: [{ month, nights }]. Die Nacht zählt zum Tag, an dem sie beginnt.
export function monthNights(stop) {
  const out = [];
  for (let day = toDay(stop.from), end = toDay(stop.to); day < end;) {
    const d = new Date(day * 864e5), next = Math.min(end, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 864e5);
    out.push({ month: d.getUTCMonth(), nights: next - day });
    day = next;
  }
  return out;
}

const names = (months) => months.map((m) => MONTHS_SHORT[m]).join(', ');

function weather(stop, c, city) {
  const parts = monthNights(stop), months = [...new Set(parts.map((p) => p.month))], total = nights(stop);
  if (city) {
    const mean = (of) => parts.reduce((sum, p) => sum + of(p.month) * p.nights, 0) / total;
    const value = mean((m) => comfort(city, m)), bad = months.filter((m) => comfort(city, m) < 0.4);
    const word = value >= 0.8 ? 'Great' : value >= 0.6 ? 'Good' : value >= 0.4 ? 'Mixed' : 'Poor';
    return {
      status: value >= 0.6 ? 'ok' : value >= 0.4 ? 'close' : 'short',
      text: `${word} weather, daytime high ${Math.round(mean((m) => city.hi[m]))} °C${value >= 0.4 && bad.length ? `, poor in ${names(bad)}` : ''}`,
    };
  }
  if (!c.months && !c.sub) return null;
  const { hits, regions } = seasonMatch(c, { months }), n = months.length;
  const where = hits && regions.length < (c.sub?.length ?? 0) ? ` in ${regions.slice(0, 2).map((r) => r.n).join(' or ')}` : '';
  return {
    status: hits === n ? 'ok' : hits ? 'close' : 'short',
    text: hits === n ? `Best time to visit${where}` : hits ? `Best time in ${hits} of ${n} months${where}` : 'Not the best time to visit',
  };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Vergleicht die Tage in einem Land mit der erlaubten Dauer. Ob sie nach einer Ausreise neu zählt, steht nicht in den Daten.
export function stayStatus(country, runs, total) {
  if (country.visa?.[0] === 'eu' || country.a2 === 'DE') return { status: 'ok', text: 'No limit on your stay' };
  const stay = parseStay(country.visa?.[1]);
  if (!stay) return { status: 'unknown', text: 'Allowed stay unknown, please check' };
  const limit = (run) => stay.days ?? toDay(addMonths(toIso(run.start), stay.months)) - run.start;
  const allowed = stay.days ? plural(stay.days, 'day') : plural(stay.months, 'month');
  const over = Math.max(...runs.map((r) => r.days - limit(r)));
  if (over > 0) return { status: 'short', text: `Too long by ${plural(over, 'day')}: ${allowed} allowed` };
  // Mehrere Besuche: vorsichtshalber zusammen gegen die kürzeste mögliche Dauer
  if (runs.length > 1 && total > Math.min(...runs.map(limit))) {
    return { status: 'sum', text: `${total} days over ${runs.length} visits, but only ${allowed} allowed. Check whether the count restarts when you leave` };
  }
  return { status: 'ok', text: `Within the allowed stay of ${allowed}` };
}

// Kalendertage je Land. An- und Abreisetag zählen beide, ein gemeinsamer Tag zweier Stationen im selben Land nur einmal.
function countryDays(stops, countries) {
  const sets = new Map();
  for (const s of stops) {
    if (!sets.has(s.home)) sets.set(s.home, new Set());
    for (let day = toDay(s.from); day <= toDay(s.to); day++) sets.get(s.home).add(day);
  }
  return [...sets].map(([id, set]) => {
    const runs = [], years = new Map();
    for (const day of [...set].sort((a, b) => a - b)) {
      const last = runs.at(-1), year = new Date(day * 864e5).getUTCFullYear();
      if (last && last.start + last.days === day) last.days++; else runs.push({ start: day, days: 1 });
      years.set(year, (years.get(year) ?? 0) + 1);
    }
    const c = countries[id];
    return { id, c, runs, days: set.size, years: [...years].map(([year, days]) => ({ year, days, tax: days >= TAX_DAYS })), stay: stayStatus(c, runs, set.size) };
  }).sort((a, b) => a.c.name.localeCompare(b.c.name, 'en'));
}

// Wertet die ganze Route aus. index zeigt auf die gespeicherte Liste, falls ein Ort inzwischen fehlt.
export function analyse(list, { countries, cities, warnings }) {
  const stops = list.map((s, index) => {
    const city = isCity(s.place) ? cities[s.place] : null, home = city ? city.c : s.place, c = countries[home];
    if (!c || (isCity(s.place) && !city)) return null;
    const months = [...new Set(monthNights(s).map((m) => m.month))];
    return {
      ...s, index, city, home, c, name: (city ?? c).name, ll: (city ?? c).ll, nights: nights(s),
      weather: weather(s, c, city), hazards: hazardsIn(c, city, months), warning: warnings.countries[home],
      cost: city ? Math.round((city.cost * nights(s)) / 30.4375 / 10) * 10 : null, // Monat = 30,4 Tage
    };
  }).filter(Boolean);
  // Abstand zur vorigen Station in Tagen: über 0 Lücke, unter 0 Überschneidung
  stops.forEach((s, i) => { s.gap = i ? toDay(s.from) - toDay(stops[i - 1].to) : 0; });
  const planned = new Set();
  for (const s of stops) for (let day = toDay(s.from); day <= toDay(s.to); day++) planned.add(day);
  const byCountry = countryDays(stops, countries);
  return {
    stops, countries: byCountry, days: planned.size,
    cost: stops.reduce((sum, s) => sum + (s.cost ?? 0), 0), uncosted: stops.filter((s) => !s.city).length,
    issues: byCountry.filter((x) => x.stay.status === 'short' || x.stay.status === 'sum'),
  };
}

// Kürzeste Flugzeit zwischen zwei Stationen. Städte nutzen ihre Flughäfen, Länder alle ihre Flughäfen.
// null = kein Flug mit höchstens einem Stopp in den Daten
export function tripLeg(net, a, b, avoid) {
  const codes = (s) => (s.city ? s.city.iata.filter((code) => Object.hasOwn(net.airports, code)) : Object.values(net.airports).filter((x) => x.a2 === s.c.a2).map((x) => x.code));
  const from = codes(a), to = codes(b);
  if (!from.length || !to.length) return null;
  const reach = reachability(net, { airports: from }, { avoid, key: (x) => x.code });
  return to.map((code) => reach[code]).filter((hit) => hit?.min).sort((x, y) => x.stops - y.stops || x.min - y.min)[0] ?? null;
}
// Kein Flug nötig: gleicher Ort oder beide im selben Land und einer davon ohne genaue Stadt
export const sameArea = (a, b) => a.place === b.place || (a.home === b.home && !(a.city && b.city));

// „10 Jan to 9 Mar 2027“, das Jahr der Anreise nur, wenn es abweicht
export function dateRange({ from, to }) {
  const part = (iso, year) => { const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS_SHORT[m - 1]}${year ? ` ${y}` : ''}`; };
  return `${part(from, from.slice(0, 4) !== to.slice(0, 4))} to ${part(to, true)}`;
}
