// Lädt die Länderdaten und stellt Texte und Farben für Kategorien bereit.
const WARNINGS_LIVE = 'https://raw.githubusercontent.com/matin-ops/globe/main/data/warnings.json';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
export const CONTINENTS = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];

export const WISH = {
  want: { label: 'Want to visit', short: 'Wishlist', color: '#12A370' },
  neutral: { label: 'Undecided', short: 'Undecided', color: '#E0A100' },
  no: { label: 'Not interested', short: 'Not interested', color: '#7D8896' },
};
export const VISITED_COLOR = { light: '#6B4FD8', dark: '#8E78F0' };

export const VISA = {
  eu: { label: 'Free movement, no limit', color: '#0B7A55' },
  free: { label: 'Visa-free', color: '#5CC79C' },
  eta: { label: 'Online permit (e.g. ESTA)', color: '#D8E3A0' },
  arrival: { label: 'Visa on arrival', color: '#F6CE73' },
  evisa: { label: 'E-visa in advance', color: '#EA9A4E' },
  visa: { label: 'Visa before travel', color: '#A94A2A' },
};
export const SPEED = [
  { min: 0, label: 'under 20 Mbps', word: 'Slow', color: '#E7DDF7' },
  { min: 20, label: '20 to 50', word: 'Fair', color: '#C3A9EC' },
  { min: 50, label: '50 to 100', word: 'Good', color: '#9B74DC' },
  { min: 100, label: '100 to 200', word: 'Fast', color: '#7444C0' },
  { min: 200, label: 'over 200', word: 'Very fast', color: '#4A1F8F' },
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
  if (!country.visa) return country.a2 === 'DE' ? 'German passport' : 'No data';
  const [type, stay] = country.visa;
  return VISA[type].label + (stay ? ` · ${stay}` : '');
}

export const formatDate = (iso) => { const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS_SHORT[m - 1]} ${y}`; };

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
// Sucht in Ländern und, falls übergeben, in Städten. Bei Städten steckt das Land in c.country.
export function search(countries, query, { limit = 8, cities = {} } = {}) {
  const q = plain(query.trim());
  if (!q) return [];
  const rank = (c) => {
    const names = [c.name, c.de ?? c.name].map(plain); // der deutsche Name bleibt suchbar
    // Volle Treffer zuerst, damit „UK“ nicht hinter der Ukraine landet
    if (names.includes(q) || c.a2?.toLowerCase() === q || ` ${plain(c.alias ?? '')} `.includes(` ${q} `)) return -1;
    if (names.some((n) => n.startsWith(q))) return 0;
    if (names.some((n) => n.split(/[\s-]+/).some((w) => w.startsWith(q)))) return 1;
    if (` ${plain(c.alias ?? '')}`.includes(` ${q}`) || c.a3?.toLowerCase() === q) return 2;
    if (names.some((n) => n.includes(q))) return 3;
    return c.country && [c.country.name, c.country.de].some((n) => plain(n).startsWith(q)) ? 4 : 9; // „Thailand“ zeigt auch seine Städte
  };
  const towns = Object.entries(cities).map(([id, c]) => [id, { ...c, country: countries[c.c] }]);
  return Object.entries(countries).concat(towns).map(([id, c]) => ({ id, c, r: rank(c) })).filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || Number(!!a.c.territory) - Number(!!b.c.territory) || a.c.name.localeCompare(b.c.name, 'en')).slice(0, limit);
}

async function json(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export async function loadCore() {
  const [data, profiles, towns, map, warnings, costs] = await Promise.all([json('data/countries.json'), json('data/profiles.json'), json('data/cities.json'), json('data/world.json'), json('data/warnings.json'), json('data/costs.json')]);
  for (const id in costs.countries) data.countries[id].level = costs.countries[id];
  for (const id in costs.cities) towns.cities[id].costs = costs.cities[id];
  return { countries: data.countries, meta: data.meta, profiles, cities: towns.cities, cityMeta: towns.meta, costMeta: costs.meta, map, warnings };
}
export const loadDetail = () => json('data/world-detail.json');

// GitHub Pages baut nach dem täglichen Abruf nicht neu, dort kommt der neueste Stand direkt aus dem Repository.
// Cloudflare baut nach jeder Änderung neu. Entfällt, sobald die App nicht mehr auf GitHub Pages läuft.
export async function loadNewerWarnings(current) {
  if (!location.hostname.endsWith('.github.io')) return null;
  try {
    const live = await json(WARNINGS_LIVE, { signal: AbortSignal.timeout(8000), cache: 'no-cache' });
    return live?.countries && live.checked > current.checked ? live : null;
  } catch { return null; }
}
