// Zielfinder: Zeitraum, erlaubte Aufenthaltsdauer und Rangliste. Reine Rechenlogik ohne Oberfläche.
import { CITY_RATINGS } from './city.js';
import { priceClass, priceLevel } from './costs.js';
import { MONTHS, speedClass } from './data.js';

// Stufen in data/profiles.json: 2 = besonders stark, 1 = gut vertreten
export const INTERESTS = {
  natur: 'Nature', strand: 'Beaches', berge: 'Mountains', kultur: 'Culture', essen: 'Food', stadt: 'City life', tauchen: 'Diving', tiere: 'Wildlife',
};
export const WEIGHTS = ['Ignore', 'Low', 'Medium', 'High', 'Very high'];
export const DEFAULTS = { weights: { cost: 3, weather: 3, internet: 3, scene: 2, safety: 2, interests: 2, flight: 2 }, interests: [], enough: false, scope: 'cities' };
export const GOOD = 70; // ab so vielen Punkten gilt ein Land als passend

export function cleanFinder(raw) {
  const month = (m) => (Number.isInteger(m) && m >= 0 && m < 12 ? m : null);
  const weights = { ...DEFAULTS.weights };
  for (const k in weights) if (Number.isInteger(raw?.weights?.[k]) && WEIGHTS[raw.weights[k]]) weights[k] = raw.weights[k];
  const whole = month(raw?.from) != null && month(raw?.to) != null;
  return {
    from: whole ? raw.from : null, to: whole ? raw.to : null, weights,
    interests: Array.isArray(raw?.interests) ? Object.keys(INTERESTS).filter((i) => raw.interests.includes(i)) : [],
    enough: raw?.enough === true, scope: raw?.scope === 'countries' ? 'countries' : 'cities',
    t: Number.isFinite(raw?.t) ? raw.t : 0,
  };
}

// Nächster Zeitraum ab dem laufenden Monat, auch über den Jahreswechsel. Beide Randmonate zählen ganz.
export function makePeriod(from, to, today = new Date()) {
  const count = ((to - from + 12) % 12) + 1;
  const year = today.getFullYear() + (from < today.getMonth() ? 1 : 0);
  const start = Date.UTC(year, from, 1), end = Date.UTC(year, from + count, 0);
  const endYear = new Date(end).getUTCFullYear();
  return {
    from, to, year, endYear,
    months: Array.from({ length: count }, (_, i) => (from + i) % 12),
    days: Math.round((end - start) / 864e5) + 1,
    label: count === 1 ? `${MONTHS[from]} ${year}` : `${MONTHS[from]}${year === endYear ? '' : ` ${year}`} to ${MONTHS[to]} ${endYear}`,
  };
}

// „90 days / 3 months“ → vorsichtshalber zählt die kürzeste genannte Dauer
export function parseStay(text) {
  const all = [...(text ?? '').matchAll(/(\d+)\s*(day|month)/g)].map(([, n, unit]) => (unit === 'day' ? { days: +n } : { months: +n }));
  return all.sort((a, b) => (a.days ?? a.months * 30) - (b.days ?? b.months * 30))[0] ?? null;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function checkStay(country, period) {
  const [type, text] = country.visa ?? [];
  if (type === 'eu' || country.a2 === 'DE') return { status: 'ok', text: 'No limit on your stay' };
  const stay = parseStay(text);
  if (!stay) return { status: 'unknown', text: 'Allowed stay unknown, please check' };
  const enough = stay.days ? stay.days >= period.days : stay.months >= period.months.length;
  const allowed = stay.days ? plural(stay.days, 'day') : plural(stay.months, 'month');
  const missing = stay.days ? period.days - stay.days : 0;
  // Zeiträume bestehen aus vollen Monaten. Wer 90 Tage darf, soll an 92 Tagen nicht scheitern.
  if (missing > 0 && missing <= 3) return { status: 'close', text: `Stay just too short: ${allowed} allowed, ${plural(missing, 'day')} missing` };
  return enough
    ? { status: 'ok', text: `Stay covered: ${allowed} allowed` }
    : { status: 'short', text: `Stay too short: ${allowed} allowed, ${period.days} planned` };
}

// Wie viele Monate passen? Bei Ländern mit Regionen zählt die beste Region.
export function seasonMatch(country, period) {
  const hits = (months) => period.months.filter((m) => months?.includes(m)).length;
  if (!country.sub) return { hits: hits(country.months), regions: [] };
  const counts = country.sub.map((r) => hits(r.m)), best = Math.max(...counts);
  return { hits: best, regions: best ? country.sub.filter((_, i) => counts[i] === best) : [] };
}

// Naturgefahren in den Monaten. Gefahren mit Ortsangabe in Klammern gelten nur für einen Teil des Landes, daher nicht für jede Stadt.
export function hazardsIn(country, city, months) {
  const known = city ? [...(city.hazards ?? []), ...(country.hazards ?? []).filter((h) => !h.l.includes('('))] : country.hazards ?? [];
  return known.filter((h) => h.m.some((m) => months.includes(m)));
}

const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);

