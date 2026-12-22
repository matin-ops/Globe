import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INTERESTS, checkStay, cleanFinder, highlight, makePeriod, parseStay, rank, reason, seasonMatch } from '../js/finder.js';
import { Store } from '../js/store.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const { countries } = read('countries.json'), profiles = read('profiles.json'), warnings = read('warnings.json');
const december = new Date(2026, 11, 22);

test('Zeitraum: Monate, Tage und Jahreswechsel', () => {
  const p = makePeriod(0, 2, december);
  assert.deepEqual([p.months, p.days, p.label], [[0, 1, 2], 90, 'Januar bis März 2027']);
  const over = makePeriod(10, 1, new Date(2026, 5, 1));
  assert.deepEqual([over.months, over.days, over.label], [[10, 11, 0, 1], 120, 'November 2026 bis Februar 2027']);
  assert.equal(makePeriod(11, 11, december).label, 'Dezember 2026'); // der laufende Monat zählt noch
  assert.equal(makePeriod(1, 1, new Date(2027, 5, 1)).days, 29); // Schaltjahr 2028
  assert.equal(makePeriod(3, 2, december).months.length, 12);
});

test('Aufenthaltsdauer wird aus allen Schreibweisen gelesen', () => {
  assert.deepEqual(parseStay('90 Tage'), { days: 90 });
  assert.deepEqual(parseStay('1 Monat'), { months: 1 });
  assert.deepEqual(parseStay('14 Tage / 30 Tage'), { days: 14 });
  assert.deepEqual(parseStay('90 Tage / 3 Monate'), { days: 90 });
  assert.equal(parseStay(undefined), null);
  for (const c of Object.values(countries)) if (c.visa?.[1]) assert.ok(parseStay(c.visa[1]), c.name);
});

test('Aufenthaltsdauer wird taggenau mit dem Zeitraum verglichen', () => {
  const quarter = makePeriod(0, 2, december), summer = makePeriod(6, 8, december);
  const status = (visa, p) => checkStay({ visa }, p).status;
  assert.equal(status(['free', '90 Tage'], quarter), 'ok'); // genau 90 Tage
  assert.equal(status(['free', '90 Tage'], summer), 'close'); // 92 Tage, zwei fehlen
  assert.equal(status(['free', '60 Tage'], quarter), 'short');
  assert.equal(status(['free', '3 Monate'], summer), 'ok');
  assert.equal(status(['eu'], makePeriod(0, 11, december)), 'ok');
  assert.equal(status(['visa'], quarter), 'unknown');
  assert.match(checkStay({ visa: ['free', '60 Tage'] }, quarter).text, /60 Tage erlaubt, 90 geplant/);
});

test('bei Ländern mit Regionen zählt die beste und wird genannt', () => {
  const p = makePeriod(0, 2, december);
  const c = { sub: [{ n: 'Nord', m: [0] }, { n: 'Süd', m: [0, 1, 2] }, { n: 'West', m: [6] }] };
  assert.deepEqual([seasonMatch(c, p).hits, seasonMatch(c, p).regions.map((r) => r.n)], [3, ['Süd']]);
  assert.deepEqual(seasonMatch({ sub: [{ n: 'West', m: [6] }] }, p), { hits: 0, regions: [] });
});

const base = { a2: 'XX', budget: 0, months: [0, 1, 2], speed: 250, visa: ['free', '90 Tage'] };
const run = (list, settings = {}, extra = {}) => rank({
  countries: Object.fromEntries(Object.entries(list).map(([id, c]) => [id, { name: id, ...base, ...c }])),
  profiles: {}, warnings: { countries: {} }, entries: {}, period: makePeriod(0, 2, december), settings: { ...cleanFinder(), ...settings }, ...extra,
});

test('Rangliste: Ausschlüsse und Teilwarnung', () => {
  const list = { gut: {}, teil: {}, warnung: {}, nein: {}, gebiet: { territory: true }, heimat: { a2: 'DE' }, kurz: { visa: ['free', '30 Tage'] } };
  const extra = { warnings: { countries: { teil: [1], warnung: [2] } }, entries: { nein: { wish: 'no' } } };
  const all = run(list, {}, extra);
  assert.deepEqual(all.items.map((x) => x.id), ['gut', 'kurz', 'teil']);
  assert.deepEqual([all.out.warned, all.out.no, all.items[2].level], [['warnung'], ['nein'], 1]);
  assert.deepEqual(run(list, { enough: true }, extra).items.map((x) => x.id), ['gut', 'teil']);
});

