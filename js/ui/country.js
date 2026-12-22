// Detailansicht eines Landes
import { html, useEffect, useState } from '../../vendor/preact.js';
import { BUDGET, MONTHS, VISA, WISH, formatDate, speedClass, temperature, visaText } from '../data.js';
import { WISHES } from '../store.js';
import { Dot, Flag, Icon, MonthStrip } from './bits.js';

const WARN_TEXT = {
  2: ['Reisewarnung', 'Das Auswärtige Amt warnt vor Reisen in dieses Land.'],
  1: ['Teilreisewarnung', 'Für Teile des Landes gilt eine Reisewarnung.'],
};

// Speichert beim Tippen verzögert, spätestens beim Verlassen des Feldes
function Note({ value, onSave }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onSave(text), 500);
    return () => clearTimeout(timer);
  }, [text]);
  return html`<textarea rows="2" maxlength="5000" placeholder="Notiz, z. B. Lieblingsorte oder Tipps" aria-label="Notiz" value=${text}
    onInput=${(e) => setText(e.target.value)} onBlur=${() => text !== value && onSave(text)}></textarea>`;
}

function Years({ years, onChange }) {
  const now = new Date().getFullYear();
  const options = Array.from({ length: 70 }, (_, i) => now - i).filter((y) => !years.includes(y));
  return html`<div class="years">
    ${years.map((y) => html`<button key=${y} class="chip" aria-label=${`${y} entfernen`} onClick=${() => onChange(years.filter((x) => x !== y))}>${y}<${Icon} name="close" size=${11} /></button>`)}
    <select aria-label="Reisejahr hinzufügen" value="" onChange=${(e) => { if (e.target.value) onChange([...years, +e.target.value]); e.target.value = ''; }}>
      <option value="">+ Jahr</option>${options.map((y) => html`<option key=${y} value=${y}>${y}</option>`)}
    </select>
  </div>`;
}

export function Country({ id, data, entry, warning, month, store, onClose }) {
  const c = data.countries[id];
  const temps = MONTHS.map((_, i) => temperature(c, i));
  const set = (patch) => store.update(id, patch);
  const speed = c.speed != null && speedClass(c.speed);
  return html`
    <header class="country-head">
      <${Flag} country=${c} size=${44} />
      <div><h1>${c.name}</h1><p>${c.region != null ? data.meta.regions[c.region].name : c.cont}${c.territory ? ' · Gebiet' : ''}</p></div>
      <button class="round" aria-label="Schließen" onClick=${onClose}><${Icon} name="close" /></button>
    </header>

    <button class="visited" aria-pressed=${entry.visited ? 'true' : 'false'} onClick=${() => set({ visited: !entry.visited })}>
      <i><${Icon} name="check" size=${14} /></i>${entry.visited ? 'Hier war ich schon' : 'Als besucht markieren'}
    </button>
    ${entry.visited && html`<${Years} years=${entry.years} onChange=${(years) => set({ years, visited: true })} />`}

    <div class="wishes" role="group" aria-label=${entry.visited ? 'Nochmal hin?' : 'Interesse'}>
      ${WISHES.map((w) => html`<button key=${w} aria-pressed=${entry.wish === w ? 'true' : 'false'} style=${{ '--c': WISH[w].color }}
        onClick=${() => set({ wish: entry.wish === w ? null : w })}><${Dot} color=${WISH[w].color} />${w === 'want' && entry.visited ? 'Nochmal hin' : w === 'want' ? 'Will ich hin' : WISH[w].short}</button>`)}
    </div>

    ${warning?.[0] > 0 && html`<a class=${`alert l${warning[0]}`} target="_blank" rel="noopener" href=${`https://www.auswaertiges-amt.de/de/aussenpolitik/laender/${warning[1]}`}>
      <${Icon} name="alert" /><span><b>${WARN_TEXT[warning[0]][0]}</b>${WARN_TEXT[warning[0]][1]}<small>Auswärtiges Amt, ${formatDate(warning[2])} · Details lesen</small></span></a>`}

    <dl class="facts">
      <div><dt>Visum</dt><dd>${c.visa && html`<${Dot} color=${VISA[c.visa[0]].color} />`}${visaText(c)}</dd></div>
      <div><dt>Budget</dt><dd>${c.budget != null ? html`<${Dot} color=${BUDGET[c.budget].color} />${BUDGET[c.budget].sign} ${BUDGET[c.budget].label}` : 'Keine Angabe'}</dd></div>
      <div><dt>Internet</dt><dd>${speed ? html`<${Dot} color=${speed.color} />${Math.round(c.speed)} Mbit/s · ${speed.word}` : 'Keine Angabe'}</dd></div>
    </dl>

    ${c.months && html`<section class="block"><h2>Beste Reisezeit</h2>
      <${MonthStrip} months=${c.months} current=${month} temps=${temps.map((t) => t.value)} />
      <p class="fine">Durchschnitt in °C${temps[0].estimated ? ', grob geschätzt' : ''}</p>
    </section>`}
    ${c.sub && html`<section class="block"><h2>Nach Region</h2>
      ${c.sub.map((r) => html`<div class="sub" key=${r.n}><span>${r.n}${r.m.includes(month) && html`<em>passt im ${MONTHS[month]}</em>`}</span><${MonthStrip} months=${r.m} current=${month} /></div>`)}
    </section>`}
    ${c.hazards && html`<section class="block"><h2>Naturgefahren</h2>
      ${c.hazards.map((h) => html`<div class="sub hazard" key=${h.l}><span>${h.l}${h.m.includes(month) && html`<em>Saison im ${MONTHS[month]}</em>`}</span><${MonthStrip} months=${h.m} current=${month} /></div>`)}
    </section>`}

    <section class="block"><h2>Notiz</h2><${Note} key=${id} value=${entry.note} onSave=${(note) => set({ note })} /></section>
    <p class="fine">Budget und Reisezeit sind Richtwerte. Visum: Stand ${formatDate(data.meta.visa)}, vor der Buchung bitte prüfen.</p>`;
}
