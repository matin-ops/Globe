// Lädt die Länderdaten und stellt Texte und Farben für Kategorien bereit.
const WARNINGS_LIVE = 'https://raw.githubusercontent.com/matin-ops/globe/main/data/warnings.json';

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
export const CONTINENTS = ['Europa', 'Asien', 'Afrika', 'Nordamerika', 'Südamerika', 'Ozeanien'];

export const WISH = {
  want: { label: 'Will ich bereisen', short: 'Wunschliste', color: '#12A370' },
  neutral: { label: 'Unentschieden', short: 'Unentschieden', color: '#E0A100' },
  no: { label: 'Kein Interesse', short: 'Kein Interesse', color: '#7D8896' },
};
export const VISITED_COLOR = { light: '#6B4FD8', dark: '#8E78F0' };

export const BUDGET = [
  { label: 'Günstig', sign: '€', color: '#FBD9A5' },
  { label: 'Mittel', sign: '€€', color: '#EE9A3A' },
  { label: 'Teuer', sign: '€€€', color: '#A8480B' },
];
export const VISA = {
  eu: { label: 'Freizügigkeit, unbegrenzt', color: '#0B7A55' },
  free: { label: 'Visumfrei', color: '#5CC79C' },
  eta: { label: 'Online-Genehmigung (z. B. ESTA)', color: '#D8E3A0' },
  arrival: { label: 'Visum bei Einreise', color: '#F6CE73' },
  evisa: { label: 'E-Visum vorab', color: '#EA9A4E' },
  visa: { label: 'Visum vor der Reise', color: '#A94A2A' },
};
export const SPEED = [
  { min: 0, label: 'unter 20 Mbit/s', word: 'Langsam', color: '#E7DDF7' },
  { min: 20, label: '20 bis 50', word: 'Mäßig', color: '#C3A9EC' },
  { min: 50, label: '50 bis 100', word: 'Solide', color: '#9B74DC' },
  { min: 100, label: '100 bis 200', word: 'Sehr gut', color: '#7444C0' },
  { min: 200, label: 'über 200', word: 'Blitzschnell', color: '#4A1F8F' },
];
export const speedClass = (mbps) => SPEED.findLast((s) => mbps >= s.min);

export const regionColor = (hue, theme) => `hsl(${hue} ${theme === 'dark' ? '38% 48%' : '52% 74%'})`;

// Wie gut passt ein Monat? 2 = ideal, 1 = nur für einen Teil des Landes, 0 = nicht ideal
export function seasonFit(country, month) {
  if (country.sub) {
    const n = country.sub.filter((r) => r.m.includes(month)).length;
    return n === country.sub.length ? 2 : n ? 1 : 0;
  }
  return country.months?.includes(month) ? 2 : 0;
}

// Durchschnittstemperatur, notfalls grob aus dem Breitengrad geschätzt
export function temperature(country, month) {
  if (country.temp) return { value: country.temp[month], estimated: false };
  const lat = country.ll[1], a = Math.abs(lat);
  const swing = Math.min(22, 0.18 * a) * Math.cos((2 * Math.PI * (month - (lat >= 0 ? 6 : 0))) / 12);
  return { value: Math.round(27 - 0.32 * a + swing), estimated: true };
}

export function visaText(country) {
  if (!country.visa) return country.a2 === 'DE' ? 'Deutscher Pass' : 'Keine Angabe';
  const [type, stay] = country.visa;
  return VISA[type].label + (stay ? ` · ${stay}` : '');
}

export const formatDate = (iso) => iso.split('-').reverse().join('.');

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
export function search(countries, query, limit = 8) {
  const q = plain(query.trim());
  if (!q) return [];
  const rank = (c) => {
    const names = [c.name, c.en].map(plain);
    if (names.some((n) => n.startsWith(q))) return 0;
    if (names.some((n) => n.split(/[\s-]+/).some((w) => w.startsWith(q)))) return 1;
    if (plain(c.alias ?? '').split(' ').some((w) => w.startsWith(q)) || c.a3.toLowerCase() === q) return 2;
    return names.some((n) => n.includes(q)) ? 3 : 9;
  };
  return Object.entries(countries).map(([id, c]) => ({ id, c, r: rank(c) })).filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || Number(!!a.c.territory) - Number(!!b.c.territory) || a.c.name.localeCompare(b.c.name, 'de')).slice(0, limit);
}

async function json(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export async function loadCore() {
  const [data, profiles, map, warnings] = await Promise.all([json('data/countries.json'), json('data/profiles.json'), json('data/world.json'), json('data/warnings.json')]);
  return { countries: data.countries, meta: data.meta, profiles, map, warnings };
}
export const loadDetail = () => json('data/world-detail.json');

// Neuester Stand direkt aus dem Repository, falls die Seite selbst noch älter ist
export async function loadNewerWarnings(current) {
  try {
    const live = await json(WARNINGS_LIVE, { signal: AbortSignal.timeout(8000), cache: 'no-cache' });
    return live?.countries && live.checked > current.checked ? live : null;
  } catch { return null; }
}
