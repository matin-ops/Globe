// Zeichnet den Globus auf ein Canvas und verarbeitet Drehen, Zoomen und Antippen.
// Kennt keine Reisedaten: Farben, Marker und Beschriftungen kommen über setModel().
import { geoOrthographic, geoPath, geoGraticule10, geoContains, geoDistance, feature } from '../vendor/geo.js';
import { projector, unit, visibleAnchor } from './anchor.js';

const DEG = Math.PI / 180;
const MIN_ZOOM = 0.8, MAX_ZOOM = 12;
const SMALL_PX = 7; // Länder unter dieser Größe erscheinen als antippbarer Punkt
const WIDE_PX = 60; // ab dieser Größe darf der Ländername innerhalb des Landes wandern
const FONT = "'Cause', system-ui, sans-serif";
const NAME_FONT = "'Figtree', system-ui, sans-serif"; // Namen auf dem Globus, auch klein gut lesbar

const THEMES = {
  light: {
    ocean: ['#A9D3F7', '#5C9FDD', '#2F6FB5'], land: '#F5F8FB', shallow: 'rgba(214,236,255,.34)', border: 'rgba(38,78,122,.42)',
    grat: 'rgba(255,255,255,.20)', halo: '120,175,235', haloA: 0.5, shade: '14,42,84', shadeA: 0.42, rim: 'rgba(255,255,255,.55)',
    hover: 'rgba(16,42,76,.16)', select: '#16283C', text: '#12283D', halo2: 'rgba(255,255,255,.92)', sub: '#0B7A55', city: '#16283C',
  },
  dark: {
    ocean: ['#24416B', '#14284A', '#0A1630'], land: '#3C4C66', shallow: 'rgba(110,160,230,.16)', border: 'rgba(8,14,28,.75)',
    grat: 'rgba(190,215,255,.07)', halo: '86,140,230', haloA: 0.42, shade: '2,5,14', shadeA: 0.62, rim: 'rgba(170,205,255,.30)',
    hover: 'rgba(255,255,255,.18)', select: '#DCE22A', text: '#F2F6FC', halo2: 'rgba(6,11,22,.88)', sub: '#4BE0A4', city: '#fff',
  },
};

// Zerlegt Länder in Einzelflächen mit Mittelpunkt und Radius, damit Unsichtbares schnell übersprungen wird.
function prepare(topology) {
  const polys = [];
  for (const f of feature(topology, topology.objects.countries).features) {
    const g = f.geometry;
    if (!g) continue;
    for (const coordinates of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
      let x = 0, y = 0, z = 0;
      for (const [lon, lat] of coordinates[0]) {
        const c = Math.cos(lat * DEG);
        x += c * Math.cos(lon * DEG); y += c * Math.sin(lon * DEG); z += Math.sin(lat * DEG);
      }
      const center = [Math.atan2(y, x) / DEG, Math.atan2(z, Math.hypot(x, y)) / DEG];
      let r = 0;
      for (const p of coordinates[0]) r = Math.max(r, geoDistance(center, p));
      polys.push({ id: f.id ?? null, geom: { type: 'Polygon', coordinates }, center, r });
    }
  }
  return polys;
}

// Flugbogen als Punkte im Raum auf dem Großkreis, in der Mitte leicht angehoben
function arcCurve([lon1, lat1], [lon2, lat2]) {
  const vec = (lon, lat) => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)];
  const a = vec(lon1, lat1), b = vec(lon2, lat2), angle = Math.max(1e-6, geoDistance([lon1, lat1], [lon2, lat2]));
  const n = Math.max(12, Math.min(64, Math.ceil(angle / 0.04))), lift = Math.min(0.24, angle * 0.17);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, s = Math.sin(angle), up = 1 + lift * 4 * t * (1 - t);
    const p = (Math.sin((1 - t) * angle) / s) * up, q = (Math.sin(t * angle) / s) * up;
    return [0, 1, 2].map((k) => a[k] * p + b[k] * q);
  });
}
const ARC_MS = 650; // so lange wachsen neue Flugbögen einmalig heraus

