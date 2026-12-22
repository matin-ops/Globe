// Aktuelle Angaben aus freien Quellen: Wetter, Wechselkurs, Feiertage. Dazu Uhrzeit und Stecker.
// Jede Quelle darf ausfallen. Antworten bleiben im Browser zwischengespeichert, getrennt von den persönlichen Daten.
const PREFIX = 'globus-cache-v1:';
const HOUR = 36e5, DAY = 24 * HOUR;
const pending = new Map();

const disk = {
  get(key) { try { return JSON.parse(localStorage.getItem(PREFIX + key)); } catch { return null; } },
  set(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { this.clear(); }
  },
  // Kein Platz mehr: Zwischenspeicher leeren, damit die persönlichen Daten Vorrang haben
  clear() { try { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k); } catch { /* gesperrt */ } },
};

// Frisch aus dem Speicher, sonst neu laden. Fällt die Quelle aus, hilft ein alter Stand bis zu maxOld.
export async function cached(key, maxAge, maxOld, load, store = disk, now = Date.now()) {
  const old = store.get(key), age = old ? now - old.at : Infinity;
  if (age >= 0 && age < maxAge) return old;
  if (!pending.has(key)) {
    pending.set(key, load().then((data) => { const entry = { at: now, data }; store.set(key, entry); return entry; }).finally(() => pending.delete(key)));
  }
  try { return await pending.get(key); } catch (err) {
    if (age < maxOld) return { ...old, stale: true };
    throw err;
  }
}

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host}: ${res.status}`);
  return res.json();
}

export const loadRate = (currency) => cached(`rate:${currency}`, 12 * HOUR, 14 * DAY, async () => {
  const [row] = (await get(`https://api.frankfurter.dev/v2/rates?base=EUR&quotes=${currency}`)) ?? [];
  if (!(row?.rate > 0)) throw new Error('kein Kurs');
  return { rate: row.rate, date: row.date };
});

