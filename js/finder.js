// Zielfinder: Zeitraum, erlaubte Aufenthaltsdauer und Rangliste. Reine Rechenlogik ohne Oberfläche.
import { BUDGET, MONTHS, speedClass } from './data.js';

// Stufen in data/profiles.json: 2 = besonders stark, 1 = gut vertreten
export const INTERESTS = {
  natur: 'Natur', strand: 'Strand', berge: 'Berge', kultur: 'Kultur', essen: 'Essen', stadt: 'Stadtleben', tauchen: 'Tauchen', tiere: 'Tierwelt',
};
export const WEIGHTS = ['Egal', 'Wenig', 'Mittel', 'Viel', 'Sehr viel'];
export const DEFAULTS = { weights: { cost: 3, weather: 3, internet: 3, safety: 2, interests: 2, flight: 2 }, interests: [], enough: false };
export const GOOD = 70; // ab so vielen Punkten gilt ein Land als passend

export function cleanFinder(raw) {
  const month = (m) => (Number.isInteger(m) && m >= 0 && m < 12 ? m : null);
  const weights = { ...DEFAULTS.weights };
  for (const k in weights) if (Number.isInteger(raw?.weights?.[k]) && WEIGHTS[raw.weights[k]]) weights[k] = raw.weights[k];
  const whole = month(raw?.from) != null && month(raw?.to) != null;
  return {
    from: whole ? raw.from : null, to: whole ? raw.to : null, weights,
    interests: Array.isArray(raw?.interests) ? Object.keys(INTERESTS).filter((i) => raw.interests.includes(i)) : [],
    enough: raw?.enough === true,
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
    label: count === 1 ? `${MONTHS[from]} ${year}` : `${MONTHS[from]}${year === endYear ? '' : ` ${year}`} bis ${MONTHS[to]} ${endYear}`,
  };
}

// „90 Tage / 3 Monate“ → vorsichtshalber zählt die kürzeste genannte Dauer
export function parseStay(text) {
  const all = [...(text ?? '').matchAll(/(\d+)\s*(Tag|Monat)/g)].map(([, n, unit]) => (unit === 'Tag' ? { days: +n } : { months: +n }));
  return all.sort((a, b) => (a.days ?? a.months * 30) - (b.days ?? b.months * 30))[0] ?? null;
}

export function checkStay(country, period) {
  const [type, text] = country.visa ?? [];
  if (type === 'eu' || country.a2 === 'DE') return { status: 'ok', text: 'Aufenthalt unbegrenzt erlaubt' };
  const stay = parseStay(text);
  if (!stay) return { status: 'unknown', text: 'Erlaubte Dauer nicht bekannt, bitte prüfen' };
  const enough = stay.days ? stay.days >= period.days : stay.months >= period.months.length;
  const allowed = stay.days ? `${stay.days} ${stay.days === 1 ? 'Tag' : 'Tage'}` : `${stay.months} ${stay.months === 1 ? 'Monat' : 'Monate'}`;
  const missing = stay.days ? period.days - stay.days : 0;
  // Zeiträume bestehen aus vollen Monaten. Wer 90 Tage darf, soll an 92 Tagen nicht scheitern.
  if (missing > 0 && missing <= 3) return { status: 'close', text: `Aufenthalt knapp: ${allowed} erlaubt, ${missing} ${missing === 1 ? 'Tag fehlt' : 'Tage fehlen'}` };
  return enough
    ? { status: 'ok', text: `Aufenthalt reicht: ${allowed} erlaubt` }
    : { status: 'short', text: `Aufenthalt reicht nicht: ${allowed} erlaubt, ${period.days} geplant` };
}

// Wie viele Monate passen? Bei Ländern mit Regionen zählt die beste Region.
export function seasonMatch(country, period) {
  const hits = (months) => period.months.filter((m) => months?.includes(m)).length;
  if (!country.sub) return { hits: hits(country.months), regions: [] };
  const counts = country.sub.map((r) => hits(r.m)), best = Math.max(...counts);
  return { hits: best, regions: best ? country.sub.filter((_, i) => counts[i] === best) : [] };
}

