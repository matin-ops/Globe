// Erzeugt data/nearby.json: Ausflugsziele rund um die Nomadenstädte aus den „Go next“-Abschnitten von Wikivoyage.
// Aufruf: npm run nearby -- orte.json (Koordinaten aus scripts/nearby-places.py).
// Von Wikivoyage selbst kommen nur die Seiten der Städte. Schnelle Abrufe werden gebremst, das Skript wartet dann wie verlangt.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DAY_KM, WEEKEND_KM, distance } from '../js/nearby.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const API = 'https://en.wikivoyage.org/w/api.php?';
const PER_GROUP = 8, MIN_KM = 4, ENOUGH = 6, FILL_KM = 120;

// Seiten, die bei Wikivoyage anders heißen als bei uns, und Nachbarseiten für Orte mit wenigen Vorschlägen
const PAGES = {
  antigua: ['Antigua Guatemala', 'Guatemala City'], bansko: ['Bansko', 'Blagoevgrad'], canggu: ['Canggu', 'Seminyak', 'Kuta (Bali)', 'Ubud'], chania: ['Chania', 'Rethymno'],
  cluj: ['Cluj-Napoca', 'Turda'], corralejo: ['Corralejo', 'Fuerteventura'], cuenca: ['Cuenca (Ecuador)'], 'da-nang': ['Da Nang', 'Hoi An'],
  'el-zonte': ['El Zonte', 'La Libertad (El Salvador)', 'San Salvador'], ericeira: ['Ericeira', 'Mafra (Portugal)', 'Sintra', 'Lisbon'], florianopolis: ['Florianópolis'],
  funchal: ['Funchal', 'Madeira'], goa: ['Goa'], mauritius: ['Grand Baie', 'Mauritius'], kotor: ['Kotor', 'Budva'], 'kuta-lombok': ['Kuta (Lombok)', 'Lombok'], lagos: ['Lagos (Portugal)'],
  'lake-atitlan': ['Lake Atitlán', 'Panajachel'], 'las-palmas': ['Las Palmas', 'Gran Canaria'], limassol: ['Limassol', 'Paphos', 'Larnaca'], malaga: ['Málaga'], merida: ['Mérida (Mexico)', 'Mérida (Yucatán)'],
  oaxaca: ['Oaxaca (city)', 'Oaxaca de Juárez'], palermo: ['Palermo'], 'puerto-escondido': ['Puerto Escondido'], 'santa-teresa': ['Santa Teresa (Costa Rica)', 'Mal Pais', 'Montezuma'],
  siargao: ['Siargao', 'General Luna', 'Surigao'], sliema: ['Sliema', 'Valletta', 'Malta'], tenerife: ['Tenerife'], ubud: ['Ubud'], weligama: ['Weligama', 'Mirissa', 'Galle'],
  zanzibar: ['Zanzibar', 'Stone Town'], vilnius: ['Vilnius', 'Trakai'], tamarindo: ['Tamarindo', 'Liberia (Costa Rica)'],
};
// Bei Inseln und Regionen stehen die Orte in diesen Abschnitten
const SECTIONS = ['Go next', 'Cities', 'Towns', 'Cities and towns', 'Towns and villages', 'Other destinations'];

const sleep = (s) => new Promise((done) => setTimeout(done, s * 1000));
// Fertige Antworten bleiben einen Tag im temporären Ordner, damit ein abgebrochener Lauf nicht von vorn beginnt
const CACHE = join(tmpdir(), 'my-globe-nearby');
async function ask(params) {
  const url = API + new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  const file = join(CACHE, `${createHash('sha256').update(url).digest('hex')}.json`);
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 864e5) return JSON.parse(readFileSync(file));
  for (let turn = 0; turn < 20; turn++) {
    const res = await fetch(url, { headers: { 'user-agent': 'my-globe-nearby/1.0' }, signal: AbortSignal.timeout(40000) });
    const text = await res.text(), data = res.ok && text.startsWith('{') ? JSON.parse(text) : null;
    if (data?.query) { mkdirSync(CACHE, { recursive: true }); writeFileSync(file, text); await sleep(8); return data; }
    if (data?.error && data.error.code !== 'maxlag') throw new Error(`Wikivoyage: ${data.error.code}, ${data.error.info}`);
    if (!data && res.status !== 429 && res.status < 500) throw new Error(`Wikivoyage: ${res.status}`);
    const wait = Number(res.headers.get('retry-after') ?? 10) + 3 + turn * 2;
    console.warn(`gebremst (${data?.error?.code ?? res.status}), warte ${wait} s`);
    await sleep(wait);
  }
  throw new Error('Wikivoyage bremst weiter. Bitte später noch einmal versuchen, fertige Teile bleiben erhalten.');
}

