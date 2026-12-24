// Persönliche Daten: Wünsche, besuchte Länder, Notizen. Liegen nur in diesem Browser.
import { cleanCompare, cleanOwn } from './costs.js';
import { cleanFinder } from './finder.js';
import { cleanTrip, validDate } from './trip.js';

const KEY = 'globus-v2';
const OLD_STATUS = 'globus-status-v1'; // Format der ersten Version, bleibt als Sicherung unangetastet
const OLD_THEME = 'globus-theme-v1';
const FINDER_DEFAULT = cleanFinder(), TRIP_DEFAULT = cleanTrip(), COMPARE_DEFAULT = cleanCompare();

export const WISHES = ['want', 'neutral', 'no'];
export const emptyEntry = () => ({ wish: null, visited: false, years: [], note: '', t: 0 });

// Nimmt nur gültige Werte an, egal ob aus dem Speicher oder aus einer importierten Datei.
function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const thisYear = new Date().getFullYear();
  const years = Array.isArray(raw.years) ? raw.years.filter((y) => Number.isInteger(y) && y >= 1900 && y <= thisYear) : [];
  const costs = cleanOwn(raw.costs); // eigene Zahlen zu Miete, Lebensmitteln und Nahverkehr
  return {
    wish: WISHES.includes(raw.wish) ? raw.wish : null,
    visited: raw.visited === true || years.length > 0,
    years: [...new Set(years)].sort((a, b) => b - a),
    note: typeof raw.note === 'string' ? raw.note.slice(0, 5000) : '',
    ...(costs && { costs }),
    t: Number.isFinite(raw.t) ? raw.t : 0,
  };
}

const COUNTRY = /^\d{1,3}$/, CITY = /^[a-z][a-z-]{1,40}$/;
function cleanCountries(raw, pattern = COUNTRY) {
  const out = {};
  for (const [id, value] of Object.entries(raw ?? {})) {
    const entry = pattern.test(id) && cleanEntry(value);
    if (entry) out[pattern === COUNTRY ? id.padStart(3, '0') : id] = entry;
  }
  return out;
}

// Aktueller Wohnort für die Flüge: „@BKK“ = ganze Stadt, „DMK“ = einzelner Flughafen
function cleanBase(raw) {
  return /^@?[A-Z0-9]{3}$/.test(raw?.place) ? { place: raw.place, t: Number.isFinite(raw.t) ? raw.t : 0 } : null;
}

// Ablaufdatum des Reisepasses für die Kalenderdatei, null = gelöscht
function cleanPassport(raw) {
  return Number.isFinite(raw?.t) ? { until: validDate(raw.until) ? raw.until : null, t: raw.t } : null;
}

export function fromOldStatus(old) {
  const out = {};
  for (const [id, wish] of Object.entries(old ?? {})) if (WISHES.includes(wish)) out[id] = { wish, t: 1 };
  return cleanCountries(out);
}

// Führt zwei Stände zusammen. Pro Land gewinnt die jüngere Änderung.
export function mergeCountries(mine, other) {
  const out = { ...mine };
  for (const id in other) if (!out[id] || other[id].t > out[id].t) out[id] = other[id];
  return out;
}

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This is not a valid backup file.'); }
  if (data?.app !== 'mein-globus' || !data.profiles) throw new Error('This file does not come from “my globe”.');
  return cleanProfiles(data.profiles);
}

function cleanProfiles(raw) {
  const out = {};
  for (const [id, p] of Object.entries(raw ?? {})) {
    if (!/^[\w-]{1,40}$/.test(id) || !p) continue;
    out[id] = { name: typeof p.name === 'string' ? p.name.slice(0, 60) : 'Ich', countries: cleanCountries(p.countries), cities: cleanCountries(p.cities, CITY), base: cleanBase(p.base) };
    if (p.finder) out[id].finder = cleanFinder(p.finder);
    if (p.trip) out[id].trip = cleanTrip(p.trip);
    if (cleanPassport(p.passport)) out[id].passport = cleanPassport(p.passport);
    if (p.compare) out[id].compare = cleanCompare(p.compare);
  }
  return out;
}

