// Übersetzt die gewählte Kartenansicht in Farben, Marker und Legende für den Globus.
import { PRICES, priceClass, priceLevel } from './costs.js';
import { WISH, VISITED_COLOR, VISA, SPEED, speedClass, regionColor, seasonFit } from './data.js';

export const MODES = [
  { id: 'mine', icon: 'flag', label: 'My countries', hint: 'Visited, wishlist, unmarked' },
  { id: 'best', icon: 'sun', label: 'Best time to visit', hint: 'Where to go by month' },
  { id: 'budget', icon: 'coins', label: 'Budget', hint: 'Prices compared with Germany' },
  { id: 'wifi', icon: 'wifi', label: 'Internet', hint: 'Fixed-line speed' },
  { id: 'visa', icon: 'passport', label: 'Visa', hint: 'With a German passport' },
  { id: 'regions', icon: 'map', label: 'World regions', hint: 'Geographic areas' },
];
export const OVERLAYS = [
  { id: 'warn', icon: 'alert', label: 'Travel warnings' },
  { id: 'hazard', icon: 'wind', label: 'Natural hazards' },
  { id: 'cities', icon: 'pin', label: 'Nomad cities' },
  { id: 'labels', icon: 'type', label: 'Country names' },
];

export const DIM = { light: '#D3DFEA', dark: '#26344C' };
const NO_DATA = { light: '#BCCBD9', dark: '#1C2740' };
const SEASON = { wish: '#12A370', full: '#D3DA1E', part: '#EDEFA3' };

const FILLS = {
  mine: ({ entry, theme }) => (entry?.visited ? VISITED_COLOR[theme] : WISH[entry?.wish]?.color),
  best: ({ c, entry, theme, month, warning }) => {
    const fit = seasonFit(c, month);
    if (!c.months) return NO_DATA[theme];
    if (!fit || warning === 2 || entry?.wish === 'no') return DIM[theme];
    return entry?.wish === 'want' ? SEASON.wish : fit === 2 ? SEASON.full : SEASON.part;
  },
  budget: ({ c, theme }) => { const p = priceLevel(c); return p ? priceClass(p.value).color : NO_DATA[theme]; },
  wifi: ({ c, theme }) => (c.speed == null ? NO_DATA[theme] : speedClass(c.speed).color),
  visa: ({ c, theme }) => (c.visa ? VISA[c.visa[0]].color : c.a2 === 'DE' ? VISA.eu.color : NO_DATA[theme]),
  regions: ({ c, theme, meta }) => (c.region == null ? NO_DATA[theme] : regionColor(meta.regions[c.region].hue, theme)),
};

export function legend(mode, theme) {
  const none = { color: NO_DATA[theme], label: 'No data' };
  return {
    mine: [
      { color: VISITED_COLOR[theme], label: 'Visited' },
      ...Object.values(WISH).map((w) => ({ color: w.color, label: w.short })),
    ],
    best: [
      { color: SEASON.wish, label: 'Good time, on your wishlist' },
      { color: SEASON.full, label: 'Ideal time' },
      { color: SEASON.part, label: 'Ideal in part of the country' },
      { color: DIM[theme], label: 'Better in other months' },
    ],
    budget: [...PRICES.map((p) => ({ color: p.color, label: p.label })), none],
    wifi: [...SPEED.map((s) => ({ color: s.color, label: s.label })), none],
    visa: [...Object.values(VISA), none],
    regions: [],
  }[mode];
}

export function buildModel({ data, warnings, entries, view, theme, selected }) {
  const { countries, meta } = data;
  const cities = [];
  for (const [id, c] of Object.entries(data.cities)) {
    const e = entries[id], chosen = id === selected;
    // Ohne Einblendung bleiben nur Städte im gewählten Land und die gewählte Stadt sichtbar
    if (view.overlays.cities || chosen || c.c === selected) {
      cities.push({ id, ll: c.ll, name: c.name, chosen, always: chosen || c.c === selected, color: e?.visited ? VISITED_COLOR[theme] : WISH[e?.wish]?.color });
    }
  }
  const { mode, month, overlays } = view;
  const colors = {}, badges = {};
  for (const id in countries) {
    const c = countries[id], warning = warnings.countries[id]?.[0] ?? 0;
    colors[id] = FILLS[mode]({ c, entry: entries[id], theme, month, warning, meta });
    const list = [];
    if (overlays.warn && warning) list.push(warning === 2 ? 'warn' : 'partial');
    if (overlays.hazard && c.hazards?.some((h) => h.m.includes(month))) list.push('hazard');
    if (list.length) badges[id] = list;
  }
  const marks = [];
  for (const id in countries) {
    // Hat das gewählte Land Städte, zeigen die schon, wo es hingeht. Regionen kämen ihnen nur in die Quere.
    const chosen = id === selected && !cities.some((c) => c.id !== selected && data.cities[c.id].c === id);
    if (!countries[id].sub || !(chosen || mode === 'best')) continue;
    for (const r of countries[id].sub) {
      const on = r.m.includes(month);
      if (chosen || on) marks.push({ ll: r.ll, on, name: chosen ? r.n : null });
    }
  }
  const regions = mode === 'regions' ? regionAnchors(data) : [];
  return { fill: (id) => colors[id], badges, marks, cities, regions, labels: overlays.labels, selected, theme };
}

const anchors = new WeakMap();
function regionAnchors({ countries, meta }) {
  if (!anchors.has(meta)) {
    const sums = meta.regions.map(() => [0, 0, 0]);
    for (const c of Object.values(countries)) {
      if (c.region == null) continue;
      const [lon, lat] = c.ll.map((v) => (v * Math.PI) / 180), w = Math.sqrt(c.area) + 0.005, s = sums[c.region];
      s[0] += w * Math.cos(lat) * Math.cos(lon); s[1] += w * Math.cos(lat) * Math.sin(lon); s[2] += w * Math.sin(lat);
    }
    anchors.set(meta, sums.map(([x, y, z], i) => ({
      name: meta.regions[i].name, ll: [Math.atan2(y, x), Math.atan2(z, Math.hypot(x, y))].map((v) => (v * 180) / Math.PI),
    })));
  }
  return anchors.get(meta);
}
