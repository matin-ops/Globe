// „Flüge“: Ziele ab dem Wohnort und mögliche Zwischenstopps
import { html, useCallback, useEffect, useMemo, useRef, useState } from '../../vendor/preact.js';
import { MONTHS, VISITED_COLOR, WISH, formatDate, seasonFit, visaText } from '../data.js';
import { DOWNLOAD_MB, KNOWN_DATE, SOURCE_PAGE, TRIPS, directCountries, duration, findPlace, flightSearchUrl, loadFlights, savedFlights, searchPlaces, stopovers } from '../flights.js';
import { isoDay } from '../live.js';
import { TRIP_COLOR, baseModel, fitZoom, middle, stopModel } from '../flight-map.js';
import { Dot, Flag, Icon } from './bits.js';

const regionNames = new Intl.DisplayNames('en-GB', { type: 'region' });
const PAGE = 10;

// Gemeinsamer Zustand für Liste und Karte. Läuft in der App, damit die Auswahl beim Wechsel der Ansicht bleibt.
export function useFlights({ core, warnings, store, theme, active, needed, fly }) {
  const [load, setLoad] = useState({ status: 'new' }); // new, checking, missing, loading, ready
  const [ui, patchUi] = useState({ view: 'base', open: { day: true, weekend: true }, focus: null, from: null, to: null, sort: 'min', depart: '', back: '', onlyNew: false, limit: PAGE });
  const setUi = (patch) => patchUi((old) => ({ ...old, ...patch }));
  const { net } = load, entries = store.countries;

  useEffect(() => {
    if (!needed || load.status !== 'new') return;
    setLoad({ status: 'checking' });
    savedFlights().then((saved) => setLoad(saved ? { status: 'ready', net: saved } : { status: 'missing' }));
  }, [needed]);

  const byCode = useMemo(() => Object.fromEntries(Object.entries(core.countries).map(([id, c]) => [c.a2, id])), []);
  const idOf = (a2) => byCode[a2];
  const nameOf = (a2) => core.countries[byCode[a2]]?.name ?? regionNames.of(a2);
  // Für die Suche zusätzlich der deutsche Name
  const namesOf = (a2) => [nameOf(a2), core.countries[byCode[a2]]?.de ?? ''];
  const level = (a2) => warnings.countries[byCode[a2]]?.[0] ?? 0;

  const place = useMemo(() => net && findPlace(net, store.base), [net, store.base]);
  const start = useMemo(() => net && findPlace(net, ui.from ?? store.base), [net, ui.from, store.base]);
  const end = useMemo(() => net && findPlace(net, ui.to), [net, ui.to]);
  const isNew = (a2) => !entries[byCode[a2]]?.visited;

  const base = useMemo(() => {
    if (!place) return null;
    const all = directCountries(net, place), abroad = all.filter((c) => c.a2 !== place.a2);
    return {
      home: all.find((c) => c.a2 === place.a2)?.cities ?? [],
      hidden: abroad.filter((c) => level(c.a2) === 2).map((c) => nameOf(c.a2)),
      countries: abroad.filter((c) => level(c.a2) < 2 && (!ui.onlyNew || isNew(c.a2))),
    };
  }, [place, warnings, ui.onlyNew, entries]);

  const layover = useMemo(() => {
    if (!start || !end) return null;
    const all = stopovers(net, start, end), safe = all.filter((s) => level(s.city.a2) < 2);
    const stops = safe.filter((s) => !ui.onlyNew || isNew(s.city.a2));
    if (ui.sort === 'detour') stops.sort((a, b) => a.detour - b.detour || a.min - b.min);
    return {
      stops, total: safe.length, direct: directFlight(net, start, end),
      hidden: [...new Set(all.filter((s) => level(s.city.a2) === 2).map((s) => nameOf(s.city.a2)))],
    };
  }, [start, end, warnings, ui.sort, ui.onlyNew, entries]);

  const shown = base && base.countries.filter((c) => ui.open[c.trip]);
  const mapReady = active && (ui.view === 'base' ? !!base : !!layover);
  const decorate = useCallback((model) => {
    if (!mapReady) return model;
    if (ui.view === 'base') return baseModel(model, { place, countries: shown, home: ui.open.home ? base.home : [], focus: ui.focus, idOf });
    return stopModel(model, { start, end, stops: layover.stops.slice(0, ui.limit), direct: layover.direct, focus: ui.focus, idOf });
  }, [mapReady, ui, base, layover]);

  // Ausschnitt nur bei neuer Auswahl anpassen, nicht bei jedem Antippen
  useEffect(() => {
    if (!mapReady) return;
    if (ui.view === 'base') fly(place.ll, fitZoom(place.ll, shown.filter((c) => c.trip !== 'long').map((c) => c.cities[0].city.ll).concat(shown.length ? [] : [[place.ll[0], Math.max(-80, place.ll[1] - 25)]])));
    else { const mid = middle([start.ll, end.ll]); fly(mid, fitZoom(mid, [start.ll, end.ll])); }
  }, [mapReady, ui.view, place?.id, start?.id, end?.id]);

  const tone = TRIP_COLOR[theme];
  const legend = !mapReady ? null : ui.view === 'base'
    ? TRIPS.filter((t) => ui.open[t.id]).map((t) => ({ color: tone[t.id], label: `${t.label}, ${t.hint.toLowerCase()}` }))
    : [{ color: tone.weekend, label: `Stopovers ${start.name} – ${end.name}` }];
  const note = (id) => {
    if (!mapReady || ui.view !== 'base' || !id) return null;
    const hit = base.countries.find((c) => idOf(c.a2) === id);
    return hit && `${duration(hit.min)} flight to ${hit.cities[0].city.name}`;
  };
  return { load, setLoad, ui, setUi, place, start, end, base, layover, legend, note, decorate, idOf, nameOf, namesOf, level };
}

