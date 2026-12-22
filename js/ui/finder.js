// Zielfinder: Zeitraum, Interessen und Gewichte wählen, Rangliste ansehen
import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact.js';
import { MONTHS } from '../data.js';
import { CRITERIA, INTERESTS, WEIGHTS, makePeriod, rank, reason } from '../finder.js';
import { flightRatings } from '../flights.js';
import { Flag, Icon, Toggle } from './bits.js';

export function useFinder({ data, warnings, entries, settings, active, net, place }) {
  // Ohne Auswahl: die nächsten drei vollen Monate
  const next = (new Date().getMonth() + 1) % 12;
  const from = settings.from ?? next, to = settings.to ?? (next + 2) % 12;
  const period = useMemo(() => makePeriod(from, to), [from, to]);
  const flights = useMemo(() => {
    if (!active || !net || !place) return undefined;
    const warned = new Set(Object.entries(data.countries).filter(([id]) => warnings.countries[id]?.[0] === 2).map(([, c]) => c.a2));
    return flightRatings(net, place, data.countries, (a2) => warned.has(a2));
  }, [active, net, place, warnings]);
  const result = useMemo(
    () => (active ? rank({ countries: data.countries, profiles: data.profiles, warnings, entries, period, settings, flights }) : { items: [], out: { warned: [], no: [], stay: [] } }),
    [active, period, warnings, entries, settings, flights],
  );
  return { period, result };
}

export const Stay = ({ stay }) => html`<span class=${`stay ${stay.status}`}><${Icon} name=${{ ok: 'check', short: 'close' }[stay.status] ?? 'alert'} size=${14} />${stay.text}</span>`;
export const regionNames = (item) => item.season.regions.slice(0, 2).map((r) => r.n).join(' oder ');

function Hit({ item, entry, onOpen }) {
  const { id, c, place, score, level, stay, hazards } = item;
  const region = regionNames(item);
  return html`<li><button class="hit" onClick=${(e) => onOpen(id, e)}>
    <span class="hit-no">${place}</span>
    <span class="hit-main">
      <span class="hit-name"><${Flag} country=${c} size=${20} /><b>${c.name}</b><strong aria-label=${`${score} von 100 Punkten`}>${score}</strong></span>
      <i class="meter"><i style=${{ width: `${score}%` }}></i></i>
      ${region && html`<span class="where">Am besten: ${region}</span>`}
      <span class="why">${reason(item)}</span>
      <${Stay} stay=${stay} />
      ${level === 1 && html`<span class="stay short"><${Icon} name="alert" size=${14} />Teilreisewarnung</span>`}
      ${hazards.length > 0 && html`<span class="stay unknown"><${Icon} name="wind" size=${14} />${hazards.map((h) => h.l).join(', ')}</span>`}
      ${(entry?.wish === 'want' || entry?.visited) && html`<span class="mine-tag">${[entry.wish === 'want' && 'Auf deiner Wunschliste', entry.visited && 'Schon besucht'].filter(Boolean).join(' · ')}</span>`}
    </span>
  </button></li>`;
}

let lastScroll = 0, lastShown = 10; // damit man nach einem Blick ins Länderprofil an derselben Stelle weiterliest

export function Finder({ store, period, result, entries, flightFrom, onFlights, onOpen }) {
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
  const usable = CRITERIA.filter((c) => c.id !== 'flight' || flightFrom);
  const most = Math.max(...usable.map((c) => weights[c.id]));
  const count = (n) => `${n} ${n === 1 ? 'Land' : 'Länder'}`;

  return html`<div class="finder" ref=${root}>
    <h2>Wann willst du weg?</h2>
    <div class="span">${month('from', 'Von')}${month('to', 'Bis')}</div>
    <p class="fine">${period.label} · ${period.days} Tage</p>

    <h2>Was willst du dort?</h2>
    <div class="chips" role="group" aria-label="Interessen">
      ${Object.entries(INTERESTS).map(([id, label]) => html`<button key=${id} class="chip" aria-pressed=${interests.includes(id) ? 'true' : 'false'}
        onClick=${() => set({ interests: interests.includes(id) ? interests.filter((i) => i !== id) : [...interests, id] })}><${Icon} name=${id} size=${15} />${label}</button>`)}
    </div>

    <details class="fold weights">
      <summary><span>Was ist dir wichtig?</span><em>${most ? usable.filter((c) => weights[c.id] === most).map((c) => c.label.split(' ')[0]).join(', ') : 'Alles egal'}</em></summary>
      ${usable.map((c) => html`<label key=${c.id}><span>${c.id === 'flight' ? `Flug ab ${flightFrom}` : c.label}<em>${c.id === 'interests' && !interests.length ? 'Nichts gewählt' : WEIGHTS[weights[c.id]]}</em></span>
        <input type="range" min="0" max=${WEIGHTS.length - 1} value=${weights[c.id]} disabled=${c.id === 'interests' && !interests.length} aria-valuetext=${WEIGHTS[weights[c.id]]}
          style=${{ '--pct': `${(weights[c.id] / (WEIGHTS.length - 1)) * 100}%` }} onInput=${(e) => set({ weights: { ...weights, [c.id]: +e.target.value } })} /></label>`)}
      ${!flightFrom && html`<p class="fine">Flugzeiten zählen noch nicht mit. Lade dafür die Flugdaten und wähle deine Basis.</p><button class="textbtn" onClick=${onFlights}>Zu den Flügen</button>`}
    </details>
    <${Toggle} on=${finder.enough} onChange=${(enough) => set({ enough })} icon="passport" label="Nur wo die Dauer reicht" hint="Nach erlaubtem Aufenthalt" />

    <h2>Deine besten Ziele</h2>
    ${!items.length && html`<p class="empty">Kein Land passt. Wähle einen kürzeren Zeitraum oder schalte den Filter aus.</p>`}
    <ol class="hits">${items.slice(0, shown).map((x) => html`<${Hit} key=${x.id} item=${x} entry=${entries[x.id]} onOpen=${show} />`)}</ol>
    ${items.length > shown && html`<button class="show-more" onClick=${() => more(shown + 20)}>Mehr anzeigen</button>`}
    <p class="fine">${count(out.warned.length)} mit Reisewarnung ausgeschlossen${out.no.length ? `, ${count(out.no.length)} ohne Interesse ausgeblendet` : ''}${out.stay.length ? `, ${count(out.stay.length)} mit zu kurzer oder unbekannter Dauer ausgeblendet` : ''}.</p>
    <p class="fine">Kosten, Reisezeit und Angebote sind Richtwerte. Sicherheit richtet sich nach den Reisewarnungen und typischen Naturgefahren, nicht nach Kriminalität. Fehlt die Angabe zum Internet, zählt es als langsam. Visum vor der Buchung prüfen.</p>
  </div>`;
}