export function parseWeather(raw) {
  const { current, daily } = raw;
  if (!Number.isFinite(current?.temperature_2m) || !daily?.time?.length) throw new Error('kein Wetter');
  return {
    temp: Math.round(current.temperature_2m), code: current.weather_code, night: current.is_day === 0,
    days: daily.time.map((date, i) => ({ date, max: Math.round(daily.temperature_2m_max[i]), min: Math.round(daily.temperature_2m_min[i]), code: daily.weather_code[i] })),
  };
}
export const loadWeather = ([lon, lat]) => cached(`weather:${lat},${lon}`, HOUR / 2, 6 * HOUR, async () => parseWeather(await get(
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=4&timezone=auto`,
)));

const WEATHER = [
  [0, 'Klar', 'sun'], [1, 'Meist klar', 'sun'], [2, 'Teils bewölkt', 'cloud'], [3, 'Bewölkt', 'cloud'], [48, 'Nebel', 'cloud'], [57, 'Nieselregen', 'rain'],
  [67, 'Regen', 'rain'], [77, 'Schnee', 'snow'], [82, 'Regenschauer', 'rain'], [86, 'Schneeschauer', 'snow'], [99, 'Gewitter', 'storm'],
];
export const weatherText = (code, night) => { const [, label, icon] = WEATHER.find(([max]) => code <= max) ?? [0, 'Unbekannt', 'cloud']; return { label, icon: night && icon === 'sun' ? 'moon' : icon }; };

// Liefert null, wenn die Quelle das Land nicht kennt
const loadYear = (a2, year) => cached(`holidays:${a2}:${year}`, 30 * DAY, 400 * DAY, async () => {
  const rows = await get(`https://date.nager.at/api/v3/PublicHolidays/${year}/${a2}`);
  return rows && rows.filter((r) => r.types.includes('Public')).map((r) => [r.date, holidayName(r), r.global]);
});
export function nextHolidays(rows, today, limit = 5) {
  const days = new Map();
  for (const [date, name, everywhere] of rows) {
    if (date < today) continue;
    const key = date + name, seen = days.get(key);
    days.set(key, { date, name, regional: !(everywhere || seen?.regional === false) });
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}
export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export async function loadHolidays(a2, now = new Date()) {
  const year = now.getFullYear(), today = isoDay(now);
  const first = await loadYear(a2, year);
  if (!first.data) return null;
  let rows = first.data;
  if (nextHolidays(rows, today).length < 5) rows = rows.concat((await loadYear(a2, year + 1)).data ?? []);
  return nextHolidays(rows, today);
}
// Deutscher Name, sonst der örtliche. Fremde Schriften werden durch den englischen Namen ersetzt.
export const holidayName = ({ name, localName }) => HOLIDAYS[name] ?? (/[\u0370-\u1dff\u3000-\uffff]/.test(localName) ? name : localName);
const HOLIDAYS = {
  "New Year's Day": 'Neujahr', Epiphany: 'Heilige Drei Könige', 'Maundy Thursday': 'Gründonnerstag', 'Good Friday': 'Karfreitag', 'Holy Saturday': 'Karsamstag', 'Easter Sunday': 'Ostersonntag',
  'Easter Monday': 'Ostermontag', 'Ascension Day': 'Christi Himmelfahrt', Pentecost: 'Pfingstsonntag', 'Whit Sunday': 'Pfingstsonntag', 'Whit Monday': 'Pfingstmontag', 'Corpus Christi': 'Fronleichnam',
  'Labour Day': 'Tag der Arbeit', 'Labor Day': 'Tag der Arbeit', "International Workers' Day": 'Tag der Arbeit', 'May Day': 'Tag der Arbeit', 'Assumption Day': 'Mariä Himmelfahrt', 'Assumption of the Virgin Mary': 'Mariä Himmelfahrt',
  "All Saints' Day": 'Allerheiligen', 'All Saints Day': 'Allerheiligen', "All Souls' Day": 'Allerseelen', 'Immaculate Conception': 'Mariä Empfängnis', 'Christmas Eve': 'Heiligabend', 'Christmas Day': 'Weihnachten',
  "St. Stephen's Day": 'Zweiter Weihnachtstag', 'Boxing Day': 'Zweiter Weihnachtstag', "New Year's Eve": 'Silvester', 'Independence Day': 'Unabhängigkeitstag', 'National Day': 'Nationalfeiertag', 'Constitution Day': 'Tag der Verfassung',
  "International Women's Day": 'Internationaler Frauentag', "Women's Day": 'Frauentag', 'Republic Day': 'Tag der Republik', 'Liberation Day': 'Tag der Befreiung', 'Victory Day': 'Tag des Sieges', 'Lunar New Year': 'Mondneujahr', 'Chinese New Year': 'Chinesisches Neujahr',
  Carnival: 'Karneval', 'Reformation Day': 'Reformationstag', 'Revolution Day': 'Tag der Revolution', 'Saint Joseph': 'Josefstag', "Saint Joseph's Day": 'Josefstag', 'Palm Sunday': 'Palmsonntag', 'Christmas Holiday': 'Weihnachten', Thanksgiving: 'Erntedankfest', 'Thanksgiving Day': 'Erntedankfest',
  'Emancipation Day': 'Tag der Sklavenbefreiung', 'Abolition Day': 'Tag der Sklavenbefreiung', "King's Birthday": 'Geburtstag des Königs', "King's Official Birthday": 'Geburtstag des Königs', "King's Day": 'Königstag',
  'Armistice Day': 'Tag des Waffenstillstands', "Martyrs' Day": 'Tag der Märtyrer', "National Heroes' Day": 'Tag der Nationalhelden', 'National Heroes Day': 'Tag der Nationalhelden', "Heroes' Day": 'Tag der Helden',
  "Mother's Day": 'Muttertag', "Father's Day": 'Vatertag', "Children's Day": 'Kindertag', 'Youth Day': 'Tag der Jugend', 'Family Day': 'Tag der Familie', 'Carnival Monday': 'Rosenmontag', 'Carnival Tuesday': 'Faschingsdienstag', 'Ash Wednesday': 'Aschermittwoch',
  'Christmas Day (Orthodox)': 'Orthodoxes Weihnachten', 'Orthodox Christmas': 'Orthodoxes Weihnachten', 'Catholic Christmas Day': 'Weihnachten', 'Second day of Christmas': 'Zweiter Weihnachtstag', 'Statehood Day': 'Tag der Staatlichkeit',
  'Unity Day': 'Tag der Einheit', 'Columbus Day': 'Kolumbus-Tag', 'Africa Day': 'Afrikatag', 'Memorial Day': 'Gedenktag', 'Remembrance Day': 'Gedenktag', 'Veterans Day': 'Tag der Veteranen', 'Armed Forces Day': 'Tag der Streitkräfte', 'Army Day': 'Tag der Armee',
  "Workers' Day": 'Tag der Arbeit', "Worker's Day": 'Tag der Arbeit', 'National Holiday': 'Nationalfeiertag', 'Freedom Day': 'Tag der Freiheit', "Presidents' Day": 'Präsidententag', 'Presidents Day': 'Präsidententag', 'Midsummer Eve': 'Mittsommerabend', 'Midsummer Day': 'Mittsommer',
  'Saint Peter and Saint Paul': 'Peter und Paul', 'Assumption of Mary': 'Mariä Himmelfahrt', Assumption: 'Mariä Himmelfahrt', "Saint Patrick's Day": 'St. Patrick’s Day', "Saint George's Day": 'Georgstag', 'Clean Monday': 'Reiner Montag', 'Green Monday': 'Reiner Montag', Annunciation: 'Mariä Verkündigung',
  "Buddha's Birthday": 'Buddhas Geburtstag', 'Mid-Autumn Festival': 'Mittherbstfest', 'Dragon Boat Festival': 'Drachenbootfest', 'Chinese New Year (Spring Festival)': 'Chinesisches Neujahr',
};

function offsetMinutes(tz, date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(date).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(date / 6e4) * 6e4) / 6e4);
}
export function localTime(tz, date = new Date()) {
  const diff = offsetMinutes(tz, date) - offsetMinutes('Europe/Berlin', date), a = Math.abs(diff);
  const span = `${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''} Std.`;
  return {
    clock: new Intl.DateTimeFormat('de-DE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(date),
    day: new Intl.DateTimeFormat('de-DE', { timeZone: tz, weekday: 'long' }).format(date),
    diff, text: diff ? `${span} ${diff > 0 ? 'vor' : 'hinter'} Deutschland` : 'Gleiche Zeit wie in Deutschland',
  };
}

// Deutsche Schukostecker passen in E und F, flache Eurostecker auch in die übrigen europäischen Typen
export function plugAdvice(types) {
  const schuko = types.filter((t) => 'EF'.includes(t)).length;
  if (schuko && types.every((t) => 'CEF'.includes(t))) return 'Deutsche Stecker passen.';
  if (types.some((t) => 'CEF'.includes(t))) return 'Flache Eurostecker passen oft. Nimm sicherheitshalber einen Adapter mit.';
  return 'Du brauchst einen Adapter.';
}