// Schnellster Direktflug zwischen genau den gewählten Flughäfen
function directFlight(net, start, end) {
  const hits = start.airports.flatMap((from) => net.airports[from].routes.filter((r) => end.airports.includes(r.to)).map((r) => ({ from, ...r })));
  return hits.sort((a, b) => a.min - b.min)[0] ?? null;
}

/* ---------- Bausteine ---------- */

const CountryFlag = ({ country, size = 26 }) => (country ? html`<${Flag} country=${country} size=${size} />` : html`<${Icon} name="globe" size=${size} />`);

function PlacePicker({ label, place, net, data, flights, onPick, placeholder = 'City, airport or country' }) {
  const [query, setQuery] = useState(null); // null = geschlossen
  const [active, setActive] = useState(0);
  const input = useRef(), button = useRef(), id = `ort-${label.replace(/\W/g, '')}`;
  const editing = query !== null || !place;
  const results = editing ? searchPlaces(net, query ?? '', flights.namesOf) : [];
  const close = () => { setQuery(null); setActive(0); };
  const pick = (p) => { close(); onPick(p.id); };
  useEffect(() => { if (query !== null) input.current?.focus(); }, [editing]);
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (!results.length) return;
    if (e.key === 'Enter') pick(results[Math.min(active, results.length - 1)]);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); setActive((active + step + results.length) % results.length); }
  };
  const flag = (p) => html`<${CountryFlag} country=${data.countries[flights.idOf(p.a2)]} size=${24} />`;
  const detail = (p) => `${flights.nameOf(p.a2)} · ${p.airports.length > 1 ? `all airports (${p.airports.join(', ')})` : p.title || p.airports[0]}`;
  if (!editing) {
    return html`<button class="place" ref=${button} onClick=${() => setQuery('')} aria-label=${`${label}: ${place.name}, change`}>
      ${flag(place)}<span><small>${label}</small><b>${place.name}</b></span><em>Change</em></button>`;
  }
  return html`<div class="picker" onFocusOut=${(e) => place && !e.currentTarget.contains(e.relatedTarget) && close()}>
    <label class="place"><${Icon} name="search" size=${17} /><span><small>${label}</small>
      <input ref=${input} type="search" autocomplete="off" spellcheck="false" placeholder=${placeholder} role="combobox" aria-expanded=${results.length ? 'true' : 'false'} aria-controls=${id}
        aria-activedescendant=${results.length ? `${id}-${active}` : null} value=${query ?? ''} onKeyDown=${keys} onInput=${(e) => { setQuery(e.target.value); setActive(0); }} /></span></label>
    ${query?.trim() && html`<ul id=${id} role="listbox" aria-label=${label}>
      ${results.map((p, i) => html`<li key=${p.id} id=${`${id}-${i}`} role="option" aria-selected=${i === active ? 'true' : 'false'}
        onPointerDown=${(e) => e.preventDefault()} onClick=${() => pick(p)}>${flag(p)}<span>${p.name}<small>${detail(p)}</small></span></li>`)}
      ${!results.length && html`<li class="none">No place with scheduled flights found</li>`}
    </ul>`}
  </div>`;
}

