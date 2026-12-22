import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addMonths, addStop, analyse, cleanTrip, dateRange, joinStop, monthNights, nights, removeStop, sameArea, setArrival, setDeparture, swapStops, toDay, toIso, tripLeg, validDate } from '../js/trip.js';
import { tripModel } from '../js/flight-map.js';
import { buildNet, compact } from '../js/flights.js';
import { Store } from '../js/store.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const { countries } = read('countries.json'), { cities } = read('cities.json');
const data = { countries, cities, warnings: { countries: {} } };
const stop = (place, from, to) => ({ place, from, to });
const byName = (name) => Object.keys(countries).find((id) => countries[id].name === name);
const cityIn = (name) => Object.keys(cities).filter((id) => cities[id].c === byName(name));
const memory = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

test('Termine: Sommerzeit, Schaltjahr und Monatsende', () => {
  assert.equal(nights(stop('620', '2027-03-27', '2027-03-29')), 2); // Zeitumstellung am 28. März
  assert.equal(nights(stop('620', '2028-02-28', '2028-03-01')), 2);
  assert.equal(nights(stop('620', '2027-02-28', '2027-03-01')), 1);
  assert.equal(toIso(toDay('2027-12-31') + 1), '2028-01-01');
  assert.deepEqual([addMonths('2027-01-31', 1), addMonths('2028-01-31', 1), addMonths('2027-12-15', 2)], ['2027-02-28', '2028-02-29', '2028-02-15']);
  assert.deepEqual(['2027-02-29', '2027-13-01', '0002-01-01', '', null, '2028-02-29'].map(validDate), [false, false, false, false, false, true]);
  assert.equal(dateRange(stop('620', '2027-01-10', '2027-03-09')), '10 Jan to 9 Mar 2027');
  assert.equal(dateRange(stop('620', '2027-12-10', '2028-01-09')), '10 Dec 2027 to 9 Jan 2028');
});

test('Bearbeiten: Folgetermine rücken nach, Tauschen und Schließen halten die Dauer', () => {
  let stops = addStop([], '620', new Date(2026, 11, 22));
  assert.deepEqual(stops, [stop('620', '2027-01-01', '2027-02-01')]);
  stops = addStop(addStop(stops, '724'), '380');
  assert.deepEqual(stops[2], stop('380', '2027-03-01', '2027-04-01'));
  const longer = setDeparture(stops, 0, '2027-02-11');
  assert.deepEqual(longer.map((s) => s.from), ['2027-01-01', '2027-02-11', '2027-03-11']);
  assert.deepEqual(setDeparture(longer, 0, '2027-02-01'), stops);
  const later = setArrival(stops, 1, '2027-02-06');
  assert.deepEqual([later[0], later[1].from, later[2].from], [stops[0], '2027-02-06', '2027-03-06']);
  assert.deepEqual(joinStop(later, 1), stops);
  const swapped = swapStops(later, 0);
  assert.deepEqual(swapped.map((s) => s.place), ['724', '620', '380']);
  assert.deepEqual([swapped[0].from, nights(swapped[0]), nights(swapped[1]), swapped[1].to], ['2027-01-01', 28, 31, later[1].to]);
  assert.deepEqual(swapStops(swapped, 0), later);
  assert.equal(removeStop(stops, 1).length, 2);
});

test('Nächte je Monat über den Jahreswechsel, die Abreise am Monatsersten zählt nicht mit', () => {
  assert.deepEqual(monthNights(stop('620', '2027-12-30', '2028-03-01')), [{ month: 11, nights: 2 }, { month: 0, nights: 31 }, { month: 1, nights: 29 }]);
});

