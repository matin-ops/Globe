import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAY_KM, WEEKEND_KM, distance, guideUrl, nearbyTrips, routeUrl } from '../js/nearby.js';
import { brief, plain, section, targets } from '../scripts/update-nearby.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const { cities } = read('cities.json'), nearby = read('nearby.json');

test('alle Ziele gehören zu einer Stadt, liegen in Reichweite und kommen je Stadt nur einmal vor', () => {
  assert.deepEqual(Object.keys(nearby.cities).filter((id) => !cities[id]), []);
  for (const [id, rows] of Object.entries(nearby.cities)) {
    assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, id);
    for (const [title, lon, lat, text] of rows) {
      assert.ok(title && distance(cities[id].ll, [lon, lat]) <= WEEKEND_KM + 1, `${id}: ${title}`);
      assert.ok(text.length <= 112 && !/[[\]{}<>|]|''/.test(text), `${id}: ${text}`);
    }
  }
});

test('Städte haben Vorschläge', () => {
  const empty = Object.keys(cities).filter((id) => !nearby.cities[id]?.length);
  assert.deepEqual(empty, []);
});

test('Entfernung und Gruppen', () => {
  assert.ok(Math.abs(distance([-9.14, 38.72], [-8.61, 41.15]) - 274) < 4); // Lissabon – Porto
  const { day, weekend } = nearbyTrips([['Weit', 0, 2, ''], ['Nah (Ort)', 0, 0.3, ''], ['Zu weit', 0, 4, '']], [0, 0]);
  assert.deepEqual([day.map((p) => p.name), weekend.map((p) => p.name)], [['Nah'], ['Weit']]);
  assert.ok(day[0].km <= DAY_KM);
  assert.deepEqual(nearbyTrips(undefined, [0, 0]), { day: [], weekend: [] });
});

test('Links', () => {
  const url = new URL(routeUrl([-9.14, 38.72], [-9.39, 38.8]));
  assert.deepEqual([url.searchParams.get('api'), url.searchParams.get('origin'), url.searchParams.get('destination')], ['1', '38.72,-9.14', '38.8,-9.39']);
  assert.equal(guideUrl('São Miguel (Azores)'), 'https://en.wikivoyage.org/wiki/S%C3%A3o_Miguel_(Azores)');
});

test('Wikitext wird sauber gelesen', () => {
  const text = 'A\n==Go next==\n* [[Sintra]] — A \'\'beautiful\'\' [[UNESCO World Heritage site|town]] {{km|30}} away. More.\n* Take a bus to [[Mafra (Portugal)|Mafra]] and back\n===West===\n* \'\'\'[[Brac|Brač]]\'\'\' - An island nearby\n==Other==\n* [[Nope]]';
  assert.deepEqual(targets(section(text, 'Go next')), [
    { title: 'Sintra', label: undefined, text: 'A beautiful town 30 km away' }, { title: 'Mafra (Portugal)', label: 'Mafra', text: '' }, { title: 'Brac', label: 'Brač', text: 'An island nearby' }]);
  assert.equal(plain('[[File:a.jpg|thumb|x]]a&nbsp;b'), 'a b');
  assert.ok(brief('word '.repeat(60)).endsWith('…'));
});
