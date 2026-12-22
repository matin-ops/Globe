// Kartenansicht wählen, Zusatzinfos einblenden, Legende
import { html } from '../../vendor/preact.js';
import { MODES, OVERLAYS, legend } from '../layers.js';
import { MONTHS, formatDate } from '../data.js';
import { Icon, Legend, Toggle } from './bits.js';

export function Explore({ view, setView, theme, warnings }) {
  const items = legend(view.mode, theme);
  const levels = Object.values(warnings.countries).map((w) => w[0]);
  const hints = {
    warn: `${levels.filter((l) => l === 2).length} Länder, ${levels.filter((l) => l === 1).length} teilweise · Stand ${formatDate(warnings.checked)}`,
    hazard: `Typische Risiken im ${MONTHS[view.month]}`,
  };
  return html`
    <h2>Karte einfärben nach</h2>
    <div class="modes" role="radiogroup" aria-label="Karte einfärben nach">
      ${MODES.map((m) => html`
        <button key=${m.id} class="mode" role="radio" aria-checked=${view.mode === m.id ? 'true' : 'false'} onClick=${() => setView({ mode: m.id })}>
          <${Icon} name=${m.icon} /><span>${m.label}<small>${m.hint}</small></span>
        </button>`)}
    </div>
    ${items.length > 0 && html`<${Legend} items=${items} />`}
    <h2>Zusätzlich einblenden</h2>
    ${OVERLAYS.map((o) => html`<${Toggle} key=${o.id} icon=${o.icon} label=${o.label} hint=${hints[o.id]}
      on=${view.overlays[o.id]} onChange=${(on) => setView({ overlays: { ...view.overlays, [o.id]: on } })} />`)}`;
}

export const MonthBar = ({ view, setView }) => html`
  <div class="monthbar glass">
    <label for="month"><span>Reisemonat</span><b>${MONTHS[view.month]}</b></label>
    <input id="month" type="range" min="0" max="11" value=${view.month} style=${{ '--pct': `${(view.month / 11) * 100}%` }}
      aria-valuetext=${MONTHS[view.month]} onInput=${(e) => setView({ month: +e.target.value })} />
    <div class="ticks" aria-hidden="true">${MONTHS.map((m, i) => html`<span key=${m} class=${i === view.month ? 'now' : ''}>${m.slice(0, 1)}</span>`)}</div>
  </div>`;