const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} und ${items.at(-1)}` : items[0]);
const NET = { Langsam: 'langsames', Mäßig: 'mäßiges', Solide: 'solides', 'Sehr gut': 'sehr gutes', Blitzschnell: 'blitzschnelles' };

// Jedes Kriterium liefert einen Wert von 0 bis 1 und eine kurze Aussage. null = zählt nicht mit.
export const CRITERIA = [
  { id: 'cost', label: 'Kosten', rate: ({ c }) => ({ value: 1 - c.budget / 2, text: ['günstig', 'mittlere Preise', 'teuer'][c.budget], short: BUDGET[c.budget].label }) },
  {
    id: 'weather', label: 'Wetter und Reisezeit', rate: ({ season, period }) => {
      const n = period.months.length, { hits } = season;
      return {
        value: hits / n,
        text: hits === n ? (n === 1 ? 'beste Reisezeit' : 'beste Reisezeit im ganzen Zeitraum') : hits ? `beste Reisezeit in ${hits} von ${n} Monaten` : 'nicht die beste Reisezeit',
        short: `${hits} von ${n} ${n === 1 ? 'Monat' : 'Monaten'}`,
      };
    },
  },
  {
    // 10 Mbit/s ergibt 0, 250 Mbit/s die volle Wertung. Dazwischen zählt jede Verdopplung gleich viel.
    id: 'internet', label: 'Internet', rate: ({ c }) => (c.speed == null ? { value: 0, text: 'Internet unbekannt', short: 'Keine Angabe' } : {
      value: Math.max(0, Math.min(1, Math.log(c.speed / 10) / Math.log(25))),
      text: `${NET[speedClass(c.speed).word]} Internet`, short: `${Math.round(c.speed)} Mbit/s`,
    }),
  },
  {
    // Quelle sind Reisewarnungen, dazu ein Abzug, wenn im Zeitraum Naturgefahren Saison haben
    id: 'safety', label: 'Sicherheit', rate: ({ level, hazards, period }) => {
      const share = period.months.filter((m) => hazards.some((h) => h.m.includes(m))).length / period.months.length;
      return {
        value: (level ? 0.4 : 1) * (1 - 0.3 * share),
        text: level ? 'Teilreisewarnung' : share ? 'keine Reisewarnung, aber Naturgefahren' : 'keine Reisewarnung',
        short: level ? 'Teilwarnung' : share ? 'Naturgefahren' : 'Keine Warnung',
      };
    },
  },
  {
    id: 'interests', label: 'Interessen', rate: ({ profile, interests }) => {
      if (!interests.length) return null;
      const has = profile?.has ?? {}, good = interests.filter((i) => has[i]).sort((a, b) => has[b] - has[a]);
      return {
        value: interests.reduce((sum, i) => sum + (has[i] ?? 0), 0) / (2 * interests.length),
        text: good.length ? `Bietet ${list(good.map((i) => INTERESTS[i]))}` : 'Wenig zu deinen Interessen',
        short: `${good.length} von ${interests.length}`,
      };
    },
  },
  // Platz für Etappe 3: rank() bekommt dann flights[id] = { value: 0 bis 1, text, short }.
  // Solange nichts übergeben wird, zählt das Kriterium nicht mit und die Oberfläche zeigt keinen Wert.
  { id: 'flight', label: 'Erreichbarkeit per Flug', rate: ({ flight }) => flight ?? null },
];

export function rank({ countries, profiles, warnings, entries, period, settings, flights = {} }) {
  const items = [], out = { warned: [], no: [], stay: [] };
  for (const [id, c] of Object.entries(countries)) {
    if (c.territory || c.a2 === 'DE') continue;
    const level = warnings.countries[id]?.[0] ?? 0;
    if (level === 2) { out.warned.push(id); continue; }
    if (entries[id]?.wish === 'no') { out.no.push(id); continue; }
    const stay = checkStay(c, period);
    if (settings.enough && stay.status !== 'ok' && stay.status !== 'close') { out.stay.push(id); continue; }

    const season = seasonMatch(c, period);
    const hazards = (c.hazards ?? []).filter((h) => h.m.some((m) => period.months.includes(m)));
    const context = { c, period, season, level, hazards, profile: profiles[id], interests: settings.interests, flight: flights[id] };
    const parts = [];
    let sum = 0, total = 0;
    for (const { id: key, label, rate } of CRITERIA) {
      const rated = rate(context), weight = settings.weights[key];
      if (!rated) continue;
      parts.push({ id: key, label, weight, ...rated });
      sum += rated.value * weight; total += weight;
    }
    items.push({ id, c, level, stay, season, hazards, parts, score: total ? Math.round((sum / total) * 100) : 0, exact: total ? sum / total : 0 });
  }
  const wanted = (x) => (entries[x.id]?.wish === 'want' ? 1 : 0);
  items.sort((a, b) => b.exact - a.exact || wanted(b) - wanted(a) || a.c.name.localeCompare(b.c.name, 'de'));
  items.forEach((x, i) => { x.place = i + 1; });
  return { items, out };
}

// Die stärksten Gründe nach Gewicht, höchstens drei. Gewählte Interessen stehen in einem eigenen Satz.
export function reason(item) {
  const good = item.parts.filter((p) => p.weight && p.value >= 0.5);
  const best = good.filter((p) => p.id !== 'interests').sort((a, b) => b.value * b.weight - a.value * a.weight).slice(0, 3).map((p) => p.text);
  const text = best.length ? list(best) : '', wish = good.find((p) => p.id === 'interests');
  return [text && `${text[0].toUpperCase()}${text.slice(1)}.`, wish && `${wish.text}.`].filter(Boolean).join(' ') || 'Passt nur wenig zu deinen Wünschen.';
}

export const FINDER_COLORS = { top: '#12A370', good: { light: '#8FD3B4', dark: '#2F6A5B' }, rest: { light: '#D3DFEA', dark: '#26344C' }, out: { light: '#BCCBD9', dark: '#1C2740' } };
export const finderLegend = (theme) => [
  { color: FINDER_COLORS.top, label: 'Deine Top 10' }, { color: FINDER_COLORS.good[theme], label: `Passt gut (ab ${GOOD} Punkten)` },
  { color: FINDER_COLORS.rest[theme], label: 'Passt weniger' }, { color: FINDER_COLORS.out[theme], label: 'Ausgeschlossen' },
];

// Färbt den Globus nach der Rangliste und nummeriert die ersten zehn an der passenden Region
export function highlight(model, items) {
  const colors = {};
  for (const x of items) colors[x.id] = x.place <= 10 ? FINDER_COLORS.top : x.score >= GOOD ? FINDER_COLORS.good[model.theme] : FINDER_COLORS.rest[model.theme];
  return {
    ...model, fill: (id) => colors[id] ?? FINDER_COLORS.out[model.theme],
    pins: items.slice(0, 10).map((x) => ({ ll: x.season.regions[0]?.ll ?? x.c.ll, n: x.place })),
  };
}