test('Gewichte verändern die Reihenfolge, 0 schaltet ein Kriterium ab', () => {
  const list = { billig: { speed: 12 }, schnell: { budget: 2 } };
  const only = (key) => run(list, { weights: { cost: 0, weather: 0, internet: 0, safety: 0, interests: 0, flight: 0, [key]: 4 } }).items;
  assert.equal(only('cost')[0].id, 'billig');
  assert.equal(only('internet')[0].id, 'schnell');
  assert.equal(only('cost')[1].score, 0);
  assert.equal(only('flight')[0].score, 0); // alles egal: kein Absturz
});

test('Interessen zählen nur, wenn welche gewählt sind', () => {
  const extra = { profiles: { a: { has: { strand: 2 } }, b: { has: { strand: 1 } } } };
  assert.ok(!run({ a: {}, b: {} }, {}, extra).items[0].parts.some((p) => p.id === 'interests'));
  const items = run({ b: {}, a: {} }, { interests: ['strand'] }, extra).items;
  assert.equal(items[0].id, 'a');
  assert.match(reason({ parts: items[0].parts.filter((p) => p.id === 'interests') }), /Bietet Strand/);
});

test('Erreichbarkeit per Flug zählt erst mit, wenn Etappe 3 Werte liefert', () => {
  assert.ok(!run({ a: {} }).items[0].parts.some((p) => p.id === 'flight'));
  const items = run({ a: {}, b: {} }, {}, { flights: { b: { value: 1, text: 'Direktflug', short: 'direkt' }, a: { value: 0, text: '', short: '' } } }).items;
  assert.deepEqual([items[0].id, items[0].parts.at(-1).id], ['b', 'flight']);
});

test('echte Daten: keine Reisewarnung in der Liste, Punkte gültig, Treffer auf dem Globus', () => {
  const { items, out } = rank({ countries, profiles, warnings, entries: {}, period: makePeriod(0, 2, december), settings: cleanFinder({ interests: ['strand'] }) });
  assert.equal(items.length + out.warned.length, 196);
  for (const x of items) assert.ok(x.score >= 0 && x.score <= 100 && reason(x).length > 5, x.c.name);
  const model = highlight({ theme: 'light' }, items);
  assert.deepEqual(model.pins.map((p) => p.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.notEqual(model.fill(items[0].id), model.fill(out.warned[0]));
});

test('Profile: jedes Land hat vollständige, gültige Angaben', () => {
  for (const [id, c] of Object.entries(countries)) if (!c.territory) assert.ok(profiles[id], c.name);
  for (const [id, p] of Object.entries(profiles)) {
    assert.ok(countries[id] && p.city && p.top && /^[A-Z]{3}$/.test(p.cur) && p.plug.every((t) => /^[A-N]$/.test(t)), id);
    assert.ok(Math.abs(p.at[0]) <= 180 && Math.abs(p.at[1]) <= 90, id);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('de', { timeZone: p.tz }), p.city);
    for (const [k, v] of Object.entries(p.has)) assert.ok(INTERESTS[k] && (v === 1 || v === 2), `${p.city} ${k}`);
    assert.ok(!p.sos || (p.sos[0] && p.sos.every((n) => /^\d*$/.test(n))), p.city);
  }
});

test('Einstellungen werden geprüft, gespeichert, exportiert und importiert', () => {
  const memory = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
  const bad = cleanFinder({ from: 99, to: 2, weights: { cost: 77, weather: 4 }, interests: ['strand', 'quatsch'], enough: 'ja' });
  assert.deepEqual([bad.from, bad.to, bad.weights.cost, bad.weights.weather, bad.interests, bad.enough], [null, null, 3, 4, ['strand'], false]);
  const storage = memory(), phone = new Store(storage), laptop = new Store(memory());
  phone.setFinder({ from: 10, to: 1, interests: ['berge'] });
  assert.equal(new Store(storage).finder.from, 10);
  laptop.update('620', { wish: 'want' });
  laptop.importBackup(phone.exportBackup());
  assert.deepEqual([laptop.finder.from, laptop.finder.interests, laptop.get('620').wish], [10, ['berge'], 'want']);
  laptop.importBackup('{"app":"mein-globus","profiles":{"ich":{"countries":{}}}}'); // Sicherung aus Etappe 1
  assert.equal(laptop.finder.from, 10);
});