export class Globe {
  constructor(canvas, { onHover, onSelect }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHover = onHover;
    this.onSelect = onSelect;
    this.countries = {};
    this.model = { fill: () => null, badges: {}, marks: [], regions: [], labels: false, selected: null, theme: 'light' };
    this.rotation = [-14, -28];
    this.zoom = 1;
    this.inset = { left: 0, right: 0, top: 0, bottom: 0 };
    this.pointers = new Map();
    this.velocity = [0, 0];
    this.projection = geoOrthographic().clipAngle(90).precision(0.4);
    this.path = geoPath(this.projection, this.ctx);
    this.graticule = geoGraticule10();
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.stars = Array.from({ length: 240 }, () => [Math.random(), Math.random(), Math.random() ** 3 * 1.3 + 0.3, Math.random() * 0.6 + 0.15]);

    const on = (type, fn, opt) => canvas.addEventListener(type, fn, opt);
    on('pointerdown', this.down); on('pointermove', this.move); on('pointerup', this.up);
    on('pointercancel', this.cancel); on('pointerleave', () => this.setHover(null));
    on('wheel', this.wheel, { passive: false }); on('keydown', this.key);
    this.sprites = new Map(); // fertig gezeichnete Beschriftungen
    this.named = new Set(); // Beschriftungen im letzten Bild
    this.spots = new Map(); // Lage der Ländernamen im letzten Bild
    document.fonts?.addEventListener('loadingdone', () => { this.sprites.clear(); this.redraw(); });
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(canvas);
    this.resize();
  }

  setMap(topology, countries) {
    this.coarse = prepare(topology);
    this.countries = countries;
    this.byArea = Object.keys(countries).sort((a, b) => countries[b].area - countries[a].area);
    // Umrisse als Punkte im Raum, damit sich der sichtbare Teil eines Landes schnell bestimmen lässt
    this.outlines = {};
    for (const p of this.coarse) if (p.id) (this.outlines[p.id] ??= []).push({ at: unit(p.center), r: p.r, ring: p.geom.coordinates[0].map(unit) });
    this.redraw();
  }
  setDetail(topology) {
    this.fine = prepare(topology);
    // Kleinstaaten fehlen auf der groben Karte. Ergänzen, damit sie beim Drehen nicht verschwinden.
    const known = new Set(this.coarse.map((p) => p.id));
    this.coarse = this.coarse.concat(this.fine.filter((p) => p.id && !known.has(p.id)));
    this.redraw();
  }
  setModel(model) {
    const key = JSON.stringify((model.arcs ?? []).map((a) => [a.from, a.to]));
    if (key !== this.arcKey) {
      this.arcKey = key; this.arcStart = performance.now();
      this.curves = (model.arcs ?? []).map((a) => arcCurve(a.from, a.to));
    }
    this.model = model; this.redraw();
  }
  arcGrowth() {
    if (!this.curves?.length || this.reducedMotion.matches) return 1;
    return 1 - (1 - Math.min(1, Math.max(0, performance.now() - this.arcStart) / ARC_MS)) ** 3;
  }

  // Platz, den Bedienfelder am Rand belegen. Der Globus rückt weich in die freie Fläche.
  setInset(next) {
    const from = { ...this.inset };
    if (Object.keys(next).every((k) => next[k] === from[k])) return;
    if (!this.placed) { this.placed = true; this.inset = next; this.redraw(); return; }
    this.insetAnim = { t0: performance.now(), from, to: next };
    this.redraw();
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.sprites.clear();
    this.w = width; this.h = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redraw();
  }

  redraw() { this.dirty = true; this.frame ??= requestAnimationFrame(this.tick); }