// Fragt Seiten in Fünfzigergruppen ab. Liefert je gewünschtem Titel die Seite, auch über Weiterleitungen.
async function pages(titles, params) {
  const found = new Map(), all = [...new Set(titles)];
  for (let i = 0; i < all.length; i += 50) {
    const { query } = await ask({ action: 'query', redirects: '1', titles: all.slice(i, i + 50).join('|'), ...params });
    const next = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])].map((x) => [x.from, x.to]));
    const byTitle = new Map(query.pages.map((p) => [p.title, p]));
    for (const title of all.slice(i, i + 50)) {
      let t = title;
      for (let n = 0; next.has(t) && n < 5; n++) t = next.get(t);
      const page = byTitle.get(t);
      if (page && !page.missing) found.set(title, page);
    }
  }
  return found;
}

export function section(text, name) {
  const parts = text.split(/^==(?!=)\s*(.*?)\s*==\s*$/m);
  for (let i = 1; i < parts.length; i += 2) if (parts[i].toLowerCase() === name.toLowerCase()) return parts[i + 1];
  return '';
}

// Wikitext in lesbaren Text verwandeln
export function plain(text) {
  let s = text.replace(/<!--[\s\S]*?-->|<ref[\s\S]*?(?:<\/ref>|\/>)/g, '').replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '');
  s = s.replace(/\{\{(km|mi|m|ft)\|([\d.,]+)[^}]*\}\}/gi, '$2 $1');
  for (let n = 0; n < 3; n++) s = s.replace(/\{\{[^{}]*\}\}/g, '');
  return s.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1').replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&amp;/g, '&').replace(/[[\]{}<>|]/g, '').replace(/\s+/g, ' ').trim();
}

// Kürzt auf den ersten Satz und höchstens 110 Zeichen, ohne ein Wort zu zerschneiden
export function brief(text, max = 110) {
  let s = text.replace(/^[\s—–:,.;-]+/, '').replace(/\s*\(\s*\)/g, '');
  const stop = s.search(/(?<!\b(?:St|Mt|approx|ca|Dr|e\.g|i\.e|min|hr|Rte|No))[.;!](?=\s|$)/);
  if (stop > 14) s = s.slice(0, stop);
  if (s.length > max) s = `${s.slice(0, max).replace(/[\s,–—(-]+\S*$/, '')}…`;
  s = s.replace(/[\s.,;:–—-]+$/, '');
  return s.length > 7 ? s[0].toUpperCase() + s.slice(1) : '';
}

