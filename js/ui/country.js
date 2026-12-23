// Detailansicht eines Landes
import { html, useEffect, useState } from '../../vendor/preact.js';
import { euro } from '../city.js';
import { priceClass, priceLevel } from '../costs.js';
import { MONTHS, MONTHS_SHORT, VISA, WISH, formatDate, speedClass, temperature, visaText } from '../data.js';
import { WISHES } from '../store.js';
import { Dot, Flag, Icon, MonthStrip } from './bits.js';
import { Fit, Holidays, Money, Now, Offers, Practical } from './profile.js';

const WARN_TEXT = {
  2: ['Travel warning', 'The German Foreign Office warns against travel to this country.'],
  1: ['Partial travel warning', 'A travel warning applies to parts of this country.'],
};

// Speichert beim Tippen verzögert, spätestens beim Verlassen des Feldes
export function Note({ value, onSave }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onSave(text), 500);
    return () => clearTimeout(timer);
  }, [text]);
  return html`<textarea rows="2" maxlength="5000" placeholder="Notes, e.g. favourite places or tips" aria-label="Notes" value=${text}
    onInput=${(e) => setText(e.target.value)} onBlur=${() => text !== value && onSave(text)}></textarea>`;
}

function Years({ years, onChange }) {
  const now = new Date().getFullYear();
  const options = Array.from({ length: 70 }, (_, i) => now - i).filter((y) => !years.includes(y));
  return html`<div class="years">
    ${years.map((y) => html`<button key=${y} class="chip" aria-label=${`Remove ${y}`} onClick=${() => onChange(years.filter((x) => x !== y))}>${y}<${Icon} name="close" size=${11} /></button>`)}
    <select aria-label="Add a travel year" value="" onChange=${(e) => { if (e.target.value) onChange([...years, +e.target.value]); e.target.value = ''; }}>
      <option value="">+ Year</option>${options.map((y) => html`<option key=${y} value=${y}>${y}</option>`)}
    </select>
  </div>`;
}

// Besucht, Reisejahre und Interesse, für Länder und Städte gleich
export const Marking = ({ entry, onChange }) => html`
  <button class="visited" aria-pressed=${entry.visited ? 'true' : 'false'} onClick=${() => onChange({ visited: !entry.visited })}>
    <i><${Icon} name="check" size=${14} /></i>${entry.visited ? 'I have been here' : 'Mark as visited'}
  </button>
  ${entry.visited && html`<${Years} years=${entry.years} onChange=${(years) => onChange({ years, visited: true })} />`}
  <div class="wishes" role="group" aria-label=${entry.visited ? 'Go again?' : 'Interest'}>
    ${WISHES.map((w) => html`<button key=${w} aria-pressed=${entry.wish === w ? 'true' : 'false'} style=${{ '--c': WISH[w].color }}
      onClick=${() => onChange({ wish: entry.wish === w ? null : w })}><${Dot} color=${WISH[w].color} />${w === 'want' && entry.visited ? 'Go again' : w === 'want' ? 'Want to go' : WISH[w].short}</button>`)}
  </div>`;

export const adviceUrl = (warning) => warning && `https://www.auswaertiges-amt.de/de/aussenpolitik/laender/${warning[1]}`;
export const Alert = ({ warning }) => (warning?.[0] > 0 ? html`<a class=${`alert l${warning[0]}`} target="_blank" rel="noopener" href=${adviceUrl(warning)}>
  <${Icon} name="alert" /><span><b>${WARN_TEXT[warning[0]][0]}</b>${WARN_TEXT[warning[0]][1]}<small>German Foreign Office, ${formatDate(warning[2])} · Read details (in German)</small></span></a>` : null);

const priceText = (level) => (Math.abs(level - 100) < 3 ? 'About the same as in Germany' : `About ${Math.abs(level - 100)}% ${level < 100 ? 'below' : 'above'} Germany`);

function CityList({ data, countryId, onOpen }) {
  const list = Object.entries(data.cities).filter(([, x]) => x.c === countryId).sort(([, a], [, b]) => b.scene - a.scene || a.cost - b.cost);
  if (!list.length) return null;
  return html`<section class="block"><h2>Cities for nomads</h2><ul class="city-list">
    ${list.map(([id, x]) => html`<li key=${id}><button onClick=${() => onOpen(id)}><b>${x.name}</b><em>~${euro(x.cost)} · ${x.fixed} Mbps</em><small>${x.top}</small></button></li>`)}
  </ul></section>`;
}

