// Zielfinder: Zeitraum, Interessen und Gewichte wählen, Rangliste ansehen
import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact.js';
import { MONTHS } from '../data.js';
import { CRITERIA, INTERESTS, WEIGHTS, makePeriod, rank, reason } from '../finder.js';
import { cityFlightRatings, flightRatings } from '../flights.js';
import { Flag, Icon, Toggle } from './bits.js';

export function useFinder({ data, warnings, entries, settings, active, net, place }) {
  // Ohne Auswahl: die nächsten drei vollen Monate
  const next = (new Date().getMonth() + 1) % 12;
  const from = settings.from ?? next, to = settings.to ?? (next + 2) % 12;
  const period = useMemo(() => makePeriod(from, to), [from, to]);
  const cities = settings.scope === 'cities' ? data.cities : undefined;
  const flights = useMemo(() => {
    if (!active || !net || !place) return undefined;
    const warned = new Set(Object.entries(data.countries).filter(([id]) => warnings.countries[id]?.[0] === 2).map(([, c]) => c.a2));
    const avoid = (a2) => warned.has(a2);
    return cities ? cityFlightRatings(net, place, cities, avoid) : flightRatings(net, place, data.countries, avoid);
  }, [active, net, place, warnings, cities]);
  const result = useMemo(
    () => (active ? rank({ countries: data.countries, profiles: data.profiles, cities, warnings, entries, period, settings, flights }) : { items: [], out: { warned: [], no: [], stay: [] } }),
    [active, period, warnings, entries, settings, flights],
  );
  return { period, result };
}

export const Stay = ({ stay }) => html`<span class=${`stay ${stay.status}`}><${Icon} name=${{ ok: 'check', short: 'close' }[stay.status] ?? 'alert'} size=${14} />${stay.text}</span>`;
export const regionNames = (item) => item.season.regions.slice(0, 2).map((r) => r.n).join(' or ');

function Hit({ item, entry, onOpen }) {
  const { id, c, city, name, place, score, level, stay, hazards } = item;
  const region = regionNames(item);
  return html`<li><button class="hit" onClick=${(e) => onOpen(id, e)}>
    <span class="hit-no">${place}</span>
    <span class="hit-main">
      <span class="hit-name"><${Flag} country=${c} size=${20} /><b>${name}</b><strong aria-label=${`Score ${score} out of 100`}>${score}</strong></span>
      <i class="meter"><i style=${{ width: `${score}%` }}></i></i>
      ${city && html`<span class="mine-tag">${c.name}</span>`}
      ${region && html`<span class="where">Best region: ${region}</span>`}
      <span class="why">${reason(item)}</span>
      <${Stay} stay=${stay} />
      ${level === 1 && html`<span class="stay short"><${Icon} name="alert" size=${14} />Partial travel warning</span>`}
      ${hazards.length > 0 && html`<span class="stay unknown"><${Icon} name="wind" size=${14} />${hazards.map((h) => h.l).join(', ')}</span>`}
      ${(entry?.wish === 'want' || entry?.visited) && html`<span class="mine-tag">${[entry.wish === 'want' && 'On your wishlist', entry.visited && 'Already visited'].filter(Boolean).join(' · ')}</span>`}
    </span>
  </button></li>`;
}

let lastScroll = 0, lastShown = 10; // damit man nach einem Blick ins Länderprofil an derselben Stelle weiterliest

// Ranglisten und Kostenvergleich teilen sich einen Umschalter
export const Scope = ({ value, onPick }) => html`<div class="scope three" role="group" aria-label="What to show">${[['cities', 'Cities'], ['countries', 'Countries'], ['compare', 'Compare']].map(([id, label]) => html`<button key=${id} aria-pressed=${value === id ? 'true' : 'false'} onClick=${() => onPick(id)}>${label}</button>`)}</div>`;

