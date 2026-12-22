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
  [0, 'Clear', 'sun'], [1, 'Mostly clear', 'sun'], [2, 'Partly cloudy', 'cloud'], [3, 'Cloudy', 'cloud'], [48, 'Fog', 'cloud'], [57, 'Drizzle', 'rain'],
  [67, 'Rain', 'rain'], [77, 'Snow', 'snow'], [82, 'Rain showers', 'rain'], [86, 'Snow showers', 'snow'], [99, 'Thunderstorm', 'storm'],
];
export const weatherText = (code, night) => { const [, label, icon] = WEATHER.find(([max]) => code <= max) ?? [0, 'Unknown', 'cloud']; return { label, icon: night && icon === 'sun' ? 'moon' : icon }; };

// Liefert null, wenn die Quelle das Land nicht kennt. „holidays:“ war der Schlüssel mit den deutschen Namen.
const loadYear = (a2, year) => cached(`holidays-en:${a2}:${year}`, 30 * DAY, 400 * DAY, async () => {
  const rows = await get(`https://date.nager.at/api/v3/PublicHolidays/${year}/${a2}`);
  return rows && rows.filter((r) => r.types.includes('Public')).map((r) => [r.date, r.name, r.global]);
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
function offsetMinutes(tz, date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(date).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(date / 6e4) * 6e4) / 6e4);
}
export function localTime(tz, date = new Date()) {
  const diff = offsetMinutes(tz, date) - offsetMinutes('Europe/Berlin', date), a = Math.abs(diff);
  const span = [a >= 60 && `${Math.floor(a / 60)}h`, a % 60 && `${a % 60}m`].filter(Boolean).join(' ');
  return {
    clock: new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(date),
    day: new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long' }).format(date),
    diff, text: diff ? `${span} ${diff > 0 ? 'ahead of' : 'behind'} Germany` : 'Same time as in Germany',
  };
}

// Deutsche Schukostecker passen in E und F, flache Eurostecker auch in die übrigen europäischen Typen
export function plugAdvice(types) {
  const schuko = types.filter((t) => 'EF'.includes(t)).length;
  if (schuko && types.every((t) => 'CEF'.includes(t))) return 'German plugs fit.';
  if (types.some((t) => 'CEF'.includes(t))) return 'Flat Europlugs often fit. Take an adapter to be safe.';
  return 'You need an adapter.';
}