// Jedes Kriterium liefert einen Wert von 0 bis 1 und eine kurze Aussage. Die Texte stehen auch in Aufzählungen, daher ohne Komma und ohne Verb. null = zählt nicht mit.
export const CRITERIA = [
  {
    // Preisniveau 40 (Deutschland = 100) ergibt volle Punkte, 130 keine
    id: 'cost', label: 'Cost', rate: ({ c }) => {
      const { value } = priceLevel(c), { label } = priceClass(value);
      return { value: Math.max(0, Math.min(1, (130 - value) / 90)), text: `${label.toLowerCase()} prices`, short: label };
    },
  },
  {
    id: 'weather', label: 'Weather and season', rate: ({ season, period }) => {
      const n = period.months.length, { hits } = season;
      return {
        value: hits / n,
        text: hits === n ? (n === 1 ? 'best time to visit' : 'best time to visit for the whole period') : hits ? `best time to visit in ${hits} of ${n} months` : 'not the best time to visit',
        short: `${hits} of ${plural(n, 'month')}`,
      };
    },
  },
  {
    // 10 Mbit/s ergibt 0, 250 Mbit/s die volle Wertung. Dazwischen zählt jede Verdopplung gleich viel.
    id: 'internet', label: 'Internet', rate: ({ c }) => (c.speed == null ? { value: 0, text: 'internet speed unknown', short: 'No data' } : {
      value: Math.max(0, Math.min(1, Math.log(c.speed / 10) / Math.log(25))),
      text: `${speedClass(c.speed).word.toLowerCase()} internet`, short: `${Math.round(c.speed)} Mbps`,
    }),
  },
  { id: 'scene', label: 'Nomad scene', rate: () => null }, // nur für Städte, siehe CITY_RATINGS
  {
    // Quelle sind Reisewarnungen, dazu ein Abzug, wenn im Zeitraum Naturgefahren Saison haben
    id: 'safety', label: 'Safety', rate: ({ level, hazards, period }) => {
      const share = period.months.filter((m) => hazards.some((h) => h.m.includes(m))).length / period.months.length;
      return {
        value: (level ? 0.4 : 1) * (1 - 0.3 * share),
        text: level ? 'partial travel warning' : share ? 'no travel warning (but natural hazards)' : 'no travel warning',
        short: level ? 'Partial warning' : share ? 'Natural hazards' : 'No warning',
      };
    },
  },
  {
    id: 'interests', label: 'Interests', rate: ({ profile, interests }) => {
      if (!interests.length) return null;
      const has = profile?.has ?? {}, good = interests.filter((i) => has[i]).sort((a, b) => has[b] - has[a]);
      return {
        value: interests.reduce((sum, i) => sum + (has[i] ?? 0), 0) / (2 * interests.length),
        text: good.length ? `Good for ${list(good.map((i) => INTERESTS[i].toLowerCase()))}` : 'Few matches for your interests',
        short: `${good.length} of ${interests.length}`,
      };
    },
  },
  // Kommt fertig bewertet aus flightRatings() in js/flights.js. Ohne Flugdaten oder Basis zählt es nicht mit.
  { id: 'flight', label: 'Flight connection', rate: ({ flight }) => flight ?? null },
];