test('Tage je Land: gemeinsamer Tag nur einmal, Kalenderjahre und Hinweis ab 183 Tagen', () => {
  const spain = byName('Spain'), [a, b] = cityIn('Spain');
  const r = analyse([stop(a, '2027-06-01', '2027-08-01'), stop(b, '2027-08-01', '2028-01-10')], data);
  assert.equal(r.countries.length, 1);
  assert.equal(r.countries[0].id, spain);
  assert.equal(r.days, toDay('2028-01-10') - toDay('2027-06-01') + 1);
  assert.deepEqual(r.countries[0].years, [{ year: 2027, days: 214, tax: true }, { year: 2028, days: 10, tax: false }]);
  assert.equal(r.countries[0].stay.status, 'ok'); // EU ohne Grenze
  const half = (to) => analyse([stop(spain, '2027-01-01', to)], data).countries[0].years[0];
  assert.deepEqual([half('2027-07-01'), half('2027-07-02')], [{ year: 2027, days: 182, tax: false }, { year: 2027, days: 183, tax: true }]);
});

test('Erlaubte Dauer: am Stück, zusammen, unbekannt und in Monaten', () => {
  const custom = { ...data, countries: { ...countries, 901: { a2: 'XA', name: 'A', ll: [0, 0], visa: ['free', '90 days'] }, 902: { a2: 'XB', name: 'B', ll: [0, 0], visa: ['free', '3 months'] }, 903: { a2: 'XC', name: 'C', ll: [0, 0], visa: ['visa'] }, 276: { ...countries[276] } } };
  const stay = (...stops) => analyse(stops, custom).countries.find((c) => c.id === stops[0].place).stay;
  assert.equal(stay(stop('901', '2027-01-01', '2027-03-31')).status, 'ok'); // genau 90 Tage
  assert.match(stay(stop('901', '2027-01-01', '2027-04-01')).text, /Too long by 1 day: 90 days allowed/);
  const twice = stay(stop('901', '2027-01-01', '2027-02-28'), stop('276', '2027-02-28', '2027-06-01'), stop('901', '2027-06-01', '2027-07-31'));
  assert.equal(twice.status, 'sum');
  assert.match(twice.text, /120 days over 2 visits/);
  // Zwei Stationen im selben Land hintereinander sind ein Aufenthalt
  assert.equal(stay(stop('901', '2027-01-01', '2027-02-28'), stop('901', '2027-02-28', '2027-04-20')).status, 'short');
  assert.equal(stay(stop('902', '2027-02-01', '2027-04-30')).status, 'ok'); // 89 Tage sind drei Monate
  assert.equal(stay(stop('902', '2027-02-01', '2027-05-01')).status, 'short');
  assert.equal(stay(stop('903', '2027-02-01', '2027-05-01')).status, 'unknown');
  assert.equal(stay(stop('276', '2027-01-01', '2028-12-01')).status, 'ok');
});

test('Lücken, Überschneidungen, Kosten und unbekannte Orte', () => {
  const [id] = cityIn('Portugal'), c = { ...cities[id], cost: 1500 }, d = { ...data, cities: { ...cities, [id]: c } };
  const r = analyse([stop(id, '2027-01-01', '2027-02-01'), stop('gibt-es-nicht', '2027-02-01', '2027-02-02'), stop('724', '2027-02-05', '2027-03-01'), stop('380', '2027-02-26', '2027-03-10')], d);
  assert.deepEqual(r.stops.map((s) => [s.index, s.gap]), [[0, 0], [2, 4], [3, -3]]);
  assert.deepEqual([r.cost, r.uncosted], [1530, 2]);
  assert.equal(r.days, 32 + 25 + 9);
  assert.deepEqual(analyse([], data), { stops: [], countries: [], days: 0, cost: 0, uncosted: 0, issues: [] });
});

test('Wetter und Naturgefahren richten sich nach den Monaten der Station', () => {
  const hot = { ...cities[cityIn('Portugal')[0]], hi: [25, 25, 5, 25, 25, 25, 25, 25, 25, 25, 25, 25], rain: Array(12).fill(20), hazards: [{ l: 'Smoke', m: [6] }] };
  const d = { ...data, cities: { probe: hot } }, look = (from, to) => analyse([stop('probe', from, to)], d).stops[0];
  assert.equal(look('2027-01-01', '2027-03-01').weather.text, 'Great weather, daytime high 25 °C');
  assert.match(look('2027-01-01', '2027-04-01').weather.text, /poor in Mar/);
  assert.equal(look('2027-03-01', '2027-03-20').weather.status, 'short');
  assert.equal(look('2027-07-01', '2027-07-20').hazards.some((h) => h.l === 'Smoke'), true);
  assert.equal(look('2027-01-01', '2027-07-01').hazards.some((h) => h.l === 'Smoke'), false);
});

