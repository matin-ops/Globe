import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNet, compact, directCities, directCountries, duration, findPlace, flightSearchUrl, reachCountry, reachability, searchPlaces, stopovers, tripFor, flightRatings } from '../js/flights.js';
import { cityName, germanName } from '../js/cities.js';
import { Store } from '../js/store.js';

// Frei erfundene Beispieldaten im Aufbau der Quelle. Orte und Zeiten sind ausgedacht.
const airport = (city_name, country_code, longitude, latitude, routes) => ({
  city_name, country_code, longitude: String(longitude), latitude: String(latitude), name: `${city_name} Test`,
  routes: Object.entries(routes).map(([iata, [min, ...by]]) => ({ iata, min, km: 1, carriers: by.map((c) => ({ iata: c, name: `Linie ${c}` })) })),
});
const RAW = {
  AA1: airport('Altstadt', 'TH', 100, 10, { BB1: [70, 'X1'], CC1: [150, 'X1', 'X2'], DD1: [60, 'X2'], ZZ1: [120, 'X1'] }),
  AA2: airport('Altstadt', 'TH', 100.3, 10.2, { BB1: [60, 'X3'], CC2: [140, 'X3'] }),
  BB1: airport('Bergdorf', 'KH', 104, 12, { AA1: [70, 'X1'], EE1: [400, 'X1'] }),
  CC1: airport('Celle', 'SG', 104, 1, { EE1: [300, 'X2'], AA1: [150, 'X1'] }),
  CC2: airport('Celle', 'SG', 104.2, 1.2, { EE1: [200, 'X9'] }),
  DD1: airport('Dorf', 'TH', 99, 13, { AA1: [60, 'X2'] }),
  EE1: airport('Ende', 'AU', 131, -12, { CC1: [300, 'X2'], FF1: [60, 'X2'] }),
  FF1: airport('Fern', 'NZ', 135, -14, { EE1: [60, 'X2'] }),
  ZZ1: airport('Zone', 'MM', 97, 17, { AA1: [120, 'X1'], FF1: [500, 'X1'], EE1: [350, 'X1'] }),
};
const net = buildNet(compact(RAW, '2026-01-02'));
const place = (id) => findPlace(net, id);

test('Verkleinern lässt unbrauchbare Strecken weg und fasst doppelte zusammen', () => {
  const raw = structuredClone(RAW);
  raw.AA1.routes.push(
    { iata: 'BB1', min: 65, carriers: [{ iata: 'X7', name: 'Linie X7' }] }, // doppelt, schneller
    { iata: 'EE1', min: 20, carriers: [{ iata: 'X1', name: 'x' }] }, // unmöglich schnell
    { iata: 'FF1', min: 600, carriers: [] }, // niemand fliegt
    { iata: 'AA1', min: 60, carriers: [{ iata: 'X1', name: 'x' }] }, { iata: 'QQQ', min: 60, carriers: [{ iata: 'X1', name: 'x' }] },
  );
  raw.KUB = { ...airport('Ohne Ort', 'TH', 0, 0, { AA1: [60, 'X1'] }), latitude: null };
  const small = compact(raw);
  assert.deepEqual(small.airports.AA1[5].map((r) => r[0]), ['BB1', 'CC1', 'DD1', 'ZZ1']);
  assert.deepEqual(small.airports.AA1[5][0], ['BB1', 65, ['X1', 'X7']]);
  assert.equal(small.airports.KUB, undefined);
  for (const bad of [null, {}, [], { AA1: 'x' }]) assert.throws(() => compact(bad), /unexpected format/);
});

test('Flughäfen derselben Stadt gehören zusammen, gleichnamige ferne Orte nicht', () => {
  assert.deepEqual(place('@AA2').airports, ['AA1', 'AA2']);
  assert.deepEqual(place('AA2').airports, ['AA2']);
  assert.equal(place('AA2').name, 'Altstadt AA2');
  for (const id of [null, '', '@', '@QQQ', 'constructor']) assert.equal(place(id), null);
  const twins = buildNet(compact({ C1A: airport('Neustadt', 'US', -83, 40, { C2A: [90, 'X1'] }), C2A: airport('Neustadt', 'US', -88, 33, { C1A: [90, 'X1'] }) }));
  assert.equal(twins.cities.length, 2);
});

