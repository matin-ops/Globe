import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { BUDGET, VISA, CONTINENTS, search, seasonFit, speedClass } from '../js/data.js';
import { statistics } from '../js/ui/mine.js';
import { convert } from '../scripts/update-warnings.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const { countries, meta } = read('countries.json');
const states = Object.values(countries).filter((c) => !c.territory);
const months = (list) => list.length > 0 && list.every((m) => Number.isInteger(m) && m >= 0 && m < 12) && new Set(list).size === list.length;

test('alle 197 Staaten haben vollständige Angaben', () => {
  assert.equal(states.length, 197);
  for (const c of states) {
    assert.ok(BUDGET[c.budget] && months(c.months) && meta.regions[c.region] && CONTINENTS.includes(c.cont), c.name);
    assert.ok(c.a2 === 'DE' || VISA[c.visa[0]], c.name);
    assert.ok(!c.temp || c.temp.length === 12, c.name);
  }
  for (const c of Object.values(countries)) {
    assert.ok(existsSync(new URL(`../assets/flags/${c.a2.toLowerCase()}.svg`, import.meta.url)), c.name);
    for (const r of [...(c.sub ?? []), ...(c.hazards ?? [])]) assert.ok(months(r.m), c.name);
  }
});

test('Karte und Länderliste passen zusammen', () => {
  for (const f of ['world.json', 'world-detail.json']) {
    const ids = new Set(read(f).objects.countries.geometries.map((g) => g.id).filter(Boolean));
    for (const id of ids) assert.ok(countries[id], `${f}: ${id}`);
    if (f === 'world.json') continue; // die grobe Karte lässt Kleinstaaten bewusst weg
    const missing = Object.entries(countries).filter(([id, c]) => !c.territory && !ids.has(id)).map(([, c]) => c.name);
    assert.deepEqual(missing, ['Tuvalu']); // zu klein für die Karte, erscheint als Punkt
  }
});

test('Suche findet deutsche, englische und umgangssprachliche Namen', () => {
  const first = (q) => search(countries, q)[0]?.c.name;
  assert.equal(first('Deutschland'), 'Deutschland');
  assert.equal(first('spain'), 'Spanien');
  assert.equal(first('osterreich'), 'Österreich');
  assert.equal(first('Holland'), 'Niederlande');
  assert.equal(first('usa'), 'Vereinigte Staaten');
  assert.equal(first('Malediven'), 'Malediven');
  assert.equal(first('Dubai'), 'Vereinigte Arabische Emirate');
  assert.equal(first('xyz'), undefined);
});

test('Reisezeit unterscheidet ganzes Land und einzelne Regionen', () => {
  assert.equal(seasonFit({ months: [1] }, 1), 2);
  assert.equal(seasonFit({ sub: [{ m: [1] }, { m: [2] }] }, 1), 1);
  assert.equal(seasonFit({ sub: [{ m: [1] }, { m: [1, 2] }] }, 1), 2);
  assert.equal(speedClass(20).word, 'Mäßig');
});

test('Statistik zählt Staaten, aber keine Gebiete', () => {
  const s = statistics(countries, { 724: { visited: true, wish: 'want' }, 304: { visited: true }, 392: { wish: 'no' } });
  assert.deepEqual([s.visited, s.want, s.no, s.open, s.continentsVisited], [1, 1, 1, 195, 1]);
});

test('Reisewarnungen: Stufen und leere Antwort', () => {
  const e = (a3, flags) => ({ iso3CountryCode: a3, lastModified: 1796831349, ...flags });
  const r = convert({ response: { lastModified: 1, 10: e('SAU', { warning: true }), 11: e('THA', { partialWarning: true }), 12: e('ESP', {}) } }, countries);
  assert.deepEqual([r[682], r[764][0], r[724][0]], [[2, '10', '2026-12-09'], 1, 0]);
  assert.deepEqual(convert({}, countries), {});
});
