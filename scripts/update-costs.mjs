// Baut data/costs.json aus freien Quellen: Miete, Lebensmittel, Nahverkehr, Kostenindex und Airbnb-Monatspreise.
// Von Hand starten, etwa einmal im Quartal: npm run costs. Lädt rund 350 MB von Inside Airbnb, daher nicht im Tagesablauf.
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const NOSTOS = 'https://nostos.navoy.io/data/nomad-cities-2026.json';
const MUNDEVO = 'https://huggingface.co/datasets/mundevo/mundevo-cost-of-living-index/resolve/main/data/';
const WHERENEXT = 'https://getwherenext.com/api/data/cost-of-living';
const AIRBNB = 'https://insideairbnb.com/get-the-data/';
const file = (name) => new URL(`../data/${name}`, import.meta.url);

// Andere Schreibweise bei Mundevo
const MUNDEVO_NAME = { marrakesh: 'marrakech', cebu: 'cebu', bengaluru: 'bangalore' };
// Datensatz bei Inside Airbnb und seine Währung, dazu unsere Städte darin
const AIRBNB_SETS = {
  'buenos-aires': ['ARS', 'buenos-aires'], 'rio-de-janeiro': ['BRL', 'rio'], 'são-paulo': ['BRL', 'sao-paulo'], santiago: ['CLP', 'santiago'],
  'hong-kong': ['HKD', 'hong-kong'], bogotá: ['COP', 'bogota'], prague: ['CZK', 'prague'], athens: ['EUR', 'athens'], crete: ['EUR', 'chania'],
  budapest: ['HUF', 'budapest'], rome: ['EUR', 'rome'], sicily: ['EUR', 'palermo'], tokyo: ['JPY', 'tokyo'], nairobi: ['KES', 'nairobi'], riga: ['EUR', 'riga'],
  malta: ['EUR', 'sliema'], 'mexico-city': ['MXN', 'mexico-city'], lisbon: ['EUR', 'lisbon', 'ericeira'], porto: ['EUR', 'porto'], singapore: ['SGD', 'singapore'],
  'cape-town': ['ZAR', 'cape-town'], malaga: ['EUR', 'malaga'], sevilla: ['EUR', 'seville'], barcelona: ['EUR', 'barcelona'], madrid: ['EUR', 'madrid'],
  valencia: ['EUR', 'valencia'], taipei: ['TWD', 'taipei'], bangkok: ['THB', 'bangkok'], istanbul: ['TRY', 'istanbul'],
};
export const MIN_OFFERS = 30; // darunter ist ein Mittelwert zu wackelig

/* ---------- Rechnen ---------- */

// Liefert Zeile für Zeile, damit auch die großen Airbnb-Dateien in den Speicher passen
export function* parseCsv(text) {
  let head = null, row = [], at = 0;
  while (at < text.length) {
    let cell, end;
    if (text[at] === '"') {
      end = at + 1;
      while ((end = text.indexOf('"', end)) >= 0 && text[end + 1] === '"') end += 2;
      if (end < 0) throw new Error('CSV: Anführungszeichen nicht geschlossen');
      cell = text.slice(at + 1, end).replaceAll('""', '"'); end++;
    } else {
      end = at;
      while (end < text.length && text[end] !== ',' && text[end] !== '\n' && text[end] !== '\r') end++;
      cell = text.slice(at, end);
    }
    row.push(cell);
    if (text[end] === ',') { at = end + 1; if (at < text.length) continue; row.push(''); }
    at = text.indexOf('\n', end) + 1 || text.length;
    if (!head) head = row; else yield Object.fromEntries(head.map((h, i) => [h, row[i] ?? '']));
    row = [];
  }
}
export function quantile(sorted, q) {
  const at = (sorted.length - 1) * q, i = Math.floor(at);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (at - i);
}
const median = (list) => quantile([...list].sort((a, b) => a - b), 0.5);
const km = ([lon, lat], [x, y]) => 111.2 * Math.hypot((lon - x) * Math.cos((lat * Math.PI) / 180), lat - y);
const plain = (s) => s.replace(/\(.*?\)/g, '').normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
const round = (v, step = 10) => Math.round(v / step) * step;

// Ganze Wohnungen bis ein Schlafzimmer, abgefragt für 28 bis 31 Nächte: Ort und Preis für 30 Nächte
export function monthlyStays(rows) {
  const out = [];
  for (const r of rows) {
    if (r.room_type !== 'Entire home/apt' || !['0', '1', '0.0', '1.0'].includes(r.bedrooms)) continue;
    const n = (Date.parse(r.price_quote_checkout_date) - Date.parse(r.price_quote_checkin_date)) / 864e5, total = +r.price_quote_total_price.replace(/[^\d.]/g, '');
    if (n >= 28 && n <= 31 && total > 0) out.push({ ll: [+r.longitude, +r.latitude], price: (total / n) * 30 });
  }
  return out;
}
const near = (stays, ll) => stays.filter((s) => km(ll, s.ll) <= 15).map((s) => s.price).sort((a, b) => a - b);

/* ---------- Laden ---------- */

