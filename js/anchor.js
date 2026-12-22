// Sucht den Platz für einen Ländernamen im sichtbaren Teil des Landes. Reine Geometrie ohne Canvas.
const DEG = Math.PI / 180;
export const unit = ([lon, lat]) => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)];

// Orthografische Projektion. Punkte hinter der Kugel landen auf ihrem Rand, damit Umrisse geschlossen bleiben.
export function projector([lon, lat], cx, cy, r) {
  const sinA = Math.sin(lon * DEG), cosA = Math.cos(lon * DEG), sinB = Math.sin(lat * DEG), cosB = Math.cos(lat * DEG);
  return ([x, y, z]) => {
    const front = x * cosA + y * sinA, depth = z * sinB + front * cosB;
    let side = y * cosA - x * sinA, up = z * cosB - front * sinB;
    if (depth < 0) { const k = 1 / (Math.hypot(side, up) || 1); side *= k; up *= k; }
    return [cx + side * r, cy - up * r, depth];
  };
}

function areaAndCentre(points) {
  let sum = 0, x = 0, y = 0;
  const [ox, oy] = points[0] ?? [0, 0];
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const ax = points[j][0] - ox, ay = points[j][1] - oy, bx = points[i][0] - ox, by = points[i][1] - oy, f = ax * by - bx * ay;
    sum += f; x += (ax + bx) * f; y += (ay + by) * f;
  }
  return { area: Math.abs(sum) / 2, x: ox + (sum ? x / (3 * sum) : 0), y: oy + (sum ? y / (3 * sum) : 0) };
}

// Schneidet einen Umriss auf das Rechteck zu, eine Kante nach der anderen (Sutherland-Hodgman)
function clip(points, [left, top, right, bottom]) {
  for (const [axis, limit, sign] of [[0, left, 1], [0, right, -1], [1, top, 1], [1, bottom, -1]]) {
    const out = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j], b = points[i], da = (a[axis] - limit) * sign, db = (b[axis] - limit) * sign;
      if ((da < 0) !== (db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      if (db >= 0) out.push(b);
    }
    points = out;
  }
  return points;
}

// Abschnitte einer waagerechten Linie, die im Umriss liegen
function runs(points, y) {
  const xs = [];
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
  }
  xs.sort((a, b) => a - b);
  return Array.from({ length: xs.length >> 1 }, (_, i) => [xs[i * 2], xs[i * 2 + 1]]);
}

const smooth = (t) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };

// rings: projizierte Umrisse des Landes, home: [x, y, Tiefe] des üblichen Platzes, rect: freie Fläche.
// Je mehr vom Land verdeckt ist, desto weiter rückt der Name zur Mitte des sichtbaren Teils. So springt er nicht.
// null = nichts zu sehen. area ist die sichtbare Fläche in Pixeln, shift sagt, wie weit der Name vom üblichen Platz abrückt (0 bis 1).
export function visibleAnchor(rings, home, rect) {
  let total = 0, seen = 0, best = null;
  for (const ring of rings) {
    total += areaAndCentre(ring).area;
    const points = clip(ring, rect);
    if (points.length < 3) continue;
    const part = areaAndCentre(points);
    seen += part.area;
    if (!best || part.area > best.area) best = { ...part, points };
  }
  if (!best || best.area < 1) return null;
  const shift = smooth(Math.max((1 - seen / total) / 0.5, (0.35 - home[2]) / 0.25));
  let x = home[0] + (best.x - home[0]) * shift, y = home[1] + (best.y - home[1]) * shift;
  if (shift > 0 && !runs(best.points, y).some(([a, b]) => x >= a && x <= b)) {
    // Bei gebogenen Ländern liegt die Mitte daneben: breiteste Stelle nehmen
    const ys = best.points.map((p) => p[1]), low = Math.min(...ys), high = Math.max(...ys);
    let wide = 0;
    for (let i = 1; i < 10; i++) {
      const row = low + ((high - low) * i) / 10;
      for (const [a, b] of runs(best.points, row)) if (b - a > wide) { wide = b - a; x = (a + b) / 2; y = row; }
    }
  }
  return { x, y, area: best.area, shift };
}
