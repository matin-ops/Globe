// Übersetzt Flugverbindungen in Bögen, Orte und Länderfarben für den Globus.
import { unit } from './anchor.js';
import { DIM } from './layers.js';
import { distanceKm, duration } from './flights.js';

// Ein Farbton in drei Stufen: je näher, desto kräftiger
export const TRIP_COLOR = {
  light: { day: '#B8134F', weekend: '#EC6D9B', long: '#F5B8CF', home: '#8496A9' },
  dark: { day: '#FF6699', weekend: '#C04C7D', long: '#8B4D6D', home: '#8CA0BC' },
};
// Flächen heller als die Bögen, damit große Länder nicht alles überstrahlen
const TRIP_FILL = {
  light: { day: '#DB6F95', weekend: '#F0B4C9', long: '#F6DCE5' },
  dark: { day: '#A8456B', weekend: '#6E3A56', long: '#483046' },
};
const HOME = '#DCE22A', INK = '#1A2310';

// Zoomstufe, bei der alle Orte ins Bild passen
export function fitZoom(center, points) {
  const angle = Math.min(Math.PI / 2, Math.max(0, ...points.map((ll) => distanceKm(center, ll))) / 6371);
  return Math.min(3.6, Math.max(1, 0.82 / Math.max(0.05, Math.sin(angle))));
}

// Mittelpunkt mehrerer Orte auf der Kugel
export function middle(points) {
  const r = Math.PI / 180, [x, y, z] = points.map(unit).reduce((sum, p) => sum.map((v, i) => v + p[i]), [0, 0, 0]);
  return [Math.atan2(y, x) / r, Math.atan2(z, Math.hypot(x, y)) / r];
}

const recolor = (model, colors) => ({ ...model, fill: (id) => colors[id] ?? DIM[model.theme], regions: [], cities: model.cities.filter((c) => c.always), marks: model.selected ? model.marks : [] });

// Basis: ein Bogen zum schnellsten Ziel je Land. Im gewählten Land zu allen Zielen.
export function baseModel(model, { place, countries, home, focus, idOf }) {
  const tone = TRIP_COLOR[model.theme], fill = TRIP_FILL[model.theme], colors = { [idOf(place.a2)]: HOME }, arcs = [], places = [];
  const add = (hit, color, faint, label) => {
    arcs.push({ from: place.ll, to: hit.city.ll, color, faint, width: label && focus ? 2.6 : 2 });
    if (!faint) places.push({ ll: hit.city.ll, color, label: label && `${hit.city.name} · ${duration(hit.min)}` });
  };
  for (const c of countries) {
    colors[idOf(c.a2)] = fill[c.trip];
    const chosen = focus === c.a2;
    for (const hit of chosen ? c.cities : c.cities.slice(0, 1)) add(hit, tone[c.trip], !!focus && !chosen, true);
  }
  for (const hit of home) add(hit, tone.home, !!focus, true);
  places.unshift({ ll: place.ll, color: HOME, ring: INK, main: true, label: place.name });
  return { ...recolor(model, colors), arcs, places };
}

// Zwischenstopps: Start, Stopps und Ziel. Gestrichelt ist der Direktflug, falls es einen gibt.
export function stopModel(model, { start, end, stops, direct, focus, idOf }) {
  const tone = TRIP_COLOR[model.theme], fill = TRIP_FILL[model.theme], colors = {}, arcs = [], places = [];
  for (const s of stops) {
    const faint = !!focus && focus !== s.city.id, color = focus && !faint ? tone.day : tone.weekend;
    colors[idOf(s.city.a2)] ??= fill.weekend;
    for (const [from, to] of [[start.ll, s.city.ll], [s.city.ll, end.ll]]) arcs.push({ from, to, color, faint, width: focus && !faint ? 2.8 : 1.8 });
    if (!faint) places.push({ ll: s.city.ll, color, label: `${s.city.name} · ${duration(s.min)}` });
  }
  if (focus) colors[idOf(stops.find((s) => s.city.id === focus)?.city.a2)] = fill.day;
  colors[idOf(start.a2)] = colors[idOf(end.a2)] = HOME;
  if (direct) arcs.push({ from: start.ll, to: end.ll, color: model.theme === 'dark' ? '#fff' : INK, dashed: true, width: 2 });
  places.unshift(...[start, end].map((p) => ({ ll: p.ll, color: HOME, ring: INK, main: true, label: p.name })));
  return { ...recolor(model, colors), arcs, places };
}

// Reiseroute: nummerierte Stationen in Reihenfolge, verbunden mit Bögen. Mehrere Stationen am selben Ort teilen sich eine Nummer („1, 3“).
export function tripModel(model, stops) {
  const colors = {}, pins = new Map(), arcs = [], color = TRIP_COLOR[model.theme].day;
  stops.forEach((s, i) => {
    colors[s.home] = TRIP_FILL[model.theme].weekend;
    const pin = pins.get(s.place), before = stops[i - 1];
    if (pin) pin.n += `, ${i + 1}`; else pins.set(s.place, { id: s.place, ll: s.ll, n: `${i + 1}`, name: s.name });
    if (before && before.place !== s.place) arcs.push({ from: before.ll, to: s.ll, color, width: 2.4 });
  });
  const base = recolor(model, colors);
  return { ...base, cities: base.cities.filter((c) => !pins.has(c.id)), arcs, pins: [...pins.values()] };
}
