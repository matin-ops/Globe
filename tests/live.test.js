import test from 'node:test';
import assert from 'node:assert/strict';
import { cached, holidayName, localTime, nextHolidays, parseWeather, plugAdvice, weatherText } from '../js/live.js';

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
  const rows = [['2027-01-01', 'Neujahr', true], ['2027-03-01', 'Region A', false], ['2027-03-26', 'Karfreitag', false], ['2027-03-26', 'Karfreitag', true], ['2026-12-01', 'Alt', true]];
  assert.deepEqual(nextHolidays(rows, '2026-12-22').map((h) => [h.name, h.regional]), [['Neujahr', false], ['Region A', true], ['Karfreitag', false]]);
});

test('Feiertagsnamen: deutsch, sonst örtlich, bei fremder Schrift englisch', () => {
  assert.equal(holidayName({ name: "New Year's Day", localName: 'Año Nuevo' }), 'Neujahr');
  assert.equal(holidayName({ name: 'Day of Andalucía', localName: 'Día de Andalucía' }), 'Día de Andalucía');
  assert.equal(holidayName({ name: 'Hangul Day', localName: '한글날' }), 'Hangul Day');
});

test('Uhrzeit und Unterschied zu Deutschland, auch halbe Stunden und Sommerzeit', () => {
  const winter = new Date('2027-01-15T12:00:00Z'), summer = new Date('2027-07-15T12:00:00Z');
  assert.deepEqual([localTime('Asia/Bangkok', winter).clock, localTime('Asia/Bangkok', winter).text], ['19:00', '6 Std. vor Deutschland']);
  assert.equal(localTime('Asia/Bangkok', summer).diff, 300);
  assert.equal(localTime('Asia/Kolkata', winter).text, '4:30 Std. vor Deutschland');
  assert.equal(localTime('America/New_York', winter).text, '6 Std. hinter Deutschland');
  assert.equal(localTime('Europe/Madrid', winter).text, 'Gleiche Zeit wie in Deutschland');
});

test('Stecker und Wetter', () => {
  assert.equal(plugAdvice(['C', 'F']), 'Deutsche Stecker passen.');
  assert.match(plugAdvice(['A', 'B', 'C']), /Eurostecker/);
  assert.equal(plugAdvice(['G']), 'Du brauchst einen Adapter.');
  assert.deepEqual([0, 45, 61, 81, 95].map((c) => weatherText(c).label), ['Klar', 'Nebel', 'Regen', 'Regenschauer', 'Gewitter']);
  assert.throws(() => parseWeather({ error: true }));
  const w = parseWeather({ current: { temperature_2m: 30.6, weather_code: 2 }, daily: { time: ['2027-01-01'], temperature_2m_max: [33.4], temperature_2m_min: [24.5], weather_code: [1] } });
  assert.deepEqual([w.temp, w.days[0].max, w.days[0].min], [31, 33, 25]);
});
