// Lebenshaltungskosten: Preisniveau der Länder, Kostenpunkte der Städte, Airbnb-Link. Reine Rechenlogik ohne Oberfläche.
// Zahlen aus data/costs.json, alle Beträge in Euro pro Monat. Eigene Zahlen gehen immer vor.

// Preisniveau, Deutschland = 100
export const PRICES = [
  { min: 0, label: 'Very low', color: '#FDEBD0' },
  { min: 45, label: 'Low', color: '#F9CB8E' },
  { min: 60, label: 'Medium', color: '#EE9A3A' },
  { min: 80, label: 'High', color: '#C8641A' },
  { min: 100, label: 'Very high', color: '#8A3607' },
];
export const priceClass = (level) => PRICES.findLast((p) => level >= p.min);
// Ohne Messwert zählt die grobe Einstufung günstig, mittel oder teuer
const ROUGH = [52, 73, 95];
export function priceLevel(country) {
  if (country.level != null) return { value: country.level, rough: false };
  return country.budget == null ? null : { value: ROUGH[country.budget], rough: true };
}

/* ---------- Städte ---------- */

export const OWN = ['rent', 'food', 'transit']; // dafür kann man eigene Zahlen eintragen
export const ITEMS = [
  { id: 'budget', label: 'Monthly budget' },
  { id: 'rent', label: 'Rent' },
  { id: 'airbnb', label: 'Airbnb for a month' },
  { id: 'food', label: 'Groceries' },
  { id: 'transit', label: 'Public transport' },
  { id: 'index', label: 'Cost of living index', plain: true },
];
const RENT_NOTE = ['1 bedroom, city centre', '1 bedroom, city average', '1 bedroom, rough estimate'];

// Liefert je Kostenpunkt { value, note, own } oder null, wenn nichts bekannt ist
export function cityCosts(city, own = {}) {
  const k = city.costs ?? {};
  const known = {
    budget: { value: city.cost, note: 'Rough guide for one person' },
    rent: k.rent != null && { value: k.rent, note: RENT_NOTE[k.wide ?? 0] },
    airbnb: k.airbnb && { value: k.airbnb[1], note: 'Typical whole flat' },
    food: k.food != null && { value: k.food, note: 'Country average' },
    transit: k.transit != null && { value: k.transit, note: 'Monthly pass' },
    index: k.index != null && { value: k.index, note: k.est ? 'Estimated, New York = 100' : 'New York = 100', rough: !!k.est },
  };
  return Object.fromEntries(ITEMS.map(({ id }) => [id, own?.[id] != null ? { value: own[id], note: 'Your number', own: true } : known[id] || null]));
}

// Nimmt nur glaubhafte Beträge an, egal ob aus dem Eingabefeld, dem Speicher oder einer importierten Datei
export function cleanOwn(raw) {
  const out = {};
  for (const id of OWN) if (Number.isFinite(raw?.[id]) && raw[id] >= 0 && raw[id] <= 20000) out[id] = Math.round(raw[id]);
  return Object.keys(out).length ? out : null;
}
export const MAX_COMPARE = 5;
export function cleanCompare(raw) {
  const ids = (Array.isArray(raw?.ids) ? raw.ids : []).filter((id) => typeof id === 'string' && /^[a-z][a-z-]{1,40}$/.test(id));
  return { ids: [...new Set(ids)].slice(0, MAX_COMPARE), t: Number.isFinite(raw?.t) ? raw.t : 0 };
}

/* ---------- Airbnb ---------- */

// Suche nach ganzen Wohnungen mit Ort und Zeitraum. Das Format ist nicht offiziell beschrieben.
// „Kotor & Budva“ sucht nach dem ersten Ort, „Canggu (Bali)“ mit dem Zusatz.
export function airbnbUrl({ name, country, from, to }) {
  const parts = [...name.split(' & ')[0].split(/[()]/), country ?? ''].map((s) => s.trim()).filter(Boolean);
  const where = [...new Set(parts)].map((s) => encodeURIComponent(s.replace(/\s+/g, '-'))).join('--');
  return `https://www.airbnb.com/s/${where}/homes?${new URLSearchParams([['checkin', from], ['checkout', to], ['adults', 1], ['room_types[]', 'Entire home/apt'], ['currency', 'EUR']])}`;
}
