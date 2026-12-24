// „Trip“: Reiseroute planen. Stationen mit Terminen, Hinweise je Station, Tage je Land.
import { html, useCallback, useEffect, useMemo, useState } from '../../vendor/preact.js';
import { formatDate, search, visaText } from '../data.js';
import { euro } from '../city.js';
import { airbnbUrl } from '../costs.js';
import { duration, flightSearchUrl } from '../flights.js';
import { isoDay } from '../live.js';
import { fitZoom, middle, tripModel } from '../flight-map.js';
import { MAX_NIGHTS, TAX_DAYS, addMonths, addStop, analyse, dateRange, joinStop, nights, removeStop, sameArea, setArrival, setDeparture, swapStops, toDay, toIso, tripLeg, validDate } from '../trip.js';
import { adviceUrl } from './country.js';
import { passportCheck, tripCalendar } from '../calendar.js';
import { Flag, Icon, saveFile } from './bits.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const PRESETS = [['2 weeks', (from) => toIso(toDay(from) + 14)], ...[1, 2, 3, 6].map((n) => [plural(n, 'month'), (from) => addMonths(from, n)])];

// Läuft in der App, damit Karte und Liste dieselbe Auswertung nutzen
export function useTrip({ core, warnings, store, active, net, fly }) {
  const [editing, setEditing] = useState(null); // Nummer der aufgeklappten Station
  const { stops } = store.trip;
  const result = useMemo(() => analyse(stops, { countries: core.countries, cities: core.cities, warnings }), [stops, warnings]);
  const legs = useMemo(() => {
    if (!active || !net) return null;
    const warned = new Set(Object.entries(core.countries).filter(([id]) => warnings.countries[id]?.[0] === 2).map(([, c]) => c.a2));
    return result.stops.map((s, i) => (i && !sameArea(result.stops[i - 1], s) ? tripLeg(net, result.stops[i - 1], s, (a2) => warned.has(a2)) : null));
  }, [active, net, result]);
  const decorate = useCallback((model) => tripModel(model, result.stops), [result]);
  // Ausschnitt nur anpassen, wenn sich die Orte ändern, nicht bei jedem Termin
  const places = result.stops.map((s) => s.place).join();
  useEffect(() => {
    if (!active || !places) return;
    const points = result.stops.map((s) => s.ll), mid = middle(points);
    fly(mid, fitZoom(mid, points));
  }, [active, places]);
  const add = (place) => { store.setTrip(addStop(stops, place)); setEditing(stops.length); };
  return { ...result, list: stops, legs, decorate, editing, setEditing, add };
}

export function AddPlace({ data, onPick, label, cities = false, skip = [] }) {
  const [query, setQuery] = useState(''), [active, setActive] = useState(0);
  const results = search(data.countries, query, { cities: data.cities, limit: cities ? 60 : 6 }).filter((r) => !cities || (data.cities[r.id] && !skip.includes(r.id))).slice(0, 6);
  const pick = (id) => { setQuery(''); setActive(0); onPick(id); };
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); setQuery(''); }
    if (!results.length) return;
    if (e.key === 'Enter') pick(results[active].id);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); setActive((active + step + results.length) % results.length); }
  };
  return html`<div class="picker">
    <label class="place"><${Icon} name="plus" size=${17} /><span><small>${label}</small>
      <input type="search" autocomplete="off" spellcheck="false" placeholder=${cities ? 'City' : 'City or country'} role="combobox" aria-expanded=${results.length ? 'true' : 'false'} aria-controls="trip-places"
        aria-activedescendant=${results.length ? `trip-${results[active]?.id}` : null} value=${query} onKeyDown=${keys} onInput=${(e) => { setQuery(e.target.value); setActive(0); }} /></span></label>
    ${query.trim() && html`<ul id="trip-places" role="listbox" aria-label=${label}>
      ${results.map(({ id, c }, i) => html`<li key=${id} id=${`trip-${id}`} role="option" aria-selected=${i === active ? 'true' : 'false'} onPointerDown=${(e) => e.preventDefault()} onClick=${() => pick(id)}>
        <${Flag} country=${c.country ?? c} size=${24} /><span>${c.name}<small>${c.country?.name ?? 'Country'}</small></span></li>`)}
      ${!results.length && html`<li class="none">Nothing found</li>`}
    </ul>`}
  </div>`;
}

