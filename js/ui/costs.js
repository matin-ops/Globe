// Lebenshaltungskosten einer Stadt, Airbnb-Suche und Städtevergleich
import { html, useState } from '../../vendor/preact.js';
import { formatDate, MONTHS_SHORT } from '../data.js';
import { euro } from '../city.js';
import { ITEMS, MAX_COMPARE, OWN, airbnbUrl, cityCosts, cleanOwn } from '../costs.js';
import { isoDay } from '../live.js';
import { addMonths, toDay, validDate } from '../trip.js';
import { Flag, Icon } from './bits.js';

const show = (item, value) => (item.plain ? value : value === 0 ? 'Free' : euro(value));
const monthYear = (iso) => { const [y, m] = iso.split('-'); return `${MONTHS_SHORT[m - 1]} ${y}`; };

const SOURCES = html`<a href="https://www.mundevo.com/cost-of-living-index" target="_blank" rel="noopener">Mundevo</a>, <a href="https://nostos.navoy.io/data" target="_blank" rel="noopener">Nostos</a> with WhereToEmigrate, <a href="https://getwherenext.com/data/cost-of-living-2026" target="_blank" rel="noopener">WhereNext</a> and <a href="https://insideairbnb.com" target="_blank" rel="noopener">Inside Airbnb</a> (all CC BY 4.0)`;

function OwnNumbers({ own, onSave, onClose }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(OWN.map((id) => [id, own?.[id] ?? ''])));
  const save = (e) => {
    e.preventDefault();
    onSave(cleanOwn(Object.fromEntries(OWN.filter((id) => draft[id] !== '').map((id) => [id, +draft[id]]))));
    onClose();
  };
  return html`<form class="own" onSubmit=${save}>
    ${ITEMS.filter((x) => OWN.includes(x.id)).map(({ id, label }) => html`<label key=${id}><span>${label}</span>
      <input type="number" inputmode="numeric" min="0" max="20000" step="1" placeholder="€ a month" value=${draft[id]} onInput=${(e) => setDraft({ ...draft, [id]: e.target.value })} /></label>`)}
    <p class="fine">In euros per month. Your numbers replace ours. Leave a field empty to go back. They stay in this browser and in your backup file.</p>
    <div><button type="button" class="chip" onClick=${onClose}>Cancel</button><button class="chip" aria-pressed="true">Save</button></div>
  </form>`;
}

export function Costs({ city, own, onSave, onCompare }) {
  const [editing, setEditing] = useState(false), costs = cityCosts(city, own);
  return html`<section class="block costs"><h2>Cost of living</h2>
    <dl>${ITEMS.filter((x) => x.id !== 'airbnb').map((x) => { const c = costs[x.id]; return html`<div key=${x.id}>
      <dt>${x.label}<small>${c ? c.note : 'No data yet'}</small></dt><dd class=${c ? '' : 'none'}>${c ? (c.rough ? '~' : '') + show(x, c.value) : '–'}</dd></div>`; })}</dl>
    ${editing ? html`<${OwnNumbers} own=${own} onSave=${onSave} onClose=${() => setEditing(false)} />`
      : html`<button class="textbtn" onClick=${() => setEditing(true)}>${own ? 'Edit your numbers' : 'Enter your own numbers'}</button>`}
    <button class="wide" onClick=${onCompare}><${Icon} name="coins" size=${17} />Compare with other cities</button>
  </section>`;
}

