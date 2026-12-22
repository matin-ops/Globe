// „Meine Länder“: Statistik, Listen und schnelles Abhaken
import { html, useState } from '../../vendor/preact.js';
import { CONTINENTS, WISH, VISITED_COLOR } from '../data.js';
import { Dot, Flag, Icon } from './bits.js';

// Zählt nur Staaten. Gebiete wie Grönland lassen sich markieren, verändern die Quote aber nicht.
export function statistics(countries, entries) {
  const s = { total: 0, visited: 0, want: 0, neutral: 0, no: 0, open: 0, continents: {} };
  for (const name of CONTINENTS) s.continents[name] = { total: 0, visited: 0 };
  for (const [id, c] of Object.entries(countries)) {
    if (c.territory) continue;
    const e = entries[id];
    s.total++; s.continents[c.cont].total++;
    if (e?.visited) { s.visited++; s.continents[c.cont].visited++; }
    if (e?.wish) s[e.wish]++;
    if (!e?.visited && !e?.wish) s.open++;
  }
  s.continentsVisited = CONTINENTS.filter((n) => s.continents[n].visited).length;
  return s;
}

export const FILTERS = [
  { id: 'visited', label: 'Besucht', test: (e) => e?.visited },
  { id: 'want', label: 'Wunschliste', test: (e) => e?.wish === 'want' },
  { id: 'neutral', label: 'Unentschieden', test: (e) => e?.wish === 'neutral' },
  { id: 'no', label: 'Kein Interesse', test: (e) => e?.wish === 'no' },
  { id: 'open', label: 'Noch offen', test: (e) => !e?.visited && !e?.wish },
  { id: 'all', label: 'Alle', test: () => true },
];
const EMPTY = {
  visited: 'Noch nichts abgehakt. Unter „Alle“ kannst du deine Länder in einem Rutsch markieren.',
  want: 'Deine Wunschliste ist leer. Tippe ein Land auf dem Globus an, um es aufzunehmen.',
};

export function Mine({ data, entries, store, stats, filter, setFilter, onOpen, theme }) {
  const [byYear, setByYear] = useState(false);
  const test = FILTERS.find((f) => f.id === filter).test;
  const rows = Object.entries(data.countries).filter(([id, c]) => test(entries[id]) && (!c.territory || entries[id]?.visited || entries[id]?.wish || filter === 'all'))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'de'));
  const groups = new Map();
  const add = (key, row) => groups.set(key, [...(groups.get(key) ?? []), row]);
  if (filter === 'visited' && byYear) {
    for (const row of rows) for (const y of entries[row[0]].years.length ? entries[row[0]].years : ['Ohne Jahr']) add(y, row);
  } else for (const row of rows) add(row[1].cont, row);
  const keys = [...groups.keys()].sort((a, b) => (byYear && filter === 'visited'
    ? (typeof b === 'number' ? b : -1) - (typeof a === 'number' ? a : -1) : CONTINENTS.indexOf(a) - CONTINENTS.indexOf(b)));

  return html`
    <div class="hero">
      <strong>${stats.visited}</strong>
      <p>von ${stats.total} Ländern besucht<small>${Math.round((stats.visited / stats.total) * 100)} % der Welt · ${stats.continentsVisited} von ${CONTINENTS.length} Kontinenten</small></p>
    </div>
    <ul class="bars">
      ${CONTINENTS.map((n) => { const k = stats.continents[n]; return html`<li key=${n}><span>${n}</span>
        <i><b style=${{ width: `${(k.visited / k.total) * 100}%`, background: VISITED_COLOR[theme] }}></b></i><em>${k.visited} / ${k.total}</em></li>`; })}
    </ul>
    <div class="chips" role="group" aria-label="Liste filtern">
      ${FILTERS.map((f) => html`<button key=${f.id} class="chip" aria-pressed=${filter === f.id ? 'true' : 'false'} onClick=${() => setFilter(f.id)}>${f.label}${f.id !== 'all' && html` <b>${stats[f.id]}</b>`}</button>`)}
    </div>
    ${filter === 'visited' && rows.length > 0 && html`<button class="textbtn" onClick=${() => setByYear(!byYear)}>${byYear ? 'Nach Kontinent ordnen' : 'Nach Jahr ordnen'}</button>`}
    ${!rows.length && html`<p class="empty">${EMPTY[filter] ?? 'Hier ist gerade nichts.'}</p>`}
    ${keys.map((key) => html`<section class="group" key=${key}><h3>${key} <span>${groups.get(key).length}</span></h3><ul>
      ${groups.get(key).map(([id, c]) => { const e = entries[id]; return html`<li key=${id} class="row">
        <button class="open" onClick=${() => onOpen(id)}><${Flag} country=${c} /><span>${c.name}${e?.years?.length > 0 && html`<small>${e.years.join(', ')}</small>`}</span>${e?.wish && html`<${Dot} color=${WISH[e.wish].color} />`}</button>
        <button class="tick" aria-pressed=${e?.visited ? 'true' : 'false'} aria-label=${`${c.name} besucht`} onClick=${() => store.update(id, { visited: !e?.visited })}><${Icon} name="check" size=${15} /></button>
      </li>`; })}</ul></section>`)}`;
}