const Line = ({ status = '', icon, children }) => html`<span class=${`stay ${status === 'sum' ? 'close' : status}`}><${Icon} name=${icon} size=${14} /><span>${children}</span></span>`;

function Editor({ stop, index, trip, store, notify }) {
  const { list, setEditing } = trip, last = list.length - 1;
  const save = (stops) => store.setTrip(stops);
  // Beim Tippen kommen halbe Eingaben wie das Jahr 0002 an. Die bleiben unbeachtet, bis das Feld verlassen wird.
  const date = (key, label, problem, apply) => {
    const valid = (v) => validDate(v) && +v.slice(0, 4) < 2090 && !problem(v);
    return html`<label><span>${label}</span><input type="date" value=${stop[key]} onChange=${(e) => valid(e.target.value) && e.target.value !== stop[key] && save(apply(e.target.value))}
      onBlur=${(e) => { const v = e.target.value; if (v === stop[key] || valid(v)) return; e.target.value = stop[key]; notify((validDate(v) && problem(v)) || 'Please enter a full date.'); }} /></label>`;
  };
  const length = (to) => (toDay(to) <= toDay(stop.from) ? 'Departure must be after arrival.' : toDay(to) - toDay(stop.from) > MAX_NIGHTS ? 'That stay is too long to plan as one stop.' : '');
  const move = (i, to) => { save(swapStops(list, i)); setEditing(to); };
  return html`<div class="stop-edit">
    <div class="span">
      ${date('from', 'Arrive', () => '', (v) => setArrival(list, index, v))}
      ${date('to', 'Leave', length, (v) => setDeparture(list, index, v))}
    </div>
    <div class="chips" role="group" aria-label="Length of stay">${PRESETS.map(([label, end]) => html`<button key=${label} class="chip" aria-pressed=${end(stop.from) === stop.to ? 'true' : 'false'}
      onClick=${() => save(setDeparture(list, index, end(stop.from)))}>${label}</button>`)}</div>
    ${index < last && html`<p class="fine">Later stops move along with your changes.</p>`}
    <div class="stop-tools">
      <button disabled=${index === 0} onClick=${() => move(index - 1, index - 1)}><${Icon} name="up" size=${16} />Earlier</button>
      <button disabled=${index === last} onClick=${() => move(index, index + 1)}><${Icon} name="down" size=${16} />Later</button>
      <button class="danger" onClick=${() => { save(removeStop(list, index)); setEditing(null); }}><${Icon} name="close" size=${15} />Remove</button>
    </div>
  </div>`;
}

function Leg({ from, stop, hit, trip, store, ready }) {
  const same = sameArea(from, stop), days = Math.abs(stop.gap);
  // Suche mit den Flughäfen der gefundenen Strecke, sonst mit den Ortsnamen
  const ends = hit ? [hit.path[0], hit.path.at(-1)] : [from, stop].map((s) => (s.city ? `${s.name}, ${s.c.name}` : s.name));
  return html`<div class="hop">
    ${!same && html`<div><${Icon} name="plane" size=${15} /><span>${hit
      ? html`<b>${duration(hit.min)}</b> ${hit.stops ? `with a stop in ${hit.path[1]}` : 'direct'}<small>${hit.path.join(' to ')}, flight time only</small>`
      : ready ? 'No route with one stop or less' : 'Flight'}</span>
      <a href=${flightSearchUrl(...ends, { on: stop.from })} target="_blank" rel="noopener" aria-label=${`Search flights from ${from.name} to ${stop.name} on Google Flights`}>Google Flights<${Icon} name="link" size=${13} /></a></div>`}
    ${stop.gap !== 0 && html`<div class="gap"><${Icon} name="alert" size=${15} /><span>${stop.gap > 0 ? `${plural(days, 'night')} not planned` : `Overlaps by ${plural(days, 'night')}`}</span>
      <button onClick=${() => store.setTrip(joinStop(trip.list, stop.index))}>${stop.gap > 0 ? 'Close gap' : 'Fix dates'}</button></div>`}
  </div>`;
}