// Ziele eines Abschnitts: je Listenpunkt der erste Link, dazu die Beschreibung dahinter
export function targets(text) {
  const out = [];
  for (const line of text.replace(/\{\{(?:marker|listing|go|see)\b[^{}]*?\|\s*name\s*=\s*(\[\[[^\]]*\]\])[^{}]*\}\}/gi, '$1').split('\n')) {
    if (!/^\*/.test(line)) continue;
    const link = line.match(/\[\[(?!File:|Image:|:|w:)([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/i);
    if (!link) continue;
    // Links mitten in einem Satz nennen oft nur nebenbei einen Ort, die Beschreibung passt dann nicht dazu
    const before = plain(line.slice(1, link.index)).replace(/^[*\s]+/, ''), own = before.length < 4;
    const rest = plain(line.slice(link.index + link[0].length));
    out.push({ title: link[1].trim().replace(/_/g, ' '), label: link[2]?.trim(), text: own && /^[\s'"”)]*(?:\([^)]*\)\s*)?[—–:,.-]/.test(rest) ? brief(rest.replace(/^[\s'"”)]*\([^)]*\)/, '')) : '' });
  }
  return out;
}

async function main() {
  const { cities } = read('cities.json');
  const wanted = Object.fromEntries(Object.entries(cities).map(([id, c]) => [id, PAGES[id] ?? [c.name]]));
  const source = await pages(Object.values(wanted).flat(), { prop: 'revisions', rvprop: 'content', rvslots: 'main' });
  const lists = {};
  for (const [id, titles] of Object.entries(wanted)) {
    lists[id] = titles.flatMap((t) => {
      const text = source.get(t)?.revisions?.[0].slots.main.content ?? '';
      if (!text) console.warn(`${id}: Seite „${t}“ fehlt`);
      return SECTIONS.flatMap((name, i) => (i && t === titles[0] && titles.length === 1 && section(text, 'Go next').length > 600 ? [] : targets(section(text, name))));
    });
  }
  const places = JSON.parse(readFileSync(process.argv[2]));
  const countries = new Set(Object.values(read('countries.json').countries).filter((c) => !c.territory).map((c) => c.name));
  const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').toLowerCase().replace(/[^a-z0-9()]/g, '');
  const bySimple = new Map(Object.keys(places).map((t) => [simple(t), t]));
  // Links zeigen oft auf Weiterleitungen wie „Brac“, die Quelle kennt nur „Brač“. Dann hilft der sichtbare Linktext.
  const find = ({ title, label }) => [title, label, bySimple.get(simple(title)), label && bySimple.get(simple(label))].find((t) => t && Object.hasOwn(places, t));

  // „Sintra is a town …“ → „A town …“
  const intro = (title) => { const m = plain(places[title][3]).match(/^.*?\b(?:is|are|was) (.*)$/); return m && /^(an?|the|one|two|located|also|known|home|europe|jordan)\b/i.test(m[1]) ? brief(m[1]) : ''; };

  const out = {};
  for (const [id, list] of Object.entries(lists)) {
    const { ll, name } = cities[id], seen = new Set(), groups = [[], []];
    for (const item of list) {
      const title = find(item);
      if (!title || seen.has(title) || countries.has(title) || name.includes(title)) continue;
      seen.add(title);
      const km = Math.round(distance(ll, places[title]));
      if (km < MIN_KM || km > WEEKEND_KM) continue;
      groups[km <= DAY_KM ? 0 : 1].push([title, ...places[title].slice(0, 2), item.text || intro(title)]);
    }
    // Zu wenige Vorschläge: die Orte in der Nähe mit den ausführlichsten Seiten ergänzen
    const missing = ENOUGH - groups.flat().length;
    if (missing > 0) {
      const extra = Object.entries(places).filter(([t, p]) => p[2] && !seen.has(t) && !countries.has(t) && !name.includes(t.replace(/ \(.*/, '')) && !/airport|province|lowlands|plains|region/i.test(t))
        .map(([t, p]) => ({ t, p, km: Math.round(distance(ll, p)) })).filter((x) => x.km >= 8 && x.km <= FILL_KM).sort((a, b) => b.p[2] - a.p[2]).slice(0, missing);
      for (const { t, p, km } of extra) groups[km <= DAY_KM ? 0 : 1].push([t, p[0], p[1], intro(t)]);
    }
    // Reihenfolge von Wikivoyage entscheidet, wer bei vielen Zielen bleibt. Angezeigt wird nach Entfernung.
    out[id] = groups.flatMap((g) => g.slice(0, PER_GROUP));
  }
  const body = Object.entries(out).map(([id, rows]) => `${JSON.stringify(id)}:[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]`).join(',\n');
  writeFileSync(new URL('../data/nearby.json', import.meta.url), `{\n"meta":${JSON.stringify({ checked: new Date().toISOString().slice(0, 10), source: 'Wikivoyage', license: 'CC BY-SA 4.0' })},\n"cities":{\n${body}\n}}\n`);
  for (const [id, rows] of Object.entries(out)) if (rows.length < 4) console.warn(`${id}: nur ${rows.length} Ziele`);
  console.log(`${Object.values(out).flat().length} Ziele für ${Object.keys(out).length} Städte`);
}

if (process.argv[1] === new URL(import.meta.url).pathname) await main();
