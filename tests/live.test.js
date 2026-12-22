import test from 'node:test';
import assert from 'node:assert/strict';
import { cached, loadHolidays, localTime, nextHolidays, parseWeather, plugAdvice, weatherText } from '../js/live.js';

const memory = () => { const m = {}; return { get: (k) => m[k] ?? null, set: (k, v) => { m[k] = v; } }; };

test('Zwischenspeicher: frisch nutzen, neu laden, bei Ausfall alten Stand zeigen', async () => {
  const store = memory(); let calls = 0;
  const load = async () => ++calls;
  const fail = async () => { throw new Error('offline'); };
  assert.equal((await cached('a', 10, 100, load, store, 0)).data, 1);
  assert.equal((await cached('a', 10, 100, load, store, 5)).data, 1);
  assert.equal((await cached('a', 10, 100, load, store, 20)).data, 2);
  const old = await cached('a', 10, 100, fail, store, 50);
  assert.deepEqual([old.data, old.stale], [2, true]);
  await assert.rejects(cached('a', 10, 100, fail, store, 500));
  await assert.rejects(cached('b', 10, 100, fail, store, 0));
});

test('Feiertage: nur kommende, doppelte zusammengefasst, regionale erkennbar', () => {
  const rows = [['2027-01-01', 'New Year’s Day', true], ['2027-03-01', 'Region A', false], ['2027-03-26', 'Good Friday', false], ['2027-03-26', 'Good Friday', true], ['2026-12-01', 'Old', true]];
  assert.deepEqual(nextHolidays(rows, '2026-12-22').map((h) => [h.name, h.regional]), [['New Year’s Day', false], ['Region A', true], ['Good Friday', false]]);
});

test('Feiertagsnamen: englisch aus der Quelle, alte deutsche Einträge im Speicher bleiben außen vor', async (t) => {
  const now = new Date(2027, 0, 1), box = { 'globus-cache-v1:holidays:ES:2027': JSON.stringify({ at: Date.now(), data: [['2027-01-01', 'Neujahr', true]] }) };
  globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } };
  const { fetch } = globalThis;
  t.after(() => { delete globalThis.localStorage; globalThis.fetch = fetch; });
  const row = (date, name, localName) => ({ date, name, localName, global: true, types: ['Public'] });
  globalThis.fetch = async (url) => Response.json(url.includes('/2027/') ? [row('2027-01-01', "New Year's Day", 'Año Nuevo'), row('2027-10-09', 'Hangul Day', '한글날')] : []);
  assert.deepEqual((await loadHolidays('ES', now)).map((h) => h.name), ["New Year's Day", 'Hangul Day']);
});

test('Uhrzeit und Unterschied zu Deutschland, auch halbe Stunden und Sommerzeit', () => {
  const winter = new Date('2027-01-15T12:00:00Z'), summer = new Date('2027-07-15T12:00:00Z');
  assert.deepEqual([localTime('Asia/Bangkok', winter).clock, localTime('Asia/Bangkok', winter).text], ['19:00', '6h ahead of Germany']);
  assert.equal(localTime('Asia/Bangkok', summer).diff, 300);
  assert.equal(localTime('Asia/Kolkata', winter).text, '4h 30m ahead of Germany');
  assert.equal(localTime('America/New_York', winter).text, '6h behind Germany');
  assert.equal(localTime('Europe/Madrid', winter).text, 'Same time as in Germany');
});

test('Stecker und Wetter', () => {
  assert.equal(plugAdvice(['C', 'F']), 'German plugs fit.');
  assert.match(plugAdvice(['A', 'B', 'C']), /Europlugs/);
  assert.equal(plugAdvice(['G']), 'You need an adapter.');
  assert.deepEqual([0, 45, 61, 81, 95].map((c) => weatherText(c).label), ['Clear', 'Fog', 'Rain', 'Rain showers', 'Thunderstorm']);
  assert.throws(() => parseWeather({ error: true }));
  const w = parseWeather({ current: { temperature_2m: 30.6, weather_code: 2 }, daily: { time: ['2027-01-01'], temperature_2m_max: [33.4], temperature_2m_min: [24.5], weather_code: [1] } });
  assert.deepEqual([w.temp, w.days[0].max, w.days[0].min], [31, 33, 25]);
});
