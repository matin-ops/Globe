// Reiseroute als Kalenderdatei (iCalendar, RFC 5545): Aufenthalte, Reisetage, Fristen, Reisepass. Ohne Oberfläche.
import { parseStay } from './finder.js';
import { addMonths, toDay, toIso, validDate } from './trip.js';
import { formatDate } from './data.js';

const PASSPORT_MONTHS = 6; // so lange muss der Pass in vielen Ländern noch gültig sein
const WARN_DAYS = 14;
const ROLLING = 180;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const free = (c) => c.visa?.[0] === 'eu' || c.a2 === 'DE'; // dort genügt ein gültiger Ausweis, ohne Frist

// Letzter erlaubter Tag je Aufenthalt in einem Land. Der Anreisetag zählt mit.
// Bei Ländern mit rund 90 Tagen gilt oft „90 in 180 Tagen“. Dann zählen vorsichtshalber frühere Tage dieser Route mit.
export function deadlines(countries) {
  return countries.flatMap(({ id, c, runs }) => {
    if (free(c)) return [];
    const stay = parseStay(c.visa?.[1]);
    if (!stay) return [];
    return runs.map((run, n) => {
      const limit = stay.days ?? toDay(addMonths(toIso(run.start), stay.months)) - run.start;
      const rolling = limit >= 85 && limit <= 92, before = runs.slice(0, n);
      const inWindow = (day) => before.reduce((sum, r) => sum + Math.max(0, r.start + r.days - Math.max(r.start, day - ROLLING + 1)), 0);
      let last = run.start + limit - 1;
      if (rolling && before.length) { last = run.start - 1; while (last - run.start + 1 < limit && last - run.start + 2 + inWindow(last + 1) <= limit) last++; }
      return { id, c, n, start: run.start, end: run.start + run.days - 1, last: Math.max(last, run.start), limit, used: last < run.start, shared: rolling && inWindow(run.start) > 0, allowed: stay.days ? plural(stay.days, 'day') : plural(stay.months, 'month') };
    });
  });
}

// Ab wann der Pass für viele Länder zu kurz gültig ist und welche Station das zuerst trifft
export function passportCheck(until, stops) {
  if (!validDate(until)) return null;
  const from = addMonths(until, -PASSPORT_MONTHS);
  return { until, from, stop: stops.find((s) => s.to > from && !free(s.c)) ?? null, expired: stops.find((s) => s.to > until) ?? null };
}

function events({ stops, countries, passport, visaDate }, today) {
  const out = [], seen = new Map();
  const add = (uid, from, to, title, text, alarms = []) => { if (to >= today) out.push({ uid, from, to, title, text, alarms }); };
  stops.forEach((s, i) => {
    // Kennung ohne Datum: Beim erneuten Einlesen verschieben viele Kalender den Termin, statt ihn doppelt anzulegen
    const nth = (seen.get(s.place) ?? 0) + 1, id = `${s.place}-${nth}`, prev = stops[i - 1], next = stops[i + 1];
    seen.set(s.place, nth);
    const arrive = toDay(s.from), leave = toDay(s.to), where = s.city ? `${s.name}, ${s.c.name}` : s.name;
    add(`stay-${id}`, arrive, leave, `Stay in ${s.name}`, `${where}. ${plural(s.nights, 'night')}.`);
    add(`arrive-${id}`, arrive, arrive, prev && s.gap === 0 ? `Travel from ${prev.name} to ${s.name}` : `Arrive in ${s.name}`, where, [7, 1]);
    if (!next || next.gap !== 0) add(`leave-${id}`, leave, leave, `Leave ${s.name}`, where, [7, 1]);
  });
  for (const d of deadlines(countries)) {
    const text = [
      d.used ? 'Your allowed days may already be used up by earlier visits on this trip.' : `${d.allowed} allowed without a longer visa, counted from ${formatDate(toIso(d.start))} with the arrival day.`,
      d.shared && !d.used && 'Days from earlier visits on this trip are included, in case a rule such as 90 days in any 180 applies.',
      d.end > d.last && `Your plan is ${plural(d.end - d.last, 'day')} longer than that.`,
      `Based on visa rules as of ${formatDate(visaDate)} for a German passport. Visits before this trip are not counted. Check the stamp in your passport and the official rules.`,
    ].filter(Boolean).join(' ');
    add(`limit-${d.id}-${d.n + 1}`, d.last, d.last, `Last allowed day in ${d.c.name}`, text, [3]);
    if (d.last - WARN_DAYS > d.start) add(`limit-soon-${d.id}-${d.n + 1}`, d.last - WARN_DAYS, d.last - WARN_DAYS, `${WARN_DAYS} days left in ${d.c.name}`, text, [0]);
  }
  if (validDate(passport)) {
    const until = toDay(passport), short = toDay(addMonths(passport, -PASSPORT_MONTHS)), renew = toDay(addMonths(passport, -PASSPORT_MONTHS - 3));
    const text = `Your passport is valid until ${formatDate(passport)}. Many countries ask for ${PASSPORT_MONTHS} more months when you enter.`;
    add('passport-renew', renew, renew, 'Renew your passport', text, [0]);
    add('passport-short', short, short, `Passport: only ${PASSPORT_MONTHS} months left`, text, [0]);
    add('passport-end', until, until, 'Passport expires', text, [30]);
  }
  return out;
}

const escape = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// Zeilen dürfen höchstens 75 Bytes lang sein, Fortsetzungen beginnen mit einem Leerzeichen
export function fold(line) {
  const size = (s) => new TextEncoder().encode(s).length, out = [];
  let part = '';
  for (const char of line) {
    if (size(part + char) > 75) { out.push(part); part = ' '; }
    part += char;
  }
  return [...out, part].join('\r\n');
}

// input: { stops, countries } aus analyse(), dazu passport (oder null), visaDate und version (Zeitpunkt der letzten Änderung in ms)
export function tripCalendar(input, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), basic = (day) => toIso(day).replaceAll('-', '');
  // Eine höhere Nummer sagt dem Kalender, dass diese Fassung neuer ist
  const sequence = Math.floor(now / 1000);
  const today = Math.floor((now - now.getTimezoneOffset() * 6e4) / 864e5);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//my globe//Trip//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:my globe trip'];
  const list = events(input, today);
  for (const e of list) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@my-globe`, `DTSTAMP:${stamp}`, `SEQUENCE:${sequence}`, `DTSTART;VALUE=DATE:${basic(e.from)}`, `DTEND;VALUE=DATE:${basic(e.to + 1)}`,
      `SUMMARY:${escape(e.title)}`, `DESCRIPTION:${escape(e.text)}`, 'TRANSP:TRANSPARENT');
    // Ganztägige Termine beginnen um Mitternacht, erinnert wird um 9 Uhr
    for (const days of e.alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(e.title)}`, `TRIGGER:${days ? `-P${days - 1}DT15H` : 'PT9H'}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return { text: `${lines.map(fold).join('\r\n')}\r\n`, count: list.length };
}