export function Country({ id, data, entry, warning, month: viewMonth, finding, store, onOpen, onTrip, onClose }) {
  const c = data.countries[id], profile = data.profiles[id];
  // Aus dem Zielfinder geöffnet gilt der gewählte Zeitraum statt des Reisemonats der Karte
  const months = finding ? finding.period.months : [viewMonth];
  const link = adviceUrl(warning);
  // Ergänzt „good …“ und „active …“
  const within = (list) => {
    const hit = months.filter((m) => list.includes(m));
    if (hit.length === 1) return `in ${MONTHS[hit[0]]}`;
    return hit.length === months.length ? 'for the whole period' : hit.length ? `in ${hit.map((m) => MONTHS_SHORT[m]).join(', ')}` : null;
  };
  const temps = MONTHS.map((_, i) => temperature(c, i));
  const set = (patch) => store.update(id, patch);
  const speed = c.speed != null && speedClass(c.speed), price = priceLevel(c);
  return html`
    <header class="country-head">
      <${Flag} country=${c} size=${44} />
      <div><h1>${c.name}</h1><p>${c.region != null ? data.meta.regions[c.region].name : c.cont}${c.territory ? ' · Territory' : ''}</p></div>
      <button class="round" aria-label="Close" onClick=${onClose}><${Icon} name="close" /></button>
    </header>

    <${Marking} entry=${entry} onChange=${set} />
    <button class="wide" onClick=${() => onTrip(id)}><${Icon} name="route" size=${17} />Add to trip</button>
    <${Alert} warning=${warning} />

    ${finding && html`<${Fit} id=${id} ...${finding} />`}

    <dl class="facts">
      <div><dt>Budget</dt><dd>${price ? html`<${Dot} color=${priceClass(price.value).color} /><span>${priceClass(price.value).label} prices<small>${price.rough ? 'Rough guide' : priceText(price.value)}</small></span>` : 'No data'}</dd></div>
      <div><dt>Internet</dt><dd>${speed ? html`<${Dot} color=${speed.color} />${Math.round(c.speed)} Mbps · ${speed.word}` : 'No data'}</dd></div>
      <div><dt>Visa</dt><dd>${c.visa && html`<${Dot} color=${VISA[c.visa[0]].color} />`}${visaText(c)}</dd></div>
    </dl>

    ${profile && html`<${Now} profile=${profile} /><${Offers} profile=${profile} />`}
    <${CityList} data=${data} countryId=${id} onOpen=${onOpen} />

    ${c.months && html`<section class="block"><h2>Best time to visit</h2>
      <${MonthStrip} months=${c.months} current=${months} temps=${temps.map((t) => t.value)} />
      <p class="fine">Average in °C${temps[0].estimated ? ', rough estimate' : ''}</p>
    </section>`}
    ${c.sub && html`<section class="block"><h2>By region</h2>
      ${c.sub.map((r) => html`<div class="sub" key=${r.n}><span>${r.n}${within(r.m) && html`<em>good ${within(r.m)}</em>`}</span><${MonthStrip} months=${r.m} current=${months} /></div>`)}
    </section>`}
    ${c.hazards && html`<section class="block"><h2>Natural hazards</h2>
      ${c.hazards.map((h) => html`<div class="sub hazard" key=${h.l}><span>${h.l}${within(h.m) && html`<em>active ${within(h.m)}</em>`}</span><${MonthStrip} months=${h.m} current=${months} /></div>`)}
    </section>`}

    ${profile && html`<section class="block"><h2>Practical info</h2>
      <${Money} currency=${profile.cur} /><${Holidays} a2=${c.a2} /><${Practical} profile=${profile} link=${link} />
    </section>`}

    <section class="block"><h2>Notes</h2><${Note} key=${id} value=${entry.note} onSave=${(note) => set({ note })} /></section>
    <p class="fine">Prices: WhereNext, including rent. Best time to visit is a rough guide. Visa rules as of ${formatDate(data.meta.visa)}, please check before you book.</p>`;
}