export class Store {
  constructor(storage, { onError = () => {} } = {}) {
    this.storage = storage;
    this.onError = onError;
    this.listeners = new Set();
    this.load();
  }
  read(key) { try { return this.storage.getItem(key); } catch { return null; } }
  load() {
    let saved = null;
    try { saved = JSON.parse(this.read(KEY)); } catch { /* unlesbar: wie leer behandeln */ }
    if (saved?.profiles) {
      this.profiles = cleanProfiles(saved.profiles);
      this.active = saved.active;
      this.theme = saved.theme;
    } else {
      let old = null;
      try { old = JSON.parse(this.read(OLD_STATUS)); } catch { /* keine alten Daten */ }
      this.profiles = { ich: { name: 'Ich', countries: fromOldStatus(old) } };
      this.theme = this.read(OLD_THEME);
    }
    if (!Object.keys(this.profiles).length) this.profiles = { ich: { name: 'Ich', countries: {} } };
    if (!this.profiles[this.active]) this.active = Object.keys(this.profiles)[0];
    if (this.theme !== 'dark') this.theme = 'light';
  }
  get countries() { return this.profiles[this.active].countries; }
  // Länder und Städte zusammen. Die Kennungen überschneiden sich nicht: Ziffern für Länder, Buchstaben für Städte.
  get entries() {
    const { countries, cities = {} } = this.profiles[this.active];
    if (this.both?.countries !== countries || this.both.cities !== cities) this.both = { countries, cities, all: { ...countries, ...cities } };
    return this.both.all;
  }
  get(id) { return this.entries[id] ?? emptyEntry(); }

  // Wer eine Stadt besucht hat, war auch im Land (inCountry)
  update(id, patch, inCountry) {
    const entry = cleanEntry({ ...this.get(id), ...patch, t: Date.now() });
    if (patch.visited === false) { entry.visited = false; entry.years = []; }
    const kind = COUNTRY.test(id) ? 'countries' : 'cities', profile = this.profiles[this.active];
    this.profiles[this.active] = { ...profile, [kind]: { ...profile[kind], [id]: entry } };
    if (patch.visited && inCountry && !this.get(inCountry).visited) return this.update(inCountry, { visited: true });
    this.save();
  }
  // Einstellungen des Zielfinders: Zeitraum, Gewichte, Interessen
  get finder() { return this.profiles[this.active].finder ?? FINDER_DEFAULT; }
  setFinder(patch) {
    this.profiles[this.active] = { ...this.profiles[this.active], finder: cleanFinder({ ...this.finder, ...patch, t: Date.now() }) };
    this.save();
  }
  // Reiseroute: Stationen in Reihenfolge, siehe js/trip.js. Beim Import gewinnt die jüngere Route als Ganzes.
  get trip() { return this.profiles[this.active].trip ?? TRIP_DEFAULT; }
  setTrip(stops) {
    this.profiles[this.active] = { ...this.profiles[this.active], trip: cleanTrip({ stops, t: Date.now() }) };
    this.save();
  }
  get passport() { return this.profiles[this.active].passport?.until ?? null; }
  setPassport(until) {
    this.profiles[this.active] = { ...this.profiles[this.active], passport: cleanPassport({ until, t: Date.now() }) };
    this.save();
  }
  // Städte im Kostenvergleich
  get compare() { return (this.profiles[this.active].compare ?? COMPARE_DEFAULT).ids; }
  setCompare(ids) {
    this.profiles[this.active] = { ...this.profiles[this.active], compare: cleanCompare({ ids, t: Date.now() }) };
    this.save();
  }
  get base() { return this.profiles[this.active].base?.place ?? null; }
  setBase(place) {
    this.profiles[this.active] = { ...this.profiles[this.active], base: cleanBase({ place, t: Date.now() }) };
    this.save();
  }
  setTheme(theme) { this.theme = theme; this.save(); }
  importBackup(text) {
    const incoming = parseBackup(text);
    for (const [id, p] of Object.entries(incoming)) {
      const mine = this.profiles[id];
      this.profiles[id] = mine ? { ...mine, countries: mergeCountries(mine.countries, p.countries), cities: mergeCountries(mine.cities, p.cities), base: (p.base?.t ?? -1) > (mine.base?.t ?? -1) ? p.base : mine.base } : p;
      if (mine && p.finder && p.finder.t > (mine.finder?.t ?? -1)) this.profiles[id].finder = p.finder;
      if (mine && p.trip && p.trip.t > (mine.trip?.t ?? -1)) this.profiles[id].trip = p.trip;
      if (mine && p.passport && p.passport.t > (mine.passport?.t ?? -1)) this.profiles[id].passport = p.passport;
      if (mine && p.compare && p.compare.t > (mine.compare?.t ?? -1)) this.profiles[id].compare = p.compare;
    }
    this.save();
  }
  exportBackup() {
    return JSON.stringify({ app: 'mein-globus', v: 2, exported: new Date().toISOString(), profiles: this.profiles }, null, 1);
  }
  save() {
    try {
      this.storage.setItem(KEY, JSON.stringify({ v: 2, active: this.active, theme: this.theme, profiles: this.profiles }));
    } catch { this.onError('Could not save. Please back up your data with “Export to file”.'); }
    this.emit();
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(); }
  // Änderungen aus einem zweiten Tab übernehmen
  syncFrom(event) { if (event.key === KEY) { this.load(); this.emit(); } }
}