// Bewertet Länder oder, wenn cities übergeben wird, Städte. Städte übernehmen Visum und Reisewarnung von ihrem Land.
export function rank({ countries, profiles, cities, warnings, entries, period, settings, flights = {} }) {
  const items = [], out = { warned: [], no: [], stay: [] };
  for (const [id, place] of Object.entries(cities ?? countries)) {
    const city = cities && place, home = city ? city.c : id, c = countries[home];
    if ((c.territory && !city) || c.a2 === 'DE') continue;
    const level = warnings.countries[home]?.[0] ?? 0;
    if (level === 2) { out.warned.push(id); continue; }
    if (entries[id]?.wish === 'no' || entries[home]?.wish === 'no') { out.no.push(id); continue; }
    const stay = checkStay(c, period);
    if (settings.enough && stay.status !== 'ok' && stay.status !== 'close') { out.stay.push(id); continue; }

    const season = city ? { regions: [] } : seasonMatch(c, period);
    const hazards = hazardsIn(c, city, period.months);
    const context = { c, city, period, season, level, hazards, profile: city || profiles[id], interests: settings.interests, flight: flights[id] };
    const parts = [];
    let sum = 0, total = 0;
    for (const { id: key, label, rate } of CRITERIA) {
      const rated = (city && CITY_RATINGS[key] || rate)(context), weight = settings.weights[key];
      if (!rated) continue;
      parts.push({ id: key, label, weight, ...rated });
      sum += rated.value * weight; total += weight;
    }
    items.push({ id, c, city, name: place.name, ll: city ? city.ll : season.regions[0]?.ll ?? c.ll, level, stay, season, hazards, parts, score: total ? Math.round((sum / total) * 100) : 0, exact: total ? sum / total : 0 });
  }
  const wanted = (x) => (entries[x.id]?.wish === 'want' ? 1 : 0);
  items.sort((a, b) => b.exact - a.exact || wanted(b) - wanted(a) || a.name.localeCompare(b.name, 'en'));
  items.forEach((x, i) => { x.place = i + 1; });
  return { items, out };
}

// Die stärksten Gründe nach Gewicht, höchstens drei. Gewählte Interessen stehen in einem eigenen Satz.
export function reason(item) {
  const good = item.parts.filter((p) => p.weight && p.value >= 0.5);
  const best = good.filter((p) => p.id !== 'interests').sort((a, b) => b.value * b.weight - a.value * a.weight).slice(0, 3).map((p) => p.text);
  const text = best.length ? list(best) : '', wish = good.find((p) => p.id === 'interests');
  return [text && `${text[0].toUpperCase()}${text.slice(1)}.`, wish && `${wish.text}.`].filter(Boolean).join(' ') || 'Not a close match for what you want.';
}

export const FINDER_COLORS = { top: '#12A370', good: { light: '#8FD3B4', dark: '#2F6A5B' }, rest: { light: '#D3DFEA', dark: '#26344C' }, out: { light: '#BCCBD9', dark: '#1C2740' } };
export const finderLegend = (theme) => [
  { color: FINDER_COLORS.top, label: 'Your top 10' }, { color: FINDER_COLORS.good[theme], label: `Good match (score ${GOOD}+)` },
  { color: FINDER_COLORS.rest[theme], label: 'Weaker match' }, { color: FINDER_COLORS.out[theme], label: 'Excluded' },
];

// Färbt den Globus nach der Rangliste und nummeriert die ersten zehn an der passenden Region
export function highlight(model, items) {
  const colors = {};
  // Bei Städten bestimmt die beste Stadt die Farbe des Landes
  for (const x of items) colors[x.city ? x.city.c : x.id] ??= x.place <= 10 ? FINDER_COLORS.top : x.score >= GOOD ? FINDER_COLORS.good[model.theme] : FINDER_COLORS.rest[model.theme];
  const top = new Set(items.slice(0, 10).map((x) => x.id));
  return {
    ...model, cities: (model.cities ?? []).filter((c) => !top.has(c.id)), fill: (id) => colors[id] ?? FINDER_COLORS.out[model.theme],
    pins: items.slice(0, 10).map((x) => ({ id: x.id, ll: x.ll, n: x.place, name: x.city && x.name })),
  };
}
