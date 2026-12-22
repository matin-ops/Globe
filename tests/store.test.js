import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, mergeCountries } from '../js/store.js';

const memory = (init = {}) => { const m = { ...init }; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, m }; };

test('übernimmt Markierungen und Design der ersten Version und lässt sie stehen', () => {
  const s = memory({ 'globus-status-v1': '{"764":"want","24":"no","076":"neutral","250":"quatsch"}', 'globus-theme-v1': 'dark' });
  const store = new Store(s);
  assert.equal(store.get('764').wish, 'want');
  assert.equal(store.get('024').wish, 'no');
  assert.equal(store.get('250').wish, null);
  assert.equal(store.theme, 'dark');
  store.update('764', { visited: true });
  assert.ok(s.m['globus-status-v1']);
  assert.equal(new Store(s).get('764').wish, 'want');
});

test('besucht und Wunsch bestehen nebeneinander, Abwählen entfernt die Jahre', () => {
  const store = new Store(memory());
  store.update('724', { wish: 'want' });
  store.update('724', { visited: true, years: [2019, 2023, 2019] });
  assert.deepEqual(store.get('724').years, [2023, 2019]);
  assert.equal(store.get('724').wish, 'want');
  store.update('724', { visited: false });
  assert.deepEqual([store.get('724').visited, store.get('724').years, store.get('724').wish], [false, [], 'want']);
});

test('beim Zusammenführen gewinnt pro Land die jüngere Änderung', () => {
  const merged = mergeCountries({ a: { t: 5, n: 'alt' }, b: { t: 9, n: 'meins' } }, { a: { t: 7, n: 'neu' }, b: { t: 2, n: 'fremd' }, c: { t: 1 } });
  assert.deepEqual([merged.a.n, merged.b.n, merged.c.t], ['neu', 'meins', 1]);
});

test('Export lässt sich auf einem anderen Gerät importieren', () => {
  const phone = new Store(memory()), laptop = new Store(memory());
  phone.update('392', { visited: true, years: [2024], note: 'Kyoto' });
  laptop.update('620', { wish: 'want' });
  laptop.importBackup(phone.exportBackup());
  assert.equal(laptop.get('392').note, 'Kyoto');
  assert.equal(laptop.get('620').wish, 'want');
});

test('fremde und beschädigte Dateien werden abgelehnt, ohne Daten zu ändern', () => {
  const store = new Store(memory());
  store.update('620', { wish: 'want' });
  for (const bad of ['kein json', '{}', 'null', '{"app":"andere","profiles":{}}']) assert.throws(() => store.importBackup(bad));
  store.importBackup('{"app":"mein-globus","profiles":{"ich":{"countries":{"__proto__":{"wish":"no"},"392":{"wish":"<b>","years":["x",1,2020],"t":"n"}}}}}');
  assert.deepEqual([store.get('392').wish, store.get('392').years, store.get('620').wish], [null, [2020], 'want']);
});

test('voller Speicher wird gemeldet statt verschluckt', () => {
  let message;
  const store = new Store({ getItem: () => null, setItem() { throw new Error('voll'); } }, { onError: (m) => { message = m; } });
  store.update('620', { wish: 'want' });
  assert.match(message, /Speichern nicht möglich/);
});