test('direkte Ziele: schnellste Verbindung je Stadt, Gruppen nach Flugzeit', () => {
  assert.deepEqual(directCities(net, place('@AA1')).map((d) => [d.city.name, d.from, d.min]), [['Bergdorf', 'AA2', 60], ['Dorf', 'AA1', 60], ['Zone', 'AA1', 120], ['Celle', 'AA2', 140]]);
  assert.deepEqual(directCities(net, place('AA1')).map((d) => d.min), [60, 70, 120, 150]);
  assert.deepEqual(directCountries(net, place('@AA1')).map((c) => [c.a2, c.trip]), [['KH', 'day'], ['TH', 'day'], ['MM', 'weekend'], ['SG', 'weekend']]);
  assert.deepEqual([90, 91, 180, 181].map(tripFor), ['day', 'weekend', 'weekend', 'long']);
  assert.deepEqual([duration(60), duration(785), duration(45)], ['1h', '13h\u00a05m', '45m']);
});

test('Zwischenstopps: Flugzeit, Umweg, gemeinsame Airline und Flughafenwechsel', () => {
  const stops = stopovers(net, place('@AA1'), place('@EE1'));
  const celle = stops.find((s) => s.city.name === 'Celle');
  assert.deepEqual(stops.map((s) => s.city.name), ['Celle', 'Bergdorf', 'Zone']);
  assert.deepEqual([celle.min, celle.change, celle.legs.map((l) => l.from + l.to)], [340, false, ['AA2CC2', 'CC2EE1']]);
  assert.equal(celle.airline, null);
  assert.ok(celle.detour < stops.find((s) => s.city.name === 'Zone').detour);
  assert.equal(stopovers(net, place('AA1'), place('@EE1')).find((s) => s.city.name === 'Celle').airline, 'X2');
  // Nur mit Wechsel möglich: Ankunft CC1, Weiterflug CC2
  const raw = structuredClone(RAW); raw.CC1.routes = raw.CC1.routes.filter((r) => r.iata !== 'EE1');
  const other = buildNet(compact(raw));
  assert.equal(stopovers(other, findPlace(other, 'AA1'), findPlace(other, 'EE1')).find((s) => s.city.name === 'Celle').change, true);
  assert.deepEqual(stopovers(net, place('@AA1'), place('@AA1')), []);
});

test('Erreichbarkeit eines Landes: direkt vor Umstieg, höchstens ein Stopp', () => {
  const from = place('@AA1');
  assert.deepEqual(reachCountry(net, from, 'KH'), { min: 60, stops: 0, path: ['AA2', 'BB1'] });
  assert.deepEqual(reachCountry(net, from, 'AU'), { min: 340, stops: 1, path: ['AA2', 'CC2', 'EE1'] });
  assert.equal(reachCountry(net, from, 'NZ').path[1], 'ZZ1');
  assert.equal(reachCountry(net, from, 'NZ', { avoid: (a2) => a2 === 'MM' }), null);
  assert.equal(reachCountry(net, from, 'XX'), null);
  assert.deepEqual(reachability(net, from).TH, { min: 0, stops: 0, path: [] });
});

test('Ortssuche: Kürzel, Stadt und Land', () => {
  const find = (q) => searchPlaces(net, q, (a2) => ({ TH: ['Thailand', 'Thailand'], AU: ['Australia', 'Australien'] })[a2] ?? [a2]).map((p) => p.id);
  assert.deepEqual(find('altst'), ['@AA1', 'AA1', 'AA2']);
  assert.deepEqual(find('aa2'), ['AA2', '@AA1', 'AA1']);
  assert.deepEqual([find('australia'), find('australien')], [['@EE1'], ['@EE1']]);
  assert.deepEqual(find(' '), []);
});

