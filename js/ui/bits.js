// Kleine, mehrfach genutzte Bausteine der Oberfläche
import { html } from '../../vendor/preact.js';
import { MONTHS, MONTHS_SHORT } from '../data.js';

const PATHS = {
  plane: 'M10.5 13.5 3 11l1.5-1.5 7 .5L16 5.5a2 2 0 0 1 2.9 2.9L14.5 12.5l.5 7L13.5 21l-3-7.5M10.5 13.5 7 17M4.5 16l3.5 3.5', swap: 'M7 4v15M3.5 15.5 7 19l3.5-3.5M17 20V5M13.5 8.5 17 5l3.5 3.5', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6',
  route: 'M6 16a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M18 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8.5 18.5H16a3.5 3.5 0 0 0 0-7H8a3 3 0 0 1 0-6h7.5',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  coins: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  wifi: 'M2 8.5a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8.5 15.5a6 6 0 0 1 7 0M12 19h.01', passport: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1M12 7.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M9 17h6',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2M9 4v14M15 6v14', alert: 'M12 3l9.5 16.5h-19L12 3M12 10v4M12 17h.01',
  wind: 'M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5', type: 'M4 7V5h16v2M9 19h6M12 5v14',
  pin: 'M12 21c4-4.5 7-7.8 7-11.2A7 7 0 0 0 5 9.8C5 13.2 8 16.5 12 21M12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4', close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5',
  moon: 'M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a7 7 0 0 0 10 10', target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  finder: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15.5 8.5l-2 5-5 2 2-5 5-2', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2', calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1M4 10h16M8 3v4M16 3v4',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8M12 17v4', cloud: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7', rain: 'M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7M8 17l-1 3M12.5 17l-1 3M17 17l-1 3',
  snow: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9', storm: 'M7 14h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 7a3.5 3.5 0 0 0 1 7M12.5 14l-2 3.5h3l-2 3.5',
  natur: 'M5 19C4 9 10 4 20 4c0 10-5 16-15 15M5 19l8-8', strand: 'M3 12a9 9 0 0 1 18 0H3M12 12v8M12 20a2 2 0 0 0 4 0', berge: 'M2 19 9 6l4 7 2-3 7 9H2', kultur: 'M4 9l8-5 8 5H4M6 9v9M10 9v9M14 9v9M18 9v9M4 20h16',
  essen: 'M7 3v7M4.5 3v4a2.5 2.5 0 0 0 5 0V3M7 10v11M17 3c-2 1-3 4-3 7v3h3M17 3v18', stadt: 'M4 21V9h6v12M10 21V4h7v17M17 21v-9h3v9M2 21h20M13 8h1M13 12h1M13 16h1', tauchen: 'M3 12c4-6 10-6 14 0-4 6-10 6-14 0M17 12l4-4v8l-4-4M7.5 11h.01',
  tiere: 'M12 12c-3 0-5 3-5 5s2 3 5 3 5-1 5-3-2-5-5-5M5 11h.01M9 6h.01M15 6h.01M19 11h.01',
  layers: 'M12 3l9 5-9 5-9-5 9-5M3 13l9 5 9-5', link: 'M8 16 17 7M9 7h8v8', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
};
export const Icon = ({ name, size = 18 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

export const Flag = ({ country, size = 22 }) => html`<img class="flag" src=${`assets/flags/${country.a2.toLowerCase()}.svg`} width=${size} height=${Math.round((size * 2) / 3)} alt="" loading="lazy" />`;

export const Dot = ({ color }) => html`<i class="dot" style=${{ background: color }}></i>`;

export const Legend = ({ items }) => html`<ul class="legend">${items.map((i) => html`<li key=${i.label}><${Dot} color=${i.color} />${i.label}</li>`)}</ul>`;

// Zwölf Monate als Leiste, ideale Monate gefüllt, der gewählte umrandet
export const MonthStrip = ({ months, current, temps }) => html`
  <ol class="strip" aria-label=${`Ideal: ${months.map((m) => MONTHS[m]).join(', ') || 'no data'}`}>
    ${MONTHS_SHORT.map((m, i) => html`<li key=${m} title=${MONTHS[i]} class=${(months.includes(i) ? 'on ' : '') + ([].concat(current).includes(i) ? 'now' : '')}>
      <span>${m[0]}</span>${temps && html`<b>${temps[i]}°</b>`}</li>`)}
  </ol>`;

export const Toggle = ({ on, onChange, icon, label, hint }) => html`
  <button class="toggle" role="switch" aria-checked=${on ? 'true' : 'false'} onClick=${() => onChange(!on)}>
    <${Icon} name=${icon} /><span>${label}${hint && html`<small>${hint}</small>`}</span><i class="switch"></i>
  </button>`;

// Bietet einen Text als Datei zum Herunterladen an
export function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