  tick = (now) => {
    this.frame = null;
    if (!this.w) return;
    // Wachsen nur die Flugbögen oder rücken nur Namen nach, reicht das gemerkte Grundbild
    if (!this.dirty && this.base) { this.repaintTop(); this.growArcs(); return; }
    this.dirty = false;
    let moving = this.pointers.size > 0 && this.dragged;
    if (this.insetAnim) {
      const { t0, from, to } = this.insetAnim;
      const t = Math.max(0, Math.min(1, (now - t0) / (this.reducedMotion.matches ? 1 : 380))), e = 1 - (1 - t) ** 3;
      for (const k in to) this.inset[k] = from[k] + (to[k] - from[k]) * e;
      if (t < 1) moving = true; else this.insetAnim = null;
    }
    if (this.flight) {
      const a = this.flight, t = Math.max(0, Math.min(1, (now - a.t0) / a.ms)); // der Zeitstempel kann knapp vor t0 liegen
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      this.rotation = [a.r0[0] + (a.r1[0] - a.r0[0]) * e, a.r0[1] + (a.r1[1] - a.r0[1]) * e];
      this.zoom = a.z0 * (a.z1 / a.z0) ** e;
      if (t < 1) moving = true; else this.flight = null;
    } else if (!this.pointers.size && Math.hypot(...this.velocity) > 0.02) {
      this.rotate(...this.velocity);
      this.velocity = this.velocity.map((v) => v * 0.94);
      moving = true;
    }
    if (now - (this.wheelAt ?? -1e9) < 160) moving = true;
    this.draw(moving);
    if (moving) this.redraw(); else this.growArcs();
  };
  growArcs() { if (this.arcGrowth() < 1 || this.settling) this.frame ??= requestAnimationFrame(this.tick); }

  rotate(dLon, dLat) {
    this.rotation = [this.rotation[0] + dLon, Math.max(-88, Math.min(88, this.rotation[1] + dLat))];
  }
  layout() {
    const { left, right, top, bottom } = this.inset;
    const w = Math.max(120, this.w - left - right), h = Math.max(120, this.h - top - bottom);
    this.cx = left + w / 2; this.cy = top + h / 2;
    this.radius = Math.min(w, h) * 0.46 * this.zoom;
    this.projection.rotate([...this.rotation, 0]).scale(this.radius).translate([this.cx, this.cy]);
    this.center = [-this.rotation[0], -this.rotation[1]];
    // Sichtbarer Winkel: bei starkem Zoom deutlich kleiner als die halbe Kugel
    const reach = Math.hypot(Math.max(this.cx, this.w - this.cx), Math.max(this.cy, this.h - this.cy));
    this.horizon = reach >= this.radius ? Math.PI / 2 : Math.asin(reach / this.radius);
  }
  screen(ll) { return geoDistance(ll, this.center) < Math.PI / 2 - 0.03 ? this.projection(ll) : null; }
  isDot(id) { const c = this.countries[id]; return c && Math.sqrt(c.area) * this.radius < SMALL_PX && (!c.territory || this.zoom > 2.2); }