test('Ortsnamen: englisch angezeigt, deutsch auffindbar', () => {
  assert.deepEqual([cityName('Munich', 'DE'), cityName('Thira', 'GR'), cityName('Mulhouse, France/Basel', 'CH')], ['Munich', 'Santorini', 'Basel']);
  assert.deepEqual([germanName('Munich', 'DE'), germanName('Athens', 'GR'), germanName('Athens', 'US')], ['München', 'Athen', 'Athens']);
  const net = buildNet(compact({
    LIS: airport('Lisbon', 'PT', -9, 39, { MXP: [160, 'X1'], CPH: [220, 'X1'] }), MXP: airport('Milan', 'IT', 9, 45, { WMI: [130, 'X1'] }), CPH: airport('Copenhagen', 'DK', 12.6, 55.6, {}),
    WAW: airport('Warsaw', 'PL', 21, 52.2, { LIS: [250, 'X1'] }), WMI: airport('Modlin', 'PL', 20.7, 52.5, { MXP: [130, 'X1'] }), MUC: airport('Munich', 'DE', 11.8, 48.4, { LIS: [185, 'X1'] }),
  }));
  const first = (q) => searchPlaces(net, q, () => [])[0]?.name;
  assert.deepEqual(['Lissabon', 'Mailand', 'Kopenhagen', 'Warschau', 'münchen', 'Lisbon'].map(first), ['Lisbon', 'Milan', 'Copenhagen', 'Warsaw', 'Munich', 'Lisbon']);
  assert.deepEqual(findPlace(net, '@WAW').airports.sort(), ['WAW', 'WMI']); // Vorortflughafen gehört weiter zur Stadt
});

test('Link zur Flugsuche', () => {
  const url = new URL(flightSearchUrl('AA1', 'BB1'));
  assert.deepEqual([url.host, url.searchParams.get('q')], ['www.google.com', 'Flights from AA1 to BB1']);
  assert.deepEqual([url.searchParams.get('hl'), url.searchParams.get('curr')], ['en', 'EUR']);
});

test('Basis bleibt gespeichert, wandert mit dem Export und die neuere gewinnt', () => {
  const memory = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
  const disk = memory(), a = new Store(disk), b = new Store(memory());
  assert.equal(a.base, null);
  a.setBase('@BKK');
  assert.equal(new Store(disk).base, '@BKK');
  b.importBackup(a.exportBackup());
  assert.equal(b.base, '@BKK');
  b.importBackup('{"app":"mein-globus","profiles":{"ich":{"countries":{}}}}'); // Sicherung aus Etappe 1
  assert.equal(b.base, '@BKK');
  b.importBackup('{"app":"mein-globus","profiles":{"ich":{"base":{"place":"DMK","t":1}}}}');
  assert.equal(b.base, '@BKK');
  b.importBackup('{"app":"mein-globus","profiles":{"ich":{"base":{"place":"<b>","t":9e15}}}}');
  assert.equal(b.base, '@BKK');
});

test('Bewertung für den Zielfinder: direkt vor Stopp, ohne Flughafen keine Wertung', () => {
  const airport = (cc, lat, lon, routes) => ({ city_name: cc, country_code: cc, latitude: String(lat), longitude: String(lon), name: cc, routes: routes.map(([iata, min]) => ({ iata, min, carriers: [{ iata: 'XX', name: 'X' }] })) });
  const net = buildNet(compact({
    AAA: airport('DE', 0, 0, [['BBB', 120], ['CCC', 120]]), BBB: airport('ES', 0, 12, [['AAA', 120], ['DDD', 180]]),
    CCC: airport('RU', 12, 0, [['EEE', 120]]), DDD: airport('MA', 0, 28, []), EEE: airport('GE', 24, 0, []),
  }));
  const countries = { 1: { a2: 'DE' }, 2: { a2: 'ES' }, 3: { a2: 'MA' }, 4: { a2: 'GE' }, 5: { a2: 'VA' } };
  const r = flightRatings(net, findPlace(net, 'AAA'), countries, (a2) => a2 === 'RU');
  assert.equal(r[1].value, 1);
  assert.equal(r[2].value, 1);
  assert.ok(r[3].value < r[2].value && r[3].value > 0.6);
  assert.match(r[3].text, /^flight with one stop \(5h\)$/);
  assert.equal(r[4].value, 0); // nur über ein Land mit Reisewarnung
  assert.equal(r[5], undefined);
});
