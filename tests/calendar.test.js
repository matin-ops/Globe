import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, toDay, toIso } from '../js/trip.js';
import { deadlines, fold, passportCheck, tripCalendar } from '../js/calendar.js';
import { Store } from '../js/store.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const { countries } = read('countries.json'), { cities } = read('cities.json');
const plan = (...stops) => analyse(stops.map(([place, from, to]) => ({ place, from, to })), { countries, cities, warnings: { countries: {} } });
const now = new Date('2026-12-24T12:00:00Z');
const file = (trip, passport = null) => tripCalendar({ ...trip, passport, visaDate: '2026-02-17' }, now);
const event = (text, uid) => text.replace(/\r\n /g, '').split('BEGIN:VEVENT').find((e) => e.includes(`UID:${uid}@`));

test('letzter erlaubter Tag zählt ab dem Anreisetag', () => {
  const [d] = deadlines(plan(['chiang-mai', '2027-01-10', '2027-02-20']).countries);
  assert.equal(d.limit, 30);
  assert.equal(toIso(d.last), '2027-02-08');
  const e = event(file(plan(['chiang-mai', '2027-01-10', '2027-02-20'])).text, 'limit-764-1');
  assert.match(e, /DTSTART;VALUE=DATE:20270208\r\nDTEND;VALUE=DATE:20270209/);
  assert.match(e, /12 days longer/);
});

test('bei 90 Tagen zählen frühere Besuche der letzten 180 Tage vorsichtshalber mit', () => {
  const list = deadlines(plan(['istanbul', '2027-01-01', '2027-03-01'], ['tbilisi', '2027-03-01', '2027-04-01'], ['istanbul', '2027-04-01', '2027-06-01']).countries).filter((d) => d.id === '792');
  assert.equal(list[0].last - list[0].start + 1, 90);
  // 60 Tage im ersten Besuch, also bleiben 30, bevor alte Tage herausfallen
  assert.equal(toIso(list[1].last), '2027-04-30');
  assert.ok(list[1].shared);
  // Jeder Tag bis zur Frist hält die Regel ein, geprüft durch Nachzählen
  const used = [...Array(60).keys()].map((i) => toDay('2027-01-01') + i);
  for (let day = list[1].start; day <= list[1].last; day++) used.push(day);
  for (const day of used) assert.ok(used.filter((x) => x > day - 180 && x <= day).length <= 90);
});

test('nach langer Pause ist der volle Zeitraum wieder frei', () => {
  const list = deadlines(plan(['istanbul', '2027-01-01', '2027-02-01'], ['istanbul', '2028-01-01', '2028-02-01']).countries);
  assert.equal(list[1].last - list[1].start + 1, 90);
  assert.equal(list[1].shared, false);
});

test('ohne Begrenzung in der EU gibt es keine Frist', () => {
  assert.deepEqual(deadlines(plan(['lisbon', '2027-01-01', '2027-12-01']).countries), []);
  assert.doesNotMatch(file(plan(['lisbon', '2027-01-01', '2027-12-01'])).text, /limit-/);
});

test('Reisetage: direkter Anschluss ein Termin, Lücke zwei Termine', () => {
  const joined = file(plan(['lisbon', '2027-01-01', '2027-02-01'], ['porto', '2027-02-01', '2027-03-01'])).text;
  assert.match(event(joined, 'arrive-porto-1'), /SUMMARY:Travel from Lisbon to Porto/);
  assert.equal(event(joined, 'leave-lisbon-1'), undefined);
  assert.ok(event(joined, 'leave-porto-1'));
  const gap = file(plan(['lisbon', '2027-01-01', '2027-02-01'], ['porto', '2027-02-05', '2027-03-01'])).text;
  assert.ok(event(gap, 'leave-lisbon-1'));
  assert.match(event(gap, 'arrive-porto-1'), /SUMMARY:Arrive in Porto/);
});

test('Datei hält das Format ein, Vergangenes fehlt, Kennungen sind eindeutig', () => {
  const { text, count } = file(plan(['lisbon', '2026-01-01', '2026-02-01'], ['sao-paulo', '2027-02-01', '2027-06-01'], ['lisbon', '2027-06-01', '2027-07-01']), '2029-05-31');
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n') && text.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(text));
  for (const line of text.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const ids = [...text.matchAll(/^UID:(.*)$/gm)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, count);
  assert.ok(!event(text, 'stay-lisbon-1') && event(text, 'stay-lisbon-2'));
  assert.equal((text.match(/BEGIN:VALARM/g)).length, (text.match(/END:VALARM/g)).length);
  assert.match(event(text, 'stay-sao-paulo-1'), /São Paulo\\, Brazil/);
  assert.match(event(text, 'passport-short'), /20281130/);
});

test('Falten zerschneidet keine Umlaute', () => {
  const long = `SUMMARY:${'ãé'.repeat(60)}`;
  assert.equal(fold(long).replace(/\r\n /g, ''), long);
});

test('Reisepass: Warnung ab sechs Monaten vor Ablauf', () => {
  const { stops } = plan(['lisbon', '2027-01-01', '2027-02-01'], ['chiang-mai', '2027-02-01', '2027-03-01']);
  assert.equal(passportCheck('2027-08-15', stops).stop.name, 'Chiang Mai');
  assert.equal(passportCheck('2027-02-15', stops).expired.name, 'Chiang Mai');
  assert.equal(passportCheck('2027-07-15', stops.slice(0, 1)).stop, null); // EU
  assert.equal(passportCheck('2030-01-01', stops).stop, null);
  assert.equal(passportCheck(null, stops), null);
});

test('Passdatum bleibt gespeichert, wandert mit und nimmt nur gültige Daten an', () => {
  const memory = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
  const disk = memory(), phone = new Store(disk), laptop = new Store(memory());
  phone.setPassport('2031-05-04');
  assert.equal(new Store(disk).passport, '2031-05-04');
  laptop.importBackup(phone.exportBackup());
  assert.equal(laptop.passport, '2031-05-04');
  phone.setPassport('morgen');
  assert.equal(phone.passport, null);
});