  draw(moving) {
    this.layout();
    const { ctx, path, cx, cy, radius: r, model, center, horizon } = this;
    const T = THEMES[model.theme], TAU = Math.PI * 2;
    const circle = () => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); };
    ctx.clearRect(0, 0, this.w, this.h);

    if (model.theme === 'dark') {
      ctx.fillStyle = '#DCE8FF';
      for (const [x, y, s, a] of this.stars) { ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(x * this.w, y * this.h, s, 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    const halo = ctx.createRadialGradient(cx, cy, r * 0.97, cx, cy, r * 1.2);
    halo.addColorStop(0, `rgba(${T.halo},${T.haloA})`);
    halo.addColorStop(0.35, `rgba(${T.halo},${T.haloA * 0.32})`);
    halo.addColorStop(1, `rgba(${T.halo},0)`);
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, r * 1.2, 0, TAU); ctx.fill();

    const sea = ctx.createRadialGradient(cx - r * 0.36, cy - r * 0.42, r * 0.05, cx, cy, r * 1.05);
    sea.addColorStop(0, T.ocean[0]); sea.addColorStop(0.5, T.ocean[1]); sea.addColorStop(1, T.ocean[2]);
    ctx.fillStyle = sea; circle(); ctx.fill();
    ctx.beginPath(); path(this.graticule); ctx.strokeStyle = T.grat; ctx.lineWidth = 0.7; ctx.stroke();

    // Jede Fläche nur einmal projizieren und die fertigen Pfade mehrfach verwenden
    const shape = (list) => { const p = new Path2D(); path.context(p); for (const x of list) path(x.geom); path.context(ctx); return p; };
    let polys = [];
    if (this.coarse) {
      const source = !moving && this.fine && r > 420 ? this.fine : this.coarse;
      polys = source.filter((p) => geoDistance(p.center, center) - p.r < horizon);
      const groups = new Map();
      for (const p of polys) {
        const color = (p.id && model.fill(p.id)) || T.land;
        if (!groups.has(color)) groups.set(color, []);
        groups.get(color).push(p);
      }
      const fills = [...groups].map(([color, list]) => [color, shape(list)]);
      const all = new Path2D();
      for (const [, p] of fills) all.addPath(p);

      ctx.lineJoin = 'round';
      ctx.strokeStyle = T.shallow; ctx.lineWidth = Math.min(11, Math.max(4, r * 0.022)); ctx.stroke(all); // heller Saum an den Küsten
      for (const [color, p] of fills) { ctx.fillStyle = color; ctx.fill(p); }
      ctx.strokeStyle = T.border; ctx.lineWidth = 0.7; ctx.stroke(all);
    }

    // Licht von links oben gibt der Kugel Tiefe
    const shade = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.4, r * 0.35, cx - r * 0.1, cy - r * 0.12, r * 1.18);
    shade.addColorStop(0, `rgba(${T.shade},0)`);
    shade.addColorStop(0.62, `rgba(${T.shade},${T.shadeA * 0.22})`);
    shade.addColorStop(1, `rgba(${T.shade},${T.shadeA})`);
    ctx.fillStyle = shade; circle(); ctx.fill();
    ctx.strokeStyle = T.rim; ctx.lineWidth = 1.2; circle(); ctx.stroke();

    // Grundbild merken, damit Überfahren mit der Maus nicht alles neu zeichnet
    this.shown = { polys, shape };
    this.base = null;
    if (!moving) {
      this.base = this.buffer ??= document.createElement('canvas');
      this.base.width = this.canvas.width; this.base.height = this.canvas.height;
      this.base.getContext('2d').drawImage(this.canvas, 0, 0);
    }
    this.drawTop(moving);
  }

  repaintTop() {
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.ctx.drawImage(this.base, 0, 0, this.w, this.h);
    this.drawTop(false);
  }

  // Hervorhebungen, Marker und Beschriftungen über dem Grundbild
  drawTop(moving) {
    const { ctx, model } = this, T = THEMES[model.theme], { polys, shape } = this.shown;
    const outline = (id) => shape(polys.filter((p) => p.id === id));
    if (this.hover && this.hover !== model.selected) { ctx.fillStyle = T.hover; ctx.fill(outline(this.hover)); }
    if (model.selected) {
      ctx.save();
      if (model.theme === 'dark') { ctx.shadowColor = '#DCE22A'; ctx.shadowBlur = 14; }
      ctx.strokeStyle = T.select; ctx.lineWidth = 2; ctx.stroke(outline(model.selected)); ctx.restore();
    }
    if (model.arcs?.length) this.drawArcs(moving);
    this.drawMarkers(T, moving);
  }

  drawArcs(moving) {
    const { ctx, model, cx, cy, radius: r } = this, grow = this.arcGrowth();
    const [lon, lat] = this.center.map((v) => v * DEG), sinA = Math.sin(lon), cosA = Math.cos(lon), sinB = Math.sin(lat), cosB = Math.cos(lat);
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    model.arcs.forEach((arc, i) => {
      const curve = this.curves[i], end = grow * (curve.length - 1), step = moving ? 2 : 1;
      ctx.beginPath();
      let pen = false;
      const add = ([x, y, z]) => {
        const side = y * cosA - x * sinA, front = x * cosA + y * sinA;
        const up = z * cosB - front * sinB, depth = z * sinB + front * cosB;
        if (depth < 0 && Math.hypot(side, up) < 1) { pen = false; return; } // hinter der Kugel
        if (pen) ctx.lineTo(cx + side * r, cy - up * r); else ctx.moveTo(cx + side * r, cy - up * r);
        pen = true;
      };
      for (let k = 0; k < end; k += step) add(curve[k]);
      const last = Math.floor(end), rest = end - last, p = curve[last], q = curve[Math.min(last + 1, curve.length - 1)];
      add(p.map((v, k) => v + (q[k] - v) * rest));
      ctx.globalAlpha = arc.faint ? 0.3 : 1;
      ctx.setLineDash(arc.dashed ? [2, 7] : []);
      if (!moving && !arc.faint) { ctx.strokeStyle = 'rgba(8,20,40,.35)'; ctx.lineWidth = (arc.width ?? 2) + 2; ctx.stroke(); }
      ctx.strokeStyle = arc.color; ctx.lineWidth = arc.width ?? 2; ctx.stroke();
    });
    ctx.restore();
  }

  drawMarkers(T, moving) {
    const { ctx, model } = this, TAU = Math.PI * 2;
    const dot = (x, y, s, fill, ring, width = 1.5) => {
      ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = ring; ctx.lineWidth = width; ctx.stroke();
    };
    const taken = [], later = [], named = new Set();
    const free = (box) => !taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    // Was schon zu sehen war, braucht etwas weniger Platz als ein neuer Name. So flackert nichts an der Grenze.
    const boxAt = (key, sprite, x, y, size) => {
      const pad = this.named.has(key) ? 0 : 4, w = sprite.half + pad, h = size * 0.62 + pad / 2;
      return [x - w, y - h, x + w, y + h];
    };
    const text = (key, str, x, y, size, weight, force) => {
      const sprite = this.sprite(str, size, weight, T), box = boxAt(key, sprite, x, y, size);
      if (!force && !free(box)) return false;
      taken.push(box); named.add(key);
      this.stamp(sprite, x, y, moving);
      return true;
    };
    // Über oder unter dem Punkt. Die zuletzt genutzte Seite geht vor, damit der Name nicht hin und her springt.
    const beside = (key, str, [x, y], up, down, size, force) => {
      const sides = [[`${key}+`, y - up], [`${key}-`, y + down]];
      if (this.named.has(sides[1][0])) sides.reverse();
      return sides.some(([k, at], i) => text(k, str, x, at, size, 700, force && i === 1));
    };

    for (const id in this.countries) {
      if (!this.isDot(id)) continue;
      const p = this.screen(this.countries[id].ll);
      if (!p) continue;
      const active = id === model.selected || id === this.hover;
      dot(p[0], p[1], active ? 5 : 3.2, model.fill(id) || T.land, active ? T.select : T.border, active ? 2 : 1);
    }
    const names = [];
    this.targets = []; // antippbare Städte und Treffer mit ihrer Bildposition
    // Städte erst ab etwas Zoom, sonst wird es zu voll. Rauten, damit sie nicht wie Kleinstaaten aussehen.
    for (const c of model.cities ?? []) {
      if (!c.always && this.zoom < 1.7) continue;
      const p = this.screen(c.ll);
      if (!p || p[0] < 0 || p[1] < 0 || p[0] > this.w || p[1] > this.h) continue;
      const s = c.chosen ? 8 : c.id === this.hover ? 6.5 : 5;
      ctx.beginPath(); ctx.moveTo(p[0], p[1] - s); ctx.lineTo(p[0] + s, p[1]); ctx.lineTo(p[0], p[1] + s); ctx.lineTo(p[0] - s, p[1]); ctx.closePath();
      ctx.fillStyle = c.chosen ? '#DCE22A' : c.color ?? T.city; ctx.fill();
      ctx.strokeStyle = c.chosen ? '#1A2310' : T.halo2; ctx.lineWidth = 1.5; ctx.stroke();
      this.targets.push({ id: c.id, p });
      if (c.chosen || c.id === this.hover || this.zoom > 3) later.push([c.id, c.name, p[0], p[1] - 14, c.chosen]);
    }
    for (const m of model.marks) {
      const p = this.screen(m.ll);
      if (!p) continue;
      dot(p[0], p[1], m.on ? 5 : 3.6, m.on ? T.sub : T.halo2, m.on ? T.halo2 : T.text, m.on ? 2 : 1);
      if (m.name) names.push([m.name, p[0], p[1] - 14]);
    }
    // Nummerierte Treffer, Platz 1 liegt obenauf. Ortsnamen kommen darüber, Ländernamen weichen aus.
    const pins = (model.pins ?? []).map((m) => ({ ...m, p: this.screen(m.ll) })).filter((m) => m.p).reverse();
    for (const { n, p } of pins) {
      dot(p[0], p[1], String(n).length > 2 ? 13 : 10, '#DCE22A', '#1A2310', 1.5);
      ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1A2310'; ctx.fillText(n, p[0], p[1] + 0.5);
    }
    for (const [name, x, y] of names) text(`m${name}`, name, x, y, 11, 700, false);
    for (const { p, id } of pins) { taken.push([p[0] - 11, p[1] - 11, p[0] + 11, p[1] + 11]); this.targets.push({ id, p }); }
    for (const { id, name, p } of [...pins].reverse()) if (name) beside(id, name, p, 21, 21, 12, false);
    for (const [id, name, x, y, force] of later) if (force) text(id, name, x, y, 11.5, 700, true);
    // Orte wie Start, Ziel und Zwischenstopps. Erst alle Punkte, dann die Namen über oder unter dem Punkt.
    const places = (model.places ?? []).map((o) => [o, this.screen(o.ll)]).filter(([, p]) => p);
    for (const [o, p] of [...places].reverse()) {
      dot(p[0], p[1], o.main ? 6.5 : 4, o.color, o.ring ?? '#fff', o.main ? 2.5 : 1.5);
    }
    for (const [o, p] of places) {
      const size = o.main ? 13 : 11.5, gap = o.main ? 17 : 13;
      if (o.label) beside(`o${o.label}`, o.label, p, gap, gap + 1, size, o.main);
    }
    for (const id in model.badges) {
      const c = this.countries[id], p = c && this.screen(c.ll);
      if (!p) continue;
      const list = model.badges[id];
      list.forEach((type, i) => this.badge(p[0] + (i - (list.length - 1) / 2) * 17, p[1], type));
      taken.push([p[0] - 10, p[1] - 9, p[0] + 10, p[1] + 9]);
    }
    for (const r of model.regions) {
      const p = this.screen(r.ll);
      if (p) text(`r${r.name}`, r.name.toUpperCase(), p[0], p[1], 10.5, 700, false);
    }
    this.settling = false;
    if (model.labels) this.drawNames({ T, moving, taken, free, boxAt, named, pinned: new Set(pins.map((m) => m.id)) });
    // Städtenamen weichen den Ländernamen, sonst verschwänden beim Hineinzoomen viele Länder auf einmal
    for (const [id, name, x, y, force] of later) if (!force) beside(id, name, [x, y + 14], 14, 14, 11.5, false);
    this.named = named;
  }

  // Ländernamen, große Länder zuerst. Sie bleiben beim Bewegen stehen und rücken in den sichtbaren Teil des Landes.
  drawNames({ T, moving, taken, free, boxAt, named, pinned }) {
    const { radius: r, model, inset } = this, project = projector(this.center, this.cx, this.cy, r), spots = new Map();
    const rect = [inset.left + 6, inset.top + 6, this.w - inset.right - 6, this.h - inset.bottom - 6];
    const now = performance.now(), ease = this.reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(100, now - (this.namesAt ?? 0)) / 90);
    this.namesAt = now;
    for (const id of this.byArea) {
      const c = this.countries[id], size = Math.sqrt(c.area) * r;
      if ((size < 17 && this.zoom <= 2.5) || pinned.has(id)) continue;
      const home = project(c.unit ??= unit(c.ll)), px = Math.round(Math.min(15.5, 10 + size / 40) * 2) / 2;
      let [x, y] = home, spot = null;
      if (size >= WIDE_PX) {
        const parts = (this.outlines[id] ?? []).map((o) => ({ ...o, p: project(o.at) }));
        const inside = parts.every(({ p, r: a }) => { const d = a * r; return p[2] > 0.5 && p[0] - d > rect[0] && p[0] + d < rect[2] && p[1] - d > rect[1] && p[1] + d < rect[3]; });
        if (!inside) {
          const near = parts.filter(({ p, r: a }) => { const d = a * r; return p[2] > -a && p[0] + d > rect[0] && p[0] - d < rect[2] && p[1] + d > rect[1] && p[1] - d < rect[3]; });
          spot = near.length ? visibleAnchor(parts.map((o) => o.ring.map(project)), home, rect) : null;
          if (!spot) continue;
          ({ x, y } = spot);
        }
      } else if (home[2] < 0.03 || x < 0 || y < 0 || x > this.w || y > this.h) continue;

      const sprite = this.sprite(c.name, px, 600, T), half = sprite.half + 2;
      if (size >= WIDE_PX) {
        if (spot?.shift > 0.5 && spot.area < half * 2 * px * (this.named.has(id) ? 1.2 : 1.8)) continue; // nur noch ein schmaler Rest
        x = Math.max(rect[0] + half, Math.min(rect[2] - half, x)); y = Math.max(rect[1] + px, Math.min(rect[3] - px, y));
      }
      if (model.badges[id]) y += 16; else y += 12 * Math.max(0, Math.min(1, (17 - size) / 10)); // unter Symbol oder Punkt
      // Ist der Platz belegt, rückt der Name in großen Ländern etwas nach unten oder oben
      const last = this.spots.get(id), steps = [0, 17, -17, 34, -34].filter((d) => Math.abs(d) <= size * 0.3);
      if (last && steps.includes(last.step)) steps.unshift(last.step);
      const step = steps.find((d) => free(boxAt(id, sprite, x, y + d, px)));
      if (step === undefined) continue;
      // Die Lage wird relativ zum Land gemerkt und gleitet zum neuen Platz
      const goal = [(x - home[0]) / r, (y + step - home[1]) / r], at = last ? goal.map((v, i) => last.at[i] + (v - last.at[i]) * ease) : goal;
      if (Math.hypot(goal[0] - at[0], goal[1] - at[1]) * r > 0.4) this.settling = true; else at.splice(0, 2, ...goal);
      spots.set(id, { at, step });
      x = home[0] + at[0] * r; y = home[1] + at[1] * r;
      taken.push(boxAt(id, sprite, x, y, px)); named.add(id);
      this.stamp(sprite, x, y, moving || this.settling);
    }
    this.spots = spots;
  }

  // Text mit Umrandung einmal zeichnen und als Bild merken. Das Umranden ist sonst der teuerste Teil.
  sprite(str, size, weight, T) {
    const key = `${T.text}|${weight}|${size}|${str}`;
    let hit = this.sprites.get(key);
    if (hit) return hit;
    if (this.sprites.size > 1500) this.sprites.clear();
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), font = `${weight} ${size}px ${NAME_FONT}`;
    ctx.font = font;
    const half = ctx.measureText(str).width / 2, w = Math.ceil(half) + 4, h = Math.ceil(size * 0.8) + 4;
    canvas.width = w * 2 * this.dpr; canvas.height = h * 2 * this.dpr;
    ctx.scale(this.dpr, this.dpr);
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = T.halo2; ctx.lineWidth = 2.4; ctx.globalAlpha = 0.8; ctx.strokeText(str, w, h);
    ctx.globalAlpha = 1; ctx.fillStyle = T.text; ctx.fillText(str, w, h);
    this.sprites.set(key, hit = { canvas, half, w, h });
    return hit;
  }
  // Im Stillstand auf ganze Bildpunkte, damit die Schrift scharf ist
  stamp({ canvas, w, h }, x, y, moving) {
    const snap = (v) => (moving ? v : Math.round(v * this.dpr) / this.dpr);
    this.ctx.drawImage(canvas, snap(x - w), snap(y - h), w * 2, h * 2);
  }

  badge(x, y, type) {
    const { ctx } = this;
    ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (type === 'hazard') {
      ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.fillStyle = '#C2620A'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath();
      for (const dy of [-1.8, 1.8]) { ctx.moveTo(-3.8, dy); ctx.quadraticCurveTo(-1.9, dy - 2, 0, dy); ctx.quadraticCurveTo(1.9, dy + 2, 3.8, dy); }
      ctx.lineWidth = 1.3; ctx.stroke();
    } else {
      const full = type === 'warn';
      ctx.beginPath(); ctx.moveTo(0, -8.5); ctx.lineTo(8.8, 6.6); ctx.lineTo(-8.8, 6.6); ctx.closePath();
      ctx.strokeStyle = full ? '#fff' : '#C8321F'; ctx.lineWidth = full ? 3 : 2; ctx.stroke();
      ctx.fillStyle = full ? '#C8321F' : '#fff'; ctx.fill();
      ctx.strokeStyle = full ? '#fff' : '#C8321F'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(0, 1.6); ctx.moveTo(0, 4.4); ctx.lineTo(0, 4.5); ctx.stroke();
    }
    ctx.restore();
  }

  hit(x, y, touch) {
    if (!this.coarse) return null;
    let best = null, dist = touch ? 17 : 10;
    for (const { id, p } of this.targets ?? []) {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (id && d <= dist) { dist = d; best = id; }
    }
    if (best) return best;
    for (const id in this.countries) {
      if (!this.isDot(id)) continue;
      const p = this.screen(this.countries[id].ll), d = p ? Math.hypot(p[0] - x, p[1] - y) : Infinity;
      if (d < dist) { dist = d; best = id; }
    }
    if (best) return best;
    if (Math.hypot(x - this.cx, y - this.cy) > this.radius) return null;
    const ll = this.projection.invert([x, y]);
    if (!ll || Number.isNaN(ll[0])) return null;
    return (this.fine ?? this.coarse).find((p) => p.id && geoDistance(p.center, ll) <= p.r + 1e-6 && geoContains(p.geom, ll))?.id ?? null;
  }

  setHover(id, x, y) {
    if (id !== this.hover) {
      this.hover = id;
      this.canvas.style.cursor = id ? 'pointer' : 'grab';
      if (this.base && !this.frame) {
        this.repaintTop();
      }
    }
    this.onHover(id, x, y);
  }

  local(e) { const b = this.canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
  down = (e) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.local(e));
    if (this.pointers.size === 1) { this.dragged = false; this.travel = 0; }
    else this.dragged = true;
    this.flight = null; this.velocity = [0, 0];
    this.setHover(null);
  };
  move = (e) => {
    const at = this.local(e), prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse') this.setHover(this.hit(...at), ...at);
      return;
    }
    const step = 1 / (this.radius * DEG);
    if (this.pointers.size === 1) {
      const dx = at[0] - prev[0], dy = at[1] - prev[1];
      this.travel += Math.hypot(dx, dy);
      if (!this.dragged && this.travel < (e.pointerType === 'mouse' ? 4 : 9)) return;
      this.dragged = true; this.canvas.style.cursor = 'grabbing';
      this.velocity = [dx * step, -dy * step]; this.movedAt = performance.now();
      this.rotate(...this.velocity);
    } else {
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(prev[0] - other[0], prev[1] - other[1]), after = Math.hypot(at[0] - other[0], at[1] - other[1]);
      this.rotate((at[0] - prev[0]) / 2 * step, -(at[1] - prev[1]) / 2 * step);
      if (before > 0) this.setZoom(this.zoom * after / before);
    }
    this.pointers.set(e.pointerId, at);
    this.redraw();
  };
  up = (e) => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pointers.size) { this.velocity = [0, 0]; return; }
    this.canvas.style.cursor = 'grab';
    if (!this.dragged) this.onSelect(this.hit(...this.local(e), e.pointerType !== 'mouse'));
    else if (performance.now() - (this.movedAt ?? 0) > 60 || this.reducedMotion.matches) this.velocity = [0, 0];
    this.redraw();
  };
  cancel = (e) => { this.pointers.delete(e.pointerId); this.velocity = [0, 0]; this.redraw(); };
  wheel = (e) => {
    e.preventDefault();
    this.flight = null; this.wheelAt = performance.now();
    this.setZoom(this.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.04 : e.ctrlKey ? 0.01 : 0.0014)));
    this.redraw();
  };
  key = (e) => {
    const d = 14 / this.zoom;
    const turn = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (turn) { e.preventDefault(); this.rotate(...turn); this.redraw(); }
    else if (e.key === '+' || e.key === '=') this.zoomBy(1.5);
    else if (e.key === '-') this.zoomBy(1 / 1.5);
  };

  setZoom(z) { this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z)); }
  flyTo([lon, lat], zoom = this.zoom, ms = 900) {
    const r0 = [...this.rotation], r1 = [-lon, -Math.max(-75, Math.min(75, lat))];
    r1[0] += Math.round((r0[0] - r1[0]) / 360) * 360;
    this.velocity = [0, 0];
    this.flight = { t0: performance.now(), ms: this.reducedMotion.matches ? 1 : ms, r0, r1, z0: this.zoom, z1: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)) };
    this.redraw();
  }
  zoomBy(f) { this.flyTo([-this.rotation[0], -this.rotation[1]], this.zoom * f, 320); }
  reset() { this.flyTo([14, 28], 1, 800); }
  // Zoomstufe, bei der ein Land gut erkennbar ist, ohne den Überblick zu verlieren
  showCountry(id) {
    const c = this.countries[id], fit = 0.34 / Math.sqrt(Math.max(c.area, 2e-5));
    this.flyTo(c.ll, Math.max(Math.min(this.zoom, fit * 2), Math.min(6, Math.max(1.15, fit))));
  }
}