const LENGTHS = [1, 2, 3];
// Vorschlag für den Zeitraum: die Reiseroute, sonst der Zeitraum des Zielfinders, sonst der nächste Monatserste
export function Airbnb({ city, country, meta, planned, start }) {
  const today = isoDay(new Date()), first = addMonths(`${today.slice(0, 7)}-01`, 1);
  const known = planned && planned.from >= today;
  const [stay, setStay] = useState(() => (known ? { from: planned.from, to: planned.to } : { from: start >= today ? start : first, months: 1 }));
  const to = stay.to ?? addMonths(stay.from, stay.months), prices = city.costs?.airbnb;
  return html`<section class="block"><h2>Airbnb</h2>
    ${prices ? html`<p class="typical"><b>${euro(prices[1])}</b> a month is typical</p>
      <p class="fine">Half of the offers cost ${euro(prices[0])} to ${euro(prices[2])}. Based on ${prices[3].toLocaleString('en-GB')} whole flats with up to 1 bedroom, asked for about a month in ${monthYear(meta.airbnb)}. Prices change with the season.</p>`
      : html`<p class="fine">No monthly prices for this city in the free data. The search shows current prices.</p>`}
    <div class="stay-pick">
      <label><span>Arrive</span><input type="date" min=${today} value=${stay.from} onChange=${(e) => {
        const from = e.target.value;
        if (!validDate(from) || from < today) { e.target.value = stay.from; return; }
        setStay({ from, months: stay.months ?? 1 });
      }} /></label>
      <div class="chips" role="group" aria-label="Length of stay">${LENGTHS.map((n) => html`<button key=${n} class="chip" aria-pressed=${to === addMonths(stay.from, n) ? 'true' : 'false'} onClick=${() => setStay({ from: stay.from, months: n })}>${n} ${n === 1 ? 'month' : 'months'}</button>`)}</div>
    </div>
    <a class="wide" href=${airbnbUrl({ name: city.name, country, from: stay.from, to })} target="_blank" rel="noopener">Search on Airbnb<${Icon} name="link" size=${15} /></a>
    <p class="fine">${formatDate(stay.from)} to ${formatDate(to)}, ${toDay(to) - toDay(stay.from)} nights${known && stay.to ? ', from your trip' : ''}.</p>
  </section>`;
}

/* ---------- Vergleich ---------- */

export function Compare({ data, store, picker, onOpen }) {
  const ids = store.compare.filter((id) => data.cities[id]);
  const set = (list) => store.setCompare(list);
  const towns = ids.map((id) => ({ id, city: data.cities[id], costs: cityCosts(data.cities[id], store.get(id).costs) }));
  return html`<div class="compare">
    <h2>Compare living costs</h2>
    ${ids.length > 0 && html`<ul class="chosen">${towns.map(({ id, city }) => html`<li key=${id}>
      <button onClick=${() => onOpen(id)}><${Flag} country=${data.countries[city.c]} size=${20} /><b>${city.name}</b></button>
      <button class="round" aria-label=${`Remove ${city.name}`} onClick=${() => set(ids.filter((x) => x !== id))}><${Icon} name="close" size=${15} /></button></li>`)}</ul>`}
    ${ids.length < MAX_COMPARE ? picker({ label: ids.length ? 'Add another city' : 'Which city do you want to compare?', skip: ids, onPick: (id) => set([...ids, id]) })
      : html`<p class="fine">You can compare up to ${MAX_COMPARE} cities. Remove one to add another.</p>`}
    ${ids.length === 0 && html`<p class="empty">Pick two or more cities to see rent, groceries, transport and Airbnb prices side by side.</p>`}
    ${ids.length > 0 && ITEMS.map((x) => {
      const values = towns.map((t) => t.costs[x.id]?.value).filter((v) => v != null);
      if (!values.length) return null;
      const top = Math.max(...values), low = Math.min(...values), notes = [...new Set(towns.map((t) => t.costs[x.id]?.note).filter(Boolean))];
      return html`<section key=${x.id} class="metric"><h3>${x.label}</h3>
        <ul>${towns.map(({ id, city, costs }) => { const c = costs[x.id], best = c && values.length > 1 && low < top && c.value === low;
          return html`<li key=${id} class=${best ? 'best' : ''}><span>${city.name}</span>
            <i>${c && html`<b style=${{ width: `${top ? Math.max(2, (c.value / top) * 100) : 2}%` }}></b>`}</i>
            <em>${c ? `${c.rough ? '~' : ''}${show(x, c.value)}` : 'No data'}</em>
            ${notes.length > 1 && c && html`<small>${c.note}</small>`}</li>`; })}</ul>
        ${notes.length === 1 && html`<p class="fine">${notes[0]}</p>`}</section>`;
    })}
    ${ids.length > 0 && html`<p class="fine">Green marks the lowest value. Groceries are averages for the whole country, so cities in one country look the same. City-average rents are usually lower than city-centre rents. As of ${formatDate(data.costMeta.checked)}. Sources: ${SOURCES}.</p>`}
  </div>`;
}