test('Flüge zwischen Stationen mit erfundenen Daten', () => {
  const airport = (name, cc, lon, lat, routes) => ({ city_name: name, country_code: cc, longitude: String(lon), latitude: String(lat), name, routes: Object.entries(routes).map(([iata, min]) => ({ iata, min, km: 1, carriers: [{ iata: 'X1', name: 'X' }] })) });
  const net = buildNet(compact({ AA1: airport('A', 'PT', 0, 0, { BB1: 120 }), BB1: airport('B', 'ES', 10, 0, { AA1: 120, CC1: 130 }), CC1: airport('C', 'IT', 20, 0, { BB1: 130 }), DD1: airport('D', 'GR', 60, 0, { DD2: 100 }), DD2: airport('E', 'GR', 65, 0, { DD1: 100 }) }));
  const at = (a2, iata) => ({ c: { a2 }, city: iata && { iata } });
  assert.deepEqual(tripLeg(net, at('PT', ['AA1']), at('IT', ['CC1', 'QQQ'])), { min: 250, stops: 1, path: ['AA1', 'BB1', 'CC1'] });
  assert.deepEqual(tripLeg(net, at('PT'), at('ES')), { min: 120, stops: 0, path: ['AA1', 'BB1'] });
  assert.equal(tripLeg(net, at('PT'), at('IT'), (a2) => a2 === 'ES'), null);
  assert.equal(tripLeg(net, at('PT'), at('GR')), null);
  assert.equal(tripLeg(net, at('PT', []), at('GR')), null);
  assert.equal(sameArea({ place: 'x', home: '1', city: {} }, { place: '1', home: '1' }), true);
  assert.equal(sameArea({ place: 'x', home: '1', city: {} }, { place: 'y', home: '1', city: {} }), false);
});

test('Karte: doppelte Orte teilen sich eine Nummer', () => {
  const { stops } = analyse([stop('620', '2027-01-01', '2027-02-01'), stop('724', '2027-02-01', '2027-03-01'), stop('620', '2027-03-01', '2027-04-01')], data);
  const m = tripModel({ theme: 'light', cities: [], marks: [], fill: () => null }, stops);
  assert.deepEqual(m.pins.map((p) => p.n), ['1, 3', '2']);
  assert.equal(m.arcs.length, 2);
});

test('Speichern: alte Daten bleiben gültig, Unsinn fällt weg, beim Import gewinnt die jüngere Route', () => {
  assert.deepEqual(cleanTrip({ stops: [stop('620', '2027-01-01', '2027-01-01'), stop('../x', '2027-01-01', '2027-02-01'), null, { ...stop('lisbon', '2027-01-01', '2027-02-01'), x: 1 }], t: 'x' }), { stops: [stop('lisbon', '2027-01-01', '2027-02-01')], t: 0 });
  const phone = new Store(memory()), laptop = new Store(memory());
  assert.deepEqual(laptop.trip.stops, []);
  const old = phone.exportBackup(); // Sicherung ohne Route, wie aus der vorigen Version
  phone.setTrip([stop('620', '2027-01-01', '2027-02-01')]);
  laptop.importBackup(phone.exportBackup());
  assert.equal(laptop.trip.stops[0].place, '620');
  laptop.importBackup(old);
  assert.equal(laptop.trip.stops.length, 1);
  laptop.profiles.ich.trip = { stops: [], t: phone.trip.t + 5 }; // später geleert
  laptop.importBackup(phone.exportBackup());
  assert.equal(laptop.trip.stops.length, 0);
  phone.importBackup(laptop.exportBackup());
  assert.equal(phone.trip.stops.length, 0);
});