function Stop({ stop, number, trip, store, notify, onOpen }) {
  const open = trip.editing === stop.index, level = stop.warning?.[0] ?? 0;
  return html`<div class="station">
    <span class="hit-no">${number}</span>
    <div class="hit-main">
      <div class="stop-head"><button class="stop-name" onClick=${() => onOpen(stop.place)}><${Flag} country=${stop.c} size=${20} /><b>${stop.name}</b></button>
        <button class="chip" aria-expanded=${open ? 'true' : 'false'} aria-label=${`${open ? 'Close editor for' : 'Edit'} ${stop.name}`} onClick=${() => trip.setEditing(open ? null : stop.index)}>${open ? 'Done' : 'Edit'}</button></div>
      <span class="stop-dates">${dateRange(stop)}<small>${plural(stop.nights, 'night')}${stop.cost != null ? ` · about ${euro(stop.cost)}` : ''}</small></span>
      ${open && html`<${Editor} stop=${stop} index=${stop.index} trip=${trip} store=${store} notify=${notify} />`}
      ${stop.from >= isoDay(new Date()) && html`<a class="stay-link" target="_blank" rel="noopener" aria-label=${`Search Airbnb in ${stop.name} for these dates`}
        href=${airbnbUrl({ name: stop.name, country: stop.city && stop.c.name, from: stop.from, to: stop.to })}>Airbnb for these dates<${Icon} name="link" size=${13} /></a>`}
      ${stop.weather && html`<${Line} status=${stop.weather.status} icon="sun">${stop.weather.text}<//>`}
      ${level > 0 && html`<${Line} status=${level === 2 ? 'short' : 'close'} icon="alert"><a href=${adviceUrl(stop.warning)} target="_blank" rel="noopener">${level === 2 ? 'Travel warning' : 'Partial travel warning'}</a><//>`}
      ${stop.hazards.length > 0 && html`<${Line} status="close" icon="wind">${stop.hazards.map((h) => h.l).join(', ')}<//>`}
    </div>
  </div>`;
}

// Kalenderdatei mit Terminen und Fristen, dazu das Ablaufdatum des Reisepasses
function Calendar({ trip, store, data, notify }) {
  const { stops, countries } = trip, check = passportCheck(store.passport, stops), over = stops.every((s) => s.to < isoDay(new Date()));
  const save = () => {
    const { text, count } = tripCalendar({ stops, countries, passport: store.passport, visaDate: data.meta.visa });
    if (!count) return notify('There are no upcoming dates to add.');
    saveFile('my-globe-trip.ics', text, 'text/calendar;charset=utf-8');
    notify(`Calendar file with ${plural(count, 'date')} saved. Open it to add them to your calendar.`);
  };
  const change = (e) => {
    const v = e.target.value;
    if (v === (store.passport ?? '')) return;
    if (!v || (validDate(v) && +v.slice(0, 4) < 2090)) store.setPassport(v || null); else if (e.type === 'blur') { e.target.value = store.passport ?? ''; notify('Please enter a full date.'); }
  };
  return html`<h2>Calendar and deadlines</h2>
    <label class="passport"><span><b>Passport valid until</b><small>Optional, stays on this device and in your export file</small></span>
      <input type="date" value=${store.passport ?? ''} onChange=${change} onBlur=${change} /></label>
    ${check?.expired ? html`<div class="alert l2"><${Icon} name="passport" /><span><b>Passport expires during your trip</b>It runs out before you leave ${check.expired.name}.</span></div>`
      : check?.stop && html`<div class="alert"><${Icon} name="passport" /><span><b>Passport may be too short</b>Less than 6 months left during your stay in ${check.stop.name}. Many countries ask for 6 months, so check the rules.</span></div>`}
    <button class="wide" disabled=${over} onClick=${save}><${Icon} name="calendar" size=${17} />Save calendar file</button>
    <p class="fine">Contains your stays, travel days, the last day you may stay in each country and your passport dates. The file does not update itself: save and open it again after changes, and delete removed stops by hand. A separate calendar makes that easier. Google Calendar may use its own reminder times.</p>`;
}

export function Trip({ trip, store, data, net, onOpen, onFlights, notify }) {
  const { stops, countries, days, cost, uncosted, issues, legs } = trip;
  const add = html`<${AddPlace} data=${data} onPick=${trip.add} label=${stops.length ? 'Add the next stop' : 'Where do you start?'} />`;
  if (!stops.length) {
    return html`<div class="journey"><h2>Plan your trip</h2>${add}
      <p class="empty">Add a city or country, then set your dates. You will see the weather, travel warnings, rough costs and how long you may stay.</p></div>`;
  }
  const taxed = countries.some((c) => c.years.some((y) => y.tax));
  return html`<div class="journey">
    <dl class="totals">
      <div><dt>${days === 1 ? 'Day' : 'Days'}</dt><dd>${days}</dd></div>
      <div><dt>${countries.length === 1 ? 'Country' : 'Countries'}</dt><dd>${countries.length}</dd></div>
      <div><dt>Rough cost</dt><dd>${cost ? euro(cost) : 'Unknown'}</dd></div>
    </dl>
    ${cost > 0 && uncosted > 0 && html`<p class="fine">Cost covers cities only. ${plural(uncosted, 'country stop')} not included.</p>`}
    ${issues.map((x) => html`<div key=${x.id} class=${`alert${x.stay.status === 'short' ? ' l2' : ''}`}><${Icon} name="passport" /><span><b>${x.c.name}</b>${x.stay.text}.</span></div>`)}

    <h2>Your route</h2>
    <ol class="route">${stops.map((s, i) => html`<li key=${`${s.index}-${s.place}`}>
      ${i > 0 && html`<${Leg} from=${stops[i - 1]} stop=${s} hit=${legs?.[i]} ready=${!!legs} trip=${trip} store=${store} />`}
      <${Stop} stop=${s} number=${i + 1} trip=${trip} store=${store} notify=${notify} onOpen=${onOpen} /></li>`)}</ol>
    ${add}
    ${!net && stops.length > 1 && html`<p class="fine">Flight times appear here once the flight data is loaded.</p><button class="textbtn" onClick=${onFlights}>Go to flights</button>`}

    <h2>Days per country</h2>
    <ul class="country-days">${countries.map((x) => html`<li key=${x.id}>
      <span class="hit-name"><${Flag} country=${x.c} size=${20} /><b>${x.c.name}</b><strong>${plural(x.days, 'day')}</strong></span>
      <${Line} status=${x.stay.status} icon=${{ ok: 'check', short: 'close' }[x.stay.status] ?? 'alert'}>${x.stay.text}${x.stay.status !== 'ok' && x.c.visa ? html`<small>${visaText(x.c)}</small>` : ''}<//>
      <span class="years-list">${x.years.map((y) => html`<span key=${y.year} class=${y.tax ? 'tax' : ''}>${y.year}: ${plural(y.days, 'day')}</span>`)}</span>
      ${x.years.some((y) => y.tax) && html`<${Line} status="close" icon="coins">${TAX_DAYS} days or more in ${x.years.filter((y) => y.tax).map((y) => y.year).join(' and ')}. You may become tax resident<//>`}
    </li>`)}</ul>
    <${Calendar} trip=${trip} store=${store} data=${data} notify=${notify} />
    ${taxed && html`<p class="fine">${TAX_DAYS} days in a calendar year is a common tax threshold, but the rules differ by country. This is a pointer, not tax advice.</p>`}
    <p class="fine">Arrival and departure days both count. Only this trip is counted, not earlier visits. The visa data does not include rolling rules such as 90 days in any 180, so check those yourself. Visa rules as of ${formatDate(data.meta.visa)}, German passport.</p>
    <p class="fine">Costs are a rough guide for one person with their own flat, without flights.</p>
  </div>`;
}
