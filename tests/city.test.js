import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comfort, goodMonths, isCity } from '../js/city.js';
import { search } from '../js/data.js';
import { cleanFinder, highlight, makePeriod, rank } from '../js/finder.js';
import { buildNet, cityFlightRatings, compact, findPlace } from '../js/flights.js';
import { monthRanges } from '../js/ui/city.js';
import { Store } from '../js/store.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const { countries } = read('countries.json'), profiles = read('profiles.json'), { cities } = read('cities.json');
const none = { countries: {} }, winter = makePeriod(0, 2, new Date(2026, 11, 1));
const memory = (init = {}) => { const m = { ...init }; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

test('alle Städte haben vollständige Angaben und liegen bei ihrem Land', () => {
  assert.ok(Object.keys(cities).length >= 100);
  for (const [id, x] of Object.entries(cities)) {
    assert.ok(isCity(id) && countries[x.c] && profiles[x.c], id);
    assert.ok(x.hi.length === 12 && x.rain.length === 12 && x.rain.every((r) => r >= 0), id);
    assert.ok(x.fixed > 0 && x.mobile > 0 && x.cost >= 500 && [1, 2, 3].includes(x.scene) && x.areas && x.top, id);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: x.tz }), id);
    assert.ok(x.iata.every((code) => /^[A-Z]{3}$/.test(code)), id);
  }
});

test('gute Monate entsprechen dem bekannten Klima', () => {
  const good = (id) => goodMonths(cities[id]);
  assert.equal(good('las-palmas').length, 12);
  assert.ok(good('dubai').includes(0) && !good('dubai').includes(6));
  assert.ok(good('lisbon').includes(5) && !good('lisbon').includes(0));
  assert.ok(good('chiang-mai').includes(11) && !good('chiang-mai').includes(2)); // Rauchsaison
  assert.ok(comfort(cities.tallinn, 0) === 0);
});

test('Monate werden zusammengefasst, auch über den Jahreswechsel', () => {
  assert.equal(monthRanges([0, 1, 5, 11]), 'Jun, Dec–Feb');
  assert.equal(monthRanges([...Array(12).keys()]), 'All year');
});

test('Rangliste für Städte: Visum, Warnung und „Not interested“ gelten vom Land', () => {
  const run = (over = {}) => rank({ countries, profiles, cities, warnings: none, entries: {}, period: winter, settings: cleanFinder({}), ...over });
  const { items } = run();
  assert.equal(items.length, Object.keys(cities).length);
  assert.ok(items[0].parts.some((p) => p.id === 'scene') && items[0].score >= items.at(-1).score);
  assert.match(items.find((x) => x.id === 'da-nang').stay.text, /45 days/);
  assert.ok(!run({ warnings: { countries: { 764: [2] } } }).items.some((x) => x.city.c === '764'));
  assert.ok(!run({ entries: { 764: { wish: 'no' } } }).items.some((x) => x.city.c === '764'));
  assert.ok(!run({ entries: { bangkok: { wish: 'no' } } }).items.some((x) => x.id === 'bangkok'));
  // Hinweise mit Ortsangabe („Floods (south)“) dürfen nicht an jeder Stadt stehen
  assert.ok(items.every((x) => x.hazards.every((h) => !h.l.includes('(') || x.city.hazards?.includes(h))));
  const map = highlight({ theme: 'light', cities: [{ id: items[0].id }] }, items);
  assert.deepEqual([map.pins[0].name, map.cities.length], [items[0].name, 0]);
  const land = rank({ countries, profiles, warnings: none, entries: {}, period: winter, settings: cleanFinder({}) }).items;
  assert.ok(land.every((x) => !x.city && !x.parts.some((p) => p.id === 'scene')));
});

test('Flugzeit zählt pro Stadt, nicht pro Land', () => {
  const airport = (cc, lon, routes) => ({ city_name: cc + lon, country_code: cc, latitude: '0', longitude: String(lon), name: 'x', routes: routes.map(([iata, min]) => ({ iata, min, carriers: [{ iata: 'XX', name: 'X' }] })) });
  const net = buildNet(compact({ AAA: airport('DE', 0, [['BBB', 120]]), BBB: airport('ES', 12, [['CCC', 120]]), CCC: airport('ES', 24, []) }));
  const r = cityFlightRatings(net, findPlace(net, 'AAA'), { a: { iata: ['AAA'] }, b: { iata: ['BBB'] }, c: { iata: ['CCC', 'ZZZ'] }, d: { iata: ['ZZZ'] }, e: { iata: [] } }, () => false);
  assert.equal(r.a.short, 'Already there');
  assert.match(r.b.text, /direct/);
  assert.match(r.c.text, /one stop/);
  assert.deepEqual([r.d, r.e], [undefined, undefined]);
});

test('Suche findet Städte, deutsche Namen und Städte eines Landes', () => {
  const find = (q) => search(countries, q, { cities }).map((x) => x.id);
  assert.equal(find('Lissabon')[0], 'lisbon');
  assert.equal(find('chiang')[0], 'chiang-mai');
  assert.equal(find('uk')[0], '826');
  const thai = find('thailand');
  assert.equal(thai[0], '764');
  assert.ok(thai.includes('bangkok'));
});

test('Städte werden gespeichert, exportiert und zählen für ihr Land', () => {
  const store = new Store(memory()), other = new Store(memory());
  store.update('lisbon', { visited: true }, '620');
  store.update('da-nang', { wish: 'want' });
  assert.equal(store.get('620').visited, true);
  other.importBackup(store.exportBackup());
  assert.deepEqual([other.get('lisbon').visited, other.get('da-nang').wish, other.countries.lisbon], [true, 'want', undefined]);
  assert.equal(new Store(memory({ 'globus-v2': '{"profiles":{"ich":{"countries":{"764":{"wish":"want"}}}}}' })).get('764').wish, 'want'); // Stand ohne Städte
});
