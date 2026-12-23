import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { airbnbUrl, cityCosts, cleanCompare, cleanOwn, priceClass, priceLevel } from '../js/costs.js';
import { flightSearchUrl } from '../js/flights.js';
import { Store } from '../js/store.js';
import { MIN_OFFERS, monthlyStays, parseCsv, quantile } from '../scripts/update-costs.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url)));
const costs = read('costs.json'), { cities } = read('cities.json'), { countries } = read('countries.json');

test('Kostendaten gehören zu bekannten Orten und sind glaubhaft', () => {
  assert.deepEqual(Object.keys(costs.cities).sort(), Object.keys(cities).sort());
  for (const [id, level] of Object.entries(costs.countries)) assert.ok(countries[id] && level >= 10 && level <= 250, id);
  assert.equal(costs.countries['276'], 100);
  const within = (v, min, max) => v == null || (Number.isInteger(v) && v >= min && v <= max);
  for (const [id, c] of Object.entries(costs.cities)) {
    assert.ok(within(c.rent, 100, 5000) && within(c.food, 50, 600) && within(c.transit, 0, 250) && within(c.index, 10, 150), id);
    if (c.airbnb) { const [low, mid, high, n] = c.airbnb; assert.ok(low <= mid && mid <= high && low >= 200 && high <= 8000 && n >= MIN_OFFERS, id); }
  }
});

test('Preisniveau: gemessen vor grob, fünf Stufen', () => {
  assert.deepEqual(priceLevel({ level: 63, budget: 2 }), { value: 63, rough: false });
  assert.deepEqual(priceLevel({ budget: 0 }), { value: 52, rough: true });
  assert.equal(priceLevel({}), null);
  assert.deepEqual([0, 45, 60, 80, 100, 169].map((l) => priceClass(l).label), ['Very low', 'Low', 'Medium', 'High', 'Very high', 'Very high']);
});

test('Eigene Zahlen gehen vor, auch 0 ist ein Wert', () => {
  const city = { cost: 1000, costs: { rent: 500, wide: 1, transit: 0, index: 30, est: true } };
  const plain = cityCosts(city), mine = cityCosts(city, { rent: 650 });
  assert.equal(plain.rent.note, '1 bedroom, city average');
  assert.equal(plain.transit.value, 0);
  assert.equal(plain.food, null);
  assert.equal(plain.index.rough, true);
  assert.deepEqual(mine.rent, { value: 650, note: 'Your number', own: true });
  assert.deepEqual(cleanOwn({ rent: 612.4, food: -1, transit: 'x', budget: 5 }), { rent: 612 });
  assert.equal(cleanOwn({ rent: NaN }), null);
});

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
test('Eigene Zahlen und Vergleich überstehen Speichern und Sicherung', () => {
  const storage = memory(), a = new Store(storage);
  a.update('lisbon', { costs: { rent: 1200 } });
  a.update('lisbon', { wish: 'want' });
  a.setCompare(['lisbon', 'bangkok', 'lisbon', 'UNGÜLTIG!']);
  assert.deepEqual(new Store(storage).get('lisbon').costs, { rent: 1200 });
  const b = new Store(memory());
  b.importBackup(a.exportBackup());
  assert.deepEqual(b.get('lisbon').costs, { rent: 1200 });
  assert.deepEqual(b.compare, ['lisbon', 'bangkok']);
  b.update('lisbon', { costs: null });
  assert.equal(b.get('lisbon').costs, undefined);
  assert.equal(b.get('lisbon').wish, 'want');
  assert.equal(cleanCompare({ ids: ['aa', 'bb', 'cc', 'dd', 'ee', 'ff'] }).ids.length, 5);
});

test('Airbnb-Link enthält Ort, Zeitraum und ganze Wohnungen', () => {
  const url = (name, country) => new URL(airbnbUrl({ name, country, from: '2027-02-01', to: '2027-04-01' }));
  const lisbon = url('Lisbon', 'Portugal');
  assert.equal(lisbon.pathname, '/s/Lisbon--Portugal/homes');
  assert.deepEqual(['checkin', 'checkout', 'room_types[]'].map((k) => lisbon.searchParams.get(k)), ['2027-02-01', '2027-04-01', 'Entire home/apt']);
  assert.equal(url('Canggu (Bali)', 'Indonesia').pathname, '/s/Canggu--Bali--Indonesia/homes');
  assert.equal(url('Kotor & Budva', 'Montenegro').pathname, '/s/Kotor--Montenegro/homes');
  assert.equal(url('Singapore', 'Singapore').pathname, '/s/Singapore/homes');
  assert.equal(decodeURIComponent(url('São Paulo', 'Brazil').pathname), '/s/São-Paulo--Brazil/homes');
  assert.equal(url('Portugal').pathname, '/s/Portugal/homes');
});

test('Google Flights bekommt Hin- und Rückflug, aber keine vergangenen Tage', () => {
  const q = (dates) => new URL(flightSearchUrl('LIS', 'BKK', dates, '2027-01-10')).searchParams.get('q');
  assert.equal(q(), 'Flights from LIS to BKK');
  assert.equal(q({ on: '2027-01-10' }), 'One way flights from LIS to BKK on 2027-01-10');
  assert.equal(q({ on: '2027-02-01', back: '2027-02-04' }), 'Flights from LIS to BKK on 2027-02-01 through 2027-02-04');
  assert.equal(q({ on: '2027-02-01', back: '2027-01-20' }), 'One way flights from LIS to BKK on 2027-02-01');
  assert.equal(q({ on: '2026-12-31', back: '2027-02-04' }), 'Flights from LIS to BKK');
  assert.equal(q({ on: '', back: '' }), 'Flights from LIS to BKK');
});

test('Airbnb-Datei: CSV mit Anführungszeichen, nur ganze Wohnungen für rund einen Monat', () => {
  const csv = 'room_type,bedrooms,price_quote_checkin_date,price_quote_checkout_date,price_quote_total_price,longitude,latitude,name\r\n'
    + 'Entire home/apt,1,2026-10-01,2026-10-31,"$3,000.00",1,2,"Zeile\nmit ""Zitat"", Komma"\n'
    + 'Entire home/apt,1,2026-10-01,2026-10-03,$300,1,2,kurz\nPrivate room,1,2026-10-01,2026-10-31,$900,1,2,Zimmer\nEntire home/apt,3,2026-10-01,2026-10-31,$900,1,2,\n';
  const rows = [...parseCsv(csv)];
  assert.equal(rows.length, 4);
  assert.equal(rows[0].name, 'Zeile\nmit "Zitat", Komma');
  assert.equal(rows[3].name, '');
  assert.deepEqual(monthlyStays(rows), [{ ll: [1, 2], price: 3000 }]);
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
});