const SEASON_TEXT = ['Not the best time to visit', 'Good time in some regions', 'Good time to visit'];

function Tags({ id, data, entries, month, warning, theme }) {
  const c = data.countries[id], e = entries[id];
  if (!c) return html`<div class="tags"><span>No country data</span></div>`;
  return html`<div class="tags">
    ${e?.visited ? html`<span><${Dot} color=${VISITED_COLOR[theme]} />Already visited</span>` : html`<span>Not visited yet</span>`}
    ${e?.wish && html`<span><${Dot} color=${WISH[e.wish].color} />${WISH[e.wish].short}</span>`}
    <span>${c.visa || c.a2 === 'DE' ? visaText(c) : 'Visa: no data'}</span>
    ${(c.months || c.sub) && html`<span class=${`fit${seasonFit(c, month)}`}>${SEASON_TEXT[seasonFit(c, month)]}</span>`}
    ${warning === 1 && html`<span class="partial"><${Icon} name="alert" size=${13} />Partial travel warning</span>`}
  </div>`;
}

const airlineNames = (net, codes) => {
  const names = codes.map((c) => net.airlines[c] ?? c);
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ');
};
const Leg = ({ net, leg, label, dates }) => html`<div class="leg">
  <span><b>${label}</b> ${leg.from} – ${leg.to} · ${duration(leg.min)}<small>${airlineNames(net, leg.by)}</small></span>
  <a href=${flightSearchUrl(leg.from, leg.to, dates)} target="_blank" rel="noopener" aria-label=${`Search ${leg.from} to ${leg.to} on Google Flights`}>Find flights<${Icon} name="link" size=${14} /></a>
</div>`;

const Row = ({ id, country, title, sub, min, open, onToggle, children, tags }) => html`<li class=${`trip${open ? ' open' : ''}`} key=${id}>
  <button aria-expanded=${open ? 'true' : 'false'} onClick=${onToggle}>
    <${CountryFlag} country=${country} />
    <span class="what"><b>${title}</b><small>${sub}</small></span><span class="time">${duration(min)}</span><${Icon} name="down" size=${16} />
  </button>
  ${tags}${open && html`<div class="more">${children}</div>`}
</li>`;

const Hidden = ({ names }) => names.length > 0 && html`<p class="fine">Hidden because of a travel warning: ${names.join(', ')}.</p>`;

/* ---------- Ansichten ---------- */