export function Finder({ store, period, result, entries, flightFrom, onFlights, onOpen, onCompare }) {
  const { finder } = store, { weights, interests } = finder;
  const [shown, setShown] = useState(lastShown);
  const root = useRef();
  const set = (patch) => { lastScroll = 0; store.setFinder(patch); };
  const more = (n) => { lastShown = n; setShown(n); };
  useEffect(() => { root.current.closest('.scroll').scrollTo(0, lastScroll); lastScroll = 0; }, []);
  const show = (id) => { lastScroll = root.current.closest('.scroll').scrollTop; onOpen(id); };
  const month = (key, label) => html`<label><span>${label}</span><select value=${period[key]} onChange=${(e) => set({ from: period.from, to: period.to, [key]: +e.target.value })}>
    ${MONTHS.map((m, i) => html`<option key=${m} value=${i} selected=${i === period[key]}>${m}</option>`)}</select></label>`;
  const { items, out } = result;
  const towns = finder.scope === 'cities';
  const usable = CRITERIA.filter((c) => (c.id !== 'flight' || flightFrom) && (c.id !== 'scene' || towns));
  const most = Math.max(...usable.map((c) => weights[c.id]));
  const count = (n) => `${n} ${towns ? (n === 1 ? 'city' : 'cities') : n === 1 ? 'country' : 'countries'}`;

  return html`<div class="finder" ref=${root}>
    <${Scope} value=${finder.scope} onPick=${(id) => (id === 'compare' ? onCompare() : set({ scope: id }))} />
    <h2>When do you want to go?</h2>
    <div class="span">${month('from', 'From')}${month('to', 'To')}</div>
    <p class="fine">${period.label} · ${period.days} days</p>

    <h2>What are you looking for?</h2>
    <div class="chips" role="group" aria-label="Interests">
      ${Object.entries(INTERESTS).map(([id, label]) => html`<button key=${id} class="chip" aria-pressed=${interests.includes(id) ? 'true' : 'false'}
        onClick=${() => set({ interests: interests.includes(id) ? interests.filter((i) => i !== id) : [...interests, id] })}><${Icon} name=${id} size=${15} />${label}</button>`)}
    </div>

    <details class="fold weights">
      <summary><span>What matters to you?</span><em>${most ? usable.filter((c) => weights[c.id] === most).map((c) => c.label.split(' ')[0]).join(', ') : 'Nothing selected'}</em></summary>
      ${usable.map((c) => html`<label key=${c.id}><span>${c.id === 'flight' ? `Flights from ${flightFrom}` : c.label}<em>${c.id === 'interests' && !interests.length ? 'None selected' : WEIGHTS[weights[c.id]]}</em></span>
        <input type="range" min="0" max=${WEIGHTS.length - 1} value=${weights[c.id]} disabled=${c.id === 'interests' && !interests.length} aria-valuetext=${WEIGHTS[weights[c.id]]}
          style=${{ '--pct': `${(weights[c.id] / (WEIGHTS.length - 1)) * 100}%` }} onInput=${(e) => set({ weights: { ...weights, [c.id]: +e.target.value } })} /></label>`)}
      ${!flightFrom && html`<p class="fine">Flight times do not count yet. To include them, load the flight data and choose your base.</p><button class="textbtn" onClick=${onFlights}>Go to flights</button>`}
    </details>
    <${Toggle} on=${finder.enough} onChange=${(enough) => set({ enough })} icon="passport" label="Only where I can stay long enough" hint="Based on the allowed stay" />

    <h2>Your best matches</h2>
    ${!items.length && html`<p class="empty">No country fits. Choose a shorter period or turn off the filter.</p>`}
    <ol class="hits">${items.slice(0, shown).map((x) => html`<${Hit} key=${x.id} item=${x} entry=${entries[x.id]} onOpen=${show} />`)}</ol>
    ${items.length > shown && html`<button class="show-more" onClick=${() => more(shown + 20)}>Show more</button>`}
    <p class="fine">Left out: ${count(out.warned.length)} with a travel warning${out.no.length ? `, ${count(out.no.length)} you are not interested in` : ''}${out.stay.length ? `, ${count(out.stay.length)} where the allowed stay is too short or unknown` : ''}.</p>
    <p class="fine">Cost, season and interests are rough guides. Safety is based on travel warnings and typical natural hazards, not on crime. Missing internet data counts as slow. Check visa rules before you book.</p>
  </div>`;
}