async function load(url, seconds = 120) {
  const res = await fetch(url, { signal: AbortSignal.timeout(seconds * 1000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
}
const json = async (url) => (await load(url)).json();
const csv = async (url) => [...parseCsv(await (await load(url)).text())];
async function rates(date) {
  const list = await json(`https://api.frankfurter.dev/v2/rates?base=EUR${date ? `&date=${date}` : ''}`);
  return Object.fromEntries([['EUR', 1], ...list.map((r) => [r.quote, r.rate])]);
}

async function airbnb(cities) {
  const page = await (await load(AIRBNB)).text(), out = {}, dates = [];
  const urls = [...new Set(page.match(/https?:\/\/data\.insideairbnb\.com\/[^"\\<>]+\/data\/listings\.csv\.gz/g))].map(decodeURIComponent);
  const queue = Object.entries(AIRBNB_SETS);
  const worker = async () => {
    for (let job; (job = queue.shift());) {
      const [set, [currency, ...ids]] = job, hits = urls.filter((u) => new RegExp(`/${set}/\\d{4}-`).test(u));
      if (!hits.length) { console.warn(`Inside Airbnb: ${set} fehlt`); continue; }
      const url = hits.sort().at(-1), date = url.match(/\d{4}-\d\d-\d\d/)[0];
      const stays = monthlyStays(parseCsv(gunzipSync(Buffer.from(await (await load(encodeURI(url))).arrayBuffer())).toString('utf8'))), rate = (await rates(date))[currency];
      for (const id of ids) {
        const offers = near(stays, cities[id].ll);
        if (offers.length < MIN_OFFERS) continue;
        out[id] = [...[0.25, 0.5, 0.75].map((q) => round(quantile(offers, q) / rate)), offers.length];
        dates.push(date);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { offers: out, date: dates.sort()[0].slice(0, 7) };
}

async function main() {
  const { cities } = JSON.parse(await readFile(file('cities.json'), 'utf8')), { countries } = JSON.parse(await readFile(file('countries.json'), 'utf8'));
  for (const [, ...ids] of Object.values(AIRBNB_SETS)) for (const id of ids) if (!cities[id]) throw new Error(`Stadt ${id} gibt es nicht`);
  const [nostos, basket, lines, whereNext, today] = await Promise.all([json(NOSTOS), csv(`${MUNDEVO}cost-of-living-index.csv`), csv(`${MUNDEVO}cost-of-living-index-sources.csv`), json(WHERENEXT), rates()]);
  const { offers, date: airbnbDate } = await airbnb(cities);

  // Länder: Preisniveau und Lebensmittel. Mundevo nennt Beträge, WhereNext nur Verhältnisse. Der gemeinsame Teil liefert den Umrechnungsfaktor.
  const levels = Object.fromEntries(Object.values(whereNext).filter(Array.isArray).find((l) => l[0]?.price_level_us_100).map((r) => [r.country_code, r]));
  const euro = (r) => +r.value / today[r.unit.split(' ')[0]], food = {};
  for (const r of lines) if (r.component === 'food' && r.iso2 !== 'US') food[r.iso2] ??= euro(r);
  const factor = median(Object.keys(food).filter((a2) => levels[a2]).map((a2) => food[a2] / levels[a2].groceries_us_100));

  const towns = Object.fromEntries(basket.map((r) => [plain(r.city), r]));
  const line = (slug, component) => lines.find((r) => r.city_slug === slug && r.component === component);
  const found = Object.entries(cities).map(([id, c]) => [id, c, towns[MUNDEVO_NAME[id] ?? plain(c.name)]]);
  // Kostenindex: wo Mundevo keinen hat, aus unserem Monatsbudget geschätzt
  const perEuro = median(found.filter(([, , m]) => m).map(([, c, m]) => +m.cost_index / c.cost));
  const usd = {}, out = {};
  for (const [id, c, m] of found) {
    const closest = nostos.cities.map((x) => [km(c.ll, [x.lng, x.lat]), x]).sort((a, b) => a[0] - b[0])[0], centre = closest[0] < 15 && closest[1].metrics.cost.rent1brUsd;
    const item = {};
    if (centre?.value) {
      const from = nostos.sources.find((s) => s.id === centre.sourceId).retrieved;
      usd[from] ??= (await rates(from)).USD;
      item.rent = round(centre.value / usd[from]);
    } else if (m) Object.assign(item, { rent: round(euro(line(m.slug, 'rent'))), wide: line(m.slug, 'rent').tier === 'estimated' ? 2 : 1 });
    const { a2 } = countries[c.c], groceries = food[a2] ?? (levels[a2] && levels[a2].groceries_us_100 * factor);
    if (groceries) item.food = round(groceries);
    if (m) item.transit = Math.round(euro(line(m.slug, 'transport')));
    Object.assign(item, m ? { index: +m.cost_index } : { index: Math.round(c.cost * perEuro), est: true });
    if (offers[id]) item.airbnb = offers[id];
    out[id] = item;
  }
  const germany = levels.DE.price_level_us_100, byCountry = {};
  for (const [id, c] of Object.entries(countries)) if (levels[c.a2]) byCountry[id] = Math.round((levels[c.a2].price_level_us_100 / germany) * 100);

  const block = (map) => Object.entries(map).map(([id, v]) => `${JSON.stringify(id)}:${JSON.stringify(v)}`).join(',\n');
  const meta = { checked: new Date().toISOString().slice(0, 10), airbnb: airbnbDate };
  await writeFile(file('costs.json'), `{\n"meta":${JSON.stringify(meta)},\n"countries":{\n${block(byCountry)}\n},\n"cities":{\n${block(out)}\n}}\n`);
  const count = (f) => Object.values(out).filter(f).length;
  console.log(`Länder ${Object.keys(byCountry).length}. Städte: Zentrumsmiete ${count((x) => x.rent && !x.wide)}, Stadtmiete ${count((x) => x.wide)}, Lebensmittel ${count((x) => x.food)}, Nahverkehr ${count((x) => x.transit)}, Index ${count((x) => !x.est)}, Airbnb ${count((x) => x.airbnb)}`);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