function Base({ flights, data, store, month, theme, onOpen }) {
  const { load: { net }, ui, setUi, place, base, idOf, nameOf, level } = flights;
  const pickBase = html`<${PlacePicker} label="I currently live in" place=${place} net=${net} data=${data} flights=${flights} onPick=${(id) => { store.setBase(id); setUi({ focus: null }); }} />`;
  if (!place) return html`${pickBase}<p class="empty">Choose the city you are in right now to see which countries are good for a trip.</p>`;
  const focus = (key) => setUi({ focus: ui.focus === key ? null : key });
  const home = data.countries[idOf(place.a2)], dates = { on: ui.depart, back: ui.back };
  const free = home?.a2 === 'DE' || home?.visa?.[0] === 'eu';
  const near = Object.entries(data.cities).filter(([, c]) => c.iata.some((code) => place.airports.includes(code)));
  const section = (id, label, hint, count, color, rows) => html`<section class="tripgroup" key=${id}>
    <h3><button aria-expanded=${ui.open[id] ? 'true' : 'false'} onClick=${() => setUi({ open: { ...ui.open, [id]: !ui.open[id] }, focus: null })}>
      <${Dot} color=${color} /><span>${label}<small>${hint}</small></span><em>${count}</em><${Icon} name="down" size=${16} /></button></h3>
    ${ui.open[id] && (count ? html`<ul>${rows()}</ul>` : html`<p class="empty">${id === 'home' ? 'No domestic flights' : `No direct flights in this group${ui.onlyNew ? ' with the filter “New countries only”' : ''}`}.</p>`)}
  </section>`;
  return html`${pickBase}
    ${!free && html`<p class="hint"><${Icon} name="passport" size=${17} /><span><b>Check your visa before the trip.</b> If your current visa allows only one entry, it may expire when you leave the country.</span></p>`}
    ${near.map(([id, c]) => html`<button key=${id} class="wide" onClick=${() => onOpen(id, 'nearby')}><${Icon} name="map" size=${17} />Trips without a flight from ${c.name}</button>`)}
    <${Dates} ui=${ui} setUi=${setUi} second="Return (optional)" />
    <${Options} ui=${ui} setUi=${setUi} month=${month} />
    ${TRIPS.map((t) => { const list = base.countries.filter((c) => c.trip === t.id);
      return section(t.id, t.label, t.hint, list.length, TRIP_COLOR[theme][t.id], () => list.map((c) => {
        const id = idOf(c.a2), more = c.cities.length - 1;
        return html`<${Row} key=${c.a2} id=${c.a2} country=${data.countries[id]} title=${nameOf(c.a2)} sub=${c.cities[0].city.name + (more ? ` + ${more} more` : '')} min=${c.min}
          open=${ui.focus === c.a2} onToggle=${() => focus(c.a2)} tags=${html`<${Tags} id=${id} data=${data} entries=${store.countries} month=${month} warning=${level(c.a2)} theme=${theme} />`}>
          <${Legs} net=${net} cities=${c.cities} dates=${dates} />
          ${id && html`<button class="textbtn" onClick=${() => onOpen(id)}>Country profile: ${nameOf(c.a2)}</button>`}<//>`;
      })); })}
    ${section('home', 'Domestic flights', nameOf(place.a2), base.home.length, TRIP_COLOR[theme].home, () => html`<li class="trip"><div class="more"><${Legs} net=${net} cities=${base.home} dates=${dates} /></div></li>`)}
    <${Hidden} names=${base.hidden} />
    <p class="fine">Flight time only, one way, direct flights only. Each country is listed in the group of its fastest destination.</p>`;
}

function Legs({ net, cities, dates }) {
  const [all, setAll] = useState(false);
  return html`${cities.slice(0, all ? undefined : 6).map((d) => html`<${Leg} key=${d.city.id} net=${net} leg=${d} label=${d.city.name} dates=${dates} />`)}
    ${!all && cities.length > 6 && html`<button class="textbtn" onClick=${() => setAll(true)}>Show all ${cities.length} places</button>`}`;
}

// Termine für die Suche bei Google Flights. Ohne Angabe öffnet sie sich ohne Datum.
const Dates = ({ ui, setUi, second }) => { const today = isoDay(new Date()); return html`<div class="dates">
  <label><span>Fly on</span><input type="date" min=${today} value=${ui.depart} onChange=${(e) => setUi({ depart: e.target.value, ...(ui.back && ui.back < e.target.value && { back: '' }) })} /></label>
  <label><span>${second}</span><input type="date" min=${ui.depart || today} value=${ui.back} onChange=${(e) => setUi({ back: e.target.value })} /></label></div>
  <p class="fine">Used for the Google Flights links.</p>`; };

// Filter und Monat, in beiden Ansichten gleich
const Options = ({ ui, setUi, month, children }) => html`<div class="chips options">
  <button class="chip" aria-pressed=${ui.onlyNew ? 'true' : 'false'} onClick=${() => setUi({ onlyNew: !ui.onlyNew, focus: null })}>New countries only</button>
  <${MonthPick} month=${month} onChange=${ui.setMonth} />${children}</div>`;
const MonthPick = ({ month, onChange }) => html`<label class="chip pick">Travel in <select value=${month} onChange=${(e) => onChange(+e.target.value)}>${MONTHS.map((m, i) => html`<option key=${m} value=${i} selected=${i === month}>${m}</option>`)}</select><${Icon} name="down" size=${13} /></label>`;

function Layover({ flights, data, store, month, theme, onOpen }) {
  const { load: { net }, ui, setUi, start, end, layover, idOf, nameOf, level } = flights;
  const reset = { focus: null, limit: PAGE };
  const picker = (label, place, key) => html`<${PlacePicker} key=${key} label=${label} place=${place} net=${net} data=${data} flights=${flights} onPick=${(id) => setUi({ [key]: id, ...reset })} />`;
  const blocked = [start, end].filter((p) => p && level(p.a2) === 2).map((p) => nameOf(p.a2));
  return html`
    <div class="route">${picker('From', start, 'from')}${picker('To', end, 'to')}
      ${start && end && html`<button class="round swap" aria-label="Swap start and destination" title="Swap start and destination" onClick=${() => setUi({ from: end.id, to: start.id, ...reset })}><${Icon} name="swap" size=${17} /></button>`}</div>
    ${!layover && html`<p class="empty">Choose a start and a destination to see where you can stop on the way.</p>`}
    ${blocked.length > 0 && html`<p class="hint danger"><${Icon} name="alert" size=${17} /><span>The German Foreign Office has issued a travel warning: ${[...new Set(blocked)].join(', ')}.</span></p>`}
    ${layover && (start.city === end.city ? html`<p class="empty">Start and destination are in the same city.</p>` : html`
      <${Dates} ui=${ui} setUi=${setUi} second="2nd flight (optional)" />
      <div class="direct">${layover.direct ? html`<${Leg} net=${net} leg=${layover.direct} label="Direct flight" dates=${{ on: ui.depart }} />` : html`<p>No direct flight in the data.</p>`}</div>
      <${Options} ui=${ui} setUi=${setUi} month=${month} />
      <div class="segments" role="group" aria-label="Sort by">${[['min', 'Shortest flight time'], ['detour', 'Smallest detour']].map(([id, label]) => html`<button key=${id} aria-pressed=${ui.sort === id ? 'true' : 'false'} onClick=${() => setUi({ sort: id, ...reset })}>${label}</button>`)}</div>
      <h3 class="count">${layover.stops.length} ${layover.stops.length === 1 ? 'possible stopover' : 'possible stopovers'}</h3>
      ${!layover.stops.length && html`<p class="empty">${layover.total ? 'You have already been to the countries of all these stopovers.' : 'There is no connection with just one stop. Try a larger airport nearby.'}</p>`}
      <ul class="stops">${layover.stops.slice(0, ui.limit).map((s) => { const id = idOf(s.city.a2);
        return html`<${Row} key=${s.city.id} id=${s.city.id} country=${data.countries[id]} title=${s.city.name} sub=${`${nameOf(s.city.a2) === s.city.name ? '' : `${nameOf(s.city.a2)} · `}${s.detour < 50 ? 'hardly any detour' : `${s.detour.toLocaleString('en-GB')} km detour`}`} min=${s.min}
          open=${ui.focus === s.city.id} onToggle=${() => setUi({ focus: ui.focus === s.city.id ? null : s.city.id })} tags=${html`<${Tags} id=${id} data=${data} entries=${store.countries} month=${month} warning=${level(s.city.a2)} theme=${theme} />`}>
          <${Leg} net=${net} leg=${s.legs[0]} label="1st flight" dates=${{ on: ui.depart }} /><${Leg} net=${net} leg=${s.legs[1]} label="2nd flight" dates=${{ on: ui.back }} />
          ${s.change && html`<p class="fine">Note: you need to change airports in ${s.city.name}. You arrive at ${s.legs[0].to} and leave from ${s.legs[1].from}.</p>`}
          <p class="fine">${s.airline ? `${net.airlines[s.airline]} flies both routes, so you can probably book a single ticket.` : 'No airline flies both routes. You may need two tickets.'}</p>
          ${id && html`<button class="textbtn" onClick=${() => onOpen(id)}>Country profile: ${nameOf(s.city.a2)}</button>`}<//>`; })}</ul>
      ${layover.stops.length > ui.limit && html`<button class="wide" onClick=${() => setUi({ limit: ui.limit + 20 })}>Show more (${layover.stops.length - ui.limit})</button>`}
      <${Hidden} names=${layover.hidden} />
      <p class="fine">All times are flight times only, without time for changing planes. You may not be able to book flights with different airlines on one ticket. The visa information applies if you enter the country during your stop.</p>`)}`;
}

function age(date) {
  const months = Math.floor((Date.now() - Date.parse(date)) / (30.4 * 864e5));
  return months < 1 ? 'less than 1 month old' : `about ${months} ${months === 1 ? 'month' : 'months'} old`;
}

export function FlightsPanel({ flights, data, store, view, setView, onOpen, theme, notify }) {
  const { load, setLoad, ui, setUi } = flights, { status, net } = load;
  const fetchData = async () => {
    setLoad({ ...load, status: 'loading', progress: 0, error: null });
    try {
      const { net: fresh, saved } = await loadFlights((progress) => setLoad((l) => ({ ...l, progress })));
      setLoad({ status: 'ready', net: fresh });
      if (!saved) notify('Your browser could not save the flight data. You will need to load it again on your next visit.');
    } catch (err) { setLoad({ status: net ? 'ready' : 'missing', net, error: err.message }); }
  };
  const percent = Math.round((load.progress ?? 0) * 100);
  const progress = status === 'loading' && html`<div class="progress" role="progressbar" aria-label="Loading flight data" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${percent}>
    <i><b style=${{ width: `${percent}%` }}></b></i><span>${percent < 97 ? `Loading flight data, ${percent}%` : 'Almost done, preparing the data'}</span></div>`;
  const error = load.error && html`<p class="hint danger" role="alert"><${Icon} name="alert" size=${17} /><span>${load.error}</span></p>`;
  if (!net) {
    if (status === 'new' || status === 'checking') return html`<p class="empty">One moment…</p>`;
    return html`<div class="intro"><${Icon} name="plane" size=${30} /><h2>Where can you go from here?</h2>
      <p>Find countries for a short trip and good stopovers on long journeys.</p>
      ${progress || html`${error}<button class="primary" onClick=${fetchData}>${load.error ? 'Try again' : 'Load flight data'} (about ${DOWNLOAD_MB} MB)</button>
      <p class="fine">The data comes straight from GitHub and then stays on this device.</p>`}</div>`;
  }
  const props = { flights: { ...flights, ui: { ...ui, setMonth: (month) => setView({ month }) } }, data, store, month: view.month, theme, onOpen };
  return html`
    <div class="segments" role="group" aria-label="Flights">${[['base', 'My base'], ['stops', 'Stopovers']].map(([id, label]) => html`<button key=${id} aria-pressed=${ui.view === id ? 'true' : 'false'} onClick=${() => setUi({ view: id, focus: null })}>${label}</button>`)}</div>
    ${ui.view === 'base' ? html`<${Base} ...${props} />` : html`<${Layover} ...${props} />`}
    <footer class="source">
      <p class="fine">Flight data from ${formatDate(net.date ?? KNOWN_DATE)}${net.date ? ', ' : ' or newer, at most '}${age(net.date ?? KNOWN_DATE)}. Routes may be new, seasonal or no longer in service. Source: <a href=${SOURCE_PAGE} target="_blank" rel="noopener">airline-route-data</a>. Prices are only shown in the flight search.</p>
      ${error}${progress || html`<button class="textbtn" onClick=${fetchData}>Reload flight data (about ${DOWNLOAD_MB} MB)</button>`}
    </footer>`;
}
