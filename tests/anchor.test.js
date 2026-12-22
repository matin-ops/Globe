import test from 'node:test';
import assert from 'node:assert/strict';
import { projector, unit, visibleAnchor } from '../js/anchor.js';

const box = (l, t, r, b) => [[l, t], [r, t], [r, b], [l, b]];
const rect = [0, 0, 100, 100];

test('Name bleibt am üblichen Platz, solange das Land ganz zu sehen ist', () => {
  assert.deepEqual(visibleAnchor([box(10, 10, 50, 50)], [20, 30, 1], rect), { x: 20, y: 30, area: 1600, shift: 0 });
});

test('Name rückt in den sichtbaren Teil und fehlt, wenn nichts zu sehen ist', () => {
  const a = visibleAnchor([box(60, 20, 260, 60)], [160, 40, 1], rect);
  assert.deepEqual([a.x, a.y, a.shift], [80, 40, 1]);
  assert.equal(visibleAnchor([box(160, 20, 260, 60)], [200, 40, 1], rect), null);
});

test('Beim Verschieben wandert der Name ohne Sprung', () => {
  let last = null;
  for (let x = 0; x <= 90; x += 1) {
    const a = visibleAnchor([box(x, 20, x + 80, 60)], [x + 40, 40, 1], rect);
    if (last) assert.ok(Math.abs(a.x - last) < 3, `Sprung bei ${x}`);
    last = a.x;
  }
});

test('Bei gebogenen Ländern liegt der Name im Land', () => {
  const u = [[-50, 0], [90, 0], [90, 90], [70, 90], [70, 20], [-50, 20]]; // Winkel, Mitte liegt außerhalb
  const { x, y } = visibleAnchor([u], [-40, 80, 1], rect);
  assert.ok(y <= 20 || x >= 70);
});

test('Punkte hinter der Kugel landen auf dem Rand', () => {
  const at = projector([0, 0], 0, 0, 10);
  assert.deepEqual(at(unit([0, 0])).map((v) => Math.round(v)), [0, 0, 1]);
  const [x, y, depth] = at(unit([120, 0]));
  assert.ok(depth < 0 && Math.abs(Math.hypot(x, y) - 10) < 1e-9);
});
