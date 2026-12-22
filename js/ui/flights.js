// „Flüge“: Ziele ab dem Wohnort und mögliche Zwischenstopps
import { html, useCallback, useEffect, useMemo, useRef, useState } from '../../vendor/preact.js';
import { MONTHS, VISITED_COLOR, WISH, formatDate, seasonFit, visaText } from '../data.js';
import { DOWNLOAD_MB, KNOWN_DATE, SOURCE_PAGE, TRIPS, directCountries, duration, findPlace, flightSearchUrl, loadFlights, savedFlights, searchPlaces, stopovers } from '../flights.js';
import { TRIP_COLOR, baseModel, fitZoom, stopModel } from '../flight-map.js';
import { Dot, Flag, Icon } from './bits.js';

const regionNames = new Intl.DisplayNames('de', { type: 'region' });
const PAGE = 10;

// Gemeinsamer Zustand für Liste und Karte. Läuft in der App, damit die Auswahl beim Wechsel der Ansicht bleibt.
export function useFlights({ core, warnings, store, theme, active, needed, fly }) {
  const [load, setLoad] = useState({ status: 'new' }); // new, checking, missing, loading, ready
  const [ui, patchUi] = useState({ view: 'base', open: { day: true, weekend: true }, focus: null, from: null, to: null, sort: 'min', onlyNew: false, limit: PAGE });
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
    else { const mid = middle(start.ll, end.ll); fly(mid, fitZoom(mid, [start.ll, end.ll])); }
  }, [mapReady, ui.view, place?.id, start?.id, end?.id]);

  const tone = TRIP_COLOR[theme];
  const legend = !mapReady ? null : ui.view === 'base'
    ? TRIPS.filter((t) => ui.open[t.id]).map((t) => ({ color: tone[t.id], label: `${t.label}, ${t.hint}` }))
    : [{ color: tone.weekend, label: `Zwischenstopps ${start.name} – ${end.name}` }];
  const note = (id) => {
    if (!mapReady || ui.view !== 'base' || !id) return null;
    const hit = base.countries.find((c) => idOf(c.a2) === id);
    return hit && `${duration(hit.min)} Flug nach ${hit.cities[0].city.name}`;
  };
  return { load, setLoad, ui, setUi, place, start, end, base, layover, legend, note, decorate, idOf, nameOf, level };
}

// Schnellster Direktflug zwischen genau den gewählten Flughäfen
function directFlight(net, start, end) {
  const hits = start.airports.flatMap((from) => net.airports[from].routes.filter((r) => end.airports.includes(r.to)).map((r) => ({ from, ...r })));
  return hits.sort((a, b) => a.min - b.min)[0] ?? null;
}

function middle([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180;
  const v = [[lon1, lat1], [lon2, lat2]].map(([lon, lat]) => [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)]);
  const [x, y, z] = v[0].map((n, i) => n + v[1][i]);
  return [Math.atan2(y, x) / r, Math.atan2(z, Math.hypot(x, y)) / r];
}

/* ---------- Bausteine ---------- */

const CountryFlag = ({ country, size = 26 }) => (country ? html`<${Flag} country=${country} size=${size} />` : html`<${Icon} name="globe" size=${size} />`);

function PlacePicker({ label, place, net, data, flights, onPick, placeholder = 'Stadt, Flughafen oder Land' }) {
  const [query, setQuery] = useState(null); // null = geschlossen
  const [active, setActive] = useState(0);
  const input = useRef(), button = useRef(), id = `ort-${label.replace(/\W/g, '')}`;
  const editing = query !== null || !place;
  const results = editing ? searchPlaces(net, query ?? '', flights.nameOf) : [];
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
  const detail = (p) => `${flights.nameOf(p.a2)} · ${p.airports.length > 1 ? `alle Flughäfen (${p.airports.join(', ')})` : p.title || p.airports[0]}`;
  if (!editing) {
    return html`<button class="place" ref=${button} onClick=${() => setQuery('')} aria-label=${`${label}: ${place.name}, ändern`}>
      ${flag(place)}<span><small>${label}</small><b>${place.name}</b></span><em>Ändern</em></button>`;
  }
  return html`<div class="picker" onFocusOut=${(e) => place && !e.currentTarget.contains(e.relatedTarget) && close()}>
    <label class="place"><${Icon} name="search" size=${17} /><span><small>${label}</small>
      <input ref=${input} type="search" autocomplete="off" spellcheck="false" placeholder=${placeholder} role="combobox" aria-expanded=${results.length ? 'true' : 'false'} aria-controls=${id}
        aria-activedescendant=${results.length ? `${id}-${active}` : null} value=${query ?? ''} onKeyDown=${keys} onInput=${(e) => { setQuery(e.target.value); setActive(0); }} /></span></label>
    ${query?.trim() && html`<ul id=${id} role="listbox" aria-label=${label}>
      ${results.map((p, i) => html`<li key=${p.id} id=${`${id}-${i}`} role="option" aria-selected=${i === active ? 'true' : 'false'}
        onPointerDown=${(e) => e.preventDefault()} onClick=${() => pick(p)}>${flag(p)}<span>${p.name}<small>${detail(p)}</small></span></li>`)}
      ${!results.length && html`<li class="none">Kein Ort mit Linienflügen gefunden</li>`}
    </ul>`}
  </div>`;
}

const SEASON_TEXT = ['Nicht die beste Reisezeit', 'Teils gute Reisezeit', 'Gute Reisezeit'];

function Tags({ id, data, entries, month, warning, theme }) {
  const c = data.countries[id], e = entries[id];
  if (!c) return html`<div class="tags"><span>Keine Länderangaben</span></div>`;
  return html`<div class="tags">
    ${e?.visited ? html`<span><${Dot} color=${VISITED_COLOR[theme]} />Schon besucht</span>` : html`<span>Noch nicht besucht</span>`}
    ${e?.wish && html`<span><${Dot} color=${WISH[e.wish].color} />${WISH[e.wish].short}</span>`}
    <span>${c.visa || c.a2 === 'DE' ? visaText(c) : 'Visum: keine Angabe'}</span>
    ${(c.months || c.sub) && html`<span class=${`fit${seasonFit(c, month)}`}>${SEASON_TEXT[seasonFit(c, month)]}</span>`}
    ${warning === 1 && html`<span class="partial"><${Icon} name="alert" size=${13} />Teilreisewarnung</span>`}
  </div>`;
}

const airlineNames = (net, codes) => {
  const names = codes.map((c) => net.airlines[c] ?? c);
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} und ${names.length - 3} weitere` : names.join(', ');
};
const Leg = ({ net, leg, label }) => html`<div class="leg">
  <span><b>${label}</b> ${leg.from} – ${leg.to} · ${duration(leg.min)}<small>${airlineNames(net, leg.by)}</small></span>
  <a href=${flightSearchUrl(leg.from, leg.to)} target="_blank" rel="noopener" aria-label=${`${leg.from} nach ${leg.to} bei Google Flights suchen`}>Flug suchen<${Icon} name="link" size=${14} /></a>
</div>`;

const Row = ({ id, country, title, sub, min, open, onToggle, children, tags }) => html`<li class=${`trip${open ? ' open' : ''}`} key=${id}>
  <button aria-expanded=${open ? 'true' : 'false'} onClick=${onToggle}>
    <${CountryFlag} country=${country} />
    <span class="what"><b>${title}</b><small>${sub}</small></span><span class="time">${duration(min)}</span><${Icon} name="down" size=${16} />
  </button>
  ${tags}${open && html`<div class="more">${children}</div>`}
</li>`;

const Hidden = ({ names }) => names.length > 0 && html`<p class="fine">Ausgeblendet wegen Reisewarnung: ${names.join(', ')}.</p>`;

/* ---------- Ansichten ---------- */

function Base({ flights, data, store, month, theme, onOpen }) {
  const { load: { net }, ui, setUi, place, base, idOf, nameOf, level } = flights;
  const pickBase = html`<${PlacePicker} label="Hier wohne ich gerade" place=${place} net=${net} data=${data} flights=${flights} onPick=${(id) => { store.setBase(id); setUi({ focus: null }); }} />`;
  if (!place) return html`${pickBase}<p class="empty">Wähle die Stadt, in der du gerade bist. Dann siehst du, welche Länder sich für einen Ausflug anbieten.</p>`;
  const focus = (key) => setUi({ focus: ui.focus === key ? null : key });
  const home = data.countries[idOf(place.a2)];
  const free = home?.a2 === 'DE' || home?.visa?.[0] === 'eu';
  const section = (id, label, hint, count, color, rows) => html`<section class="tripgroup" key=${id}>
    <h3><button aria-expanded=${ui.open[id] ? 'true' : 'false'} onClick=${() => setUi({ open: { ...ui.open, [id]: !ui.open[id] }, focus: null })}>
      <${Dot} color=${color} /><span>${label}<small>${hint}</small></span><em>${count}</em><${Icon} name="down" size=${16} /></button></h3>
    ${ui.open[id] && (count ? html`<ul>${rows()}</ul>` : html`<p class="empty">${id === 'home' ? 'Keine Inlandsflüge' : 'Keine Direktflüge'} in dieser Gruppe${ui.onlyNew && id !== 'home' ? ' mit dem Filter „Nur neue Länder“' : ''}.</p>`)}
  </section>`;
  return html`${pickBase}
    ${!free && html`<p class="hint"><${Icon} name="passport" size=${17} /><span><b>Vor dem Ausflug das Visum prüfen.</b> Erlaubt dein Visum für ${nameOf(place.a2)} nur eine Einreise, kann es mit der Ausreise verfallen.</span></p>`}
    <${Options} ui=${ui} setUi=${setUi} month=${month} />
    ${TRIPS.map((t) => { const list = base.countries.filter((c) => c.trip === t.id);
      return section(t.id, t.label, t.hint, list.length, TRIP_COLOR[theme][t.id], () => list.map((c) => {
        const id = idOf(c.a2), more = c.cities.length - 1;
        return html`<${Row} key=${c.a2} id=${c.a2} country=${data.countries[id]} title=${nameOf(c.a2)} sub=${c.cities[0].city.name + (more ? ` + ${more} ${more === 1 ? 'Ort' : 'Orte'}` : '')} min=${c.min}
          open=${ui.focus === c.a2} onToggle=${() => focus(c.a2)} tags=${html`<${Tags} id=${id} data=${data} entries=${store.countries} month=${month} warning=${level(c.a2)} theme=${theme} />`}>
          <${Legs} net=${net} cities=${c.cities} />
          ${id && html`<button class="textbtn" onClick=${() => onOpen(id)}>Mehr über ${nameOf(c.a2)}</button>`}<//>`;
      })); })}
    ${section('home', `Innerhalb von ${nameOf(place.a2)}`, 'Inlandsflüge', base.home.length, TRIP_COLOR[theme].home, () => html`<li class="trip"><div class="more"><${Legs} net=${net} cities=${base.home} /></div></li>`)}
    <${Hidden} names=${base.hidden} />
    <p class="fine">Reine Flugzeit für eine Strecke, nur Direktflüge. Ein Land steht in der Gruppe seines schnellsten Ziels.</p>`;
}

function Legs({ net, cities }) {
  const [all, setAll] = useState(false);
  return html`${cities.slice(0, all ? undefined : 6).map((d) => html`<${Leg} key=${d.city.id} net=${net} leg=${d} label=${d.city.name} />`)}
    ${!all && cities.length > 6 && html`<button class="textbtn" onClick=${() => setAll(true)}>Alle ${cities.length} Orte zeigen</button>`}`;
}

// Filter und Monat, in beiden Ansichten gleich
const Options = ({ ui, setUi, month, children }) => html`<div class="chips options">
  <button class="chip" aria-pressed=${ui.onlyNew ? 'true' : 'false'} onClick=${() => setUi({ onlyNew: !ui.onlyNew, focus: null })}>Nur neue Länder</button>
  <${MonthPick} month=${month} onChange=${ui.setMonth} />${children}</div>`;
const MonthPick = ({ month, onChange }) => html`<label class="chip pick">Reisezeit im <select value=${month} onChange=${(e) => onChange(+e.target.value)}>${MONTHS.map((m, i) => html`<option key=${m} value=${i} selected=${i === month}>${m}</option>`)}</select><${Icon} name="down" size=${13} /></label>`;

function Layover({ flights, data, store, month, theme, onOpen }) {
  const { load: { net }, ui, setUi, start, end, layover, idOf, nameOf, level } = flights;
  const reset = { focus: null, limit: PAGE };
  const picker = (label, place, key) => html`<${PlacePicker} key=${key} label=${label} place=${place} net=${net} data=${data} flights=${flights} onPick=${(id) => setUi({ [key]: id, ...reset })} />`;
  const blocked = [start, end].filter((p) => p && level(p.a2) === 2).map((p) => nameOf(p.a2));
  return html`
    <div class="route">${picker('Start', start, 'from')}${picker('Ziel', end, 'to')}
      ${start && end && html`<button class="round swap" aria-label="Start und Ziel tauschen" title="Start und Ziel tauschen" onClick=${() => setUi({ from: end.id, to: start.id, ...reset })}><${Icon} name="swap" size=${17} /></button>`}</div>
    ${!layover && html`<p class="empty">Wähle Start und Ziel. Dann siehst du, wo du unterwegs einen Stopp einlegen kannst.</p>`}
    ${blocked.length > 0 && html`<p class="hint danger"><${Icon} name="alert" size=${17} /><span>Für ${[...new Set(blocked)].join(' und ')} gilt eine Reisewarnung des Auswärtigen Amts.</span></p>`}
    ${layover && (start.city === end.city ? html`<p class="empty">Start und Ziel liegen in derselben Stadt.</p>` : html`
      <div class="direct">${layover.direct ? html`<${Leg} net=${net} leg=${layover.direct} label="Direktflug" />` : html`<p>Kein Direktflug in den Daten.</p>`}</div>
      <${Options} ui=${ui} setUi=${setUi} month=${month} />
      <div class="segments" role="group" aria-label="Sortieren">${[['min', 'Kürzeste Flugzeit'], ['detour', 'Kleinster Umweg']].map(([id, label]) => html`<button key=${id} aria-pressed=${ui.sort === id ? 'true' : 'false'} onClick=${() => setUi({ sort: id, ...reset })}>${label}</button>`)}</div>
      <h3 class="count">${layover.stops.length} ${layover.stops.length === 1 ? 'möglicher Zwischenstopp' : 'mögliche Zwischenstopps'}</h3>
      ${!layover.stops.length && html`<p class="empty">${layover.total ? 'In allen Ländern dieser Zwischenstopps warst du schon.' : 'Mit nur einem Stopp gibt es keine Verbindung. Versuch es mit einem größeren Flughafen in der Nähe.'}</p>`}
      <ul class="stops">${layover.stops.slice(0, ui.limit).map((s) => { const id = idOf(s.city.a2);
        return html`<${Row} key=${s.city.id} id=${s.city.id} country=${data.countries[id]} title=${s.city.name} sub=${`${nameOf(s.city.a2) === s.city.name ? '' : `${nameOf(s.city.a2)} · `}${s.detour < 50 ? 'kaum Umweg' : `${s.detour.toLocaleString('de')} km Umweg`}`} min=${s.min}
          open=${ui.focus === s.city.id} onToggle=${() => setUi({ focus: ui.focus === s.city.id ? null : s.city.id })} tags=${html`<${Tags} id=${id} data=${data} entries=${store.countries} month=${month} warning=${level(s.city.a2)} theme=${theme} />`}>
          <${Leg} net=${net} leg=${s.legs[0]} label="1. Flug" /><${Leg} net=${net} leg=${s.legs[1]} label="2. Flug" />
          ${s.change && html`<p class="fine">Achtung, Flughafenwechsel in ${s.city.name}: Ankunft ${s.legs[0].to}, Weiterflug ${s.legs[1].from}.</p>`}
          <p class="fine">${s.airline ? `${net.airlines[s.airline]} fliegt beide Strecken. Das spricht für ein gemeinsames Ticket.` : 'Keine Airline fliegt beide Strecken. Eventuell brauchst du zwei Tickets.'}</p>
          ${id && html`<button class="textbtn" onClick=${() => onOpen(id)}>Mehr über ${nameOf(s.city.a2)}</button>`}<//>`; })}</ul>
      ${layover.stops.length > ui.limit && html`<button class="wide" onClick=${() => setUi({ limit: ui.limit + 20 })}>Weitere zeigen (${layover.stops.length - ui.limit})</button>`}
      <${Hidden} names=${layover.hidden} />
      <p class="fine">Alle Zeiten sind reine Flugzeiten ohne Umsteigezeit. Strecken verschiedener Airlines lassen sich eventuell nicht auf einem Ticket buchen. Die Visumangabe gilt, wenn du beim Stopp einreist.</p>`)}`;
}

function age(date) {
  const months = Math.floor((Date.now() - Date.parse(date)) / (30.4 * 864e5));
  return months < 1 ? 'weniger als 1 Monat alt' : `etwa ${months} ${months === 1 ? 'Monat' : 'Monate'} alt`;
}

export function FlightsPanel({ flights, data, store, view, setView, onOpen, theme, notify }) {
  const { load, setLoad, ui, setUi } = flights, { status, net } = load;
  const fetchData = async () => {
    setLoad({ ...load, status: 'loading', progress: 0, error: null });
    try {
      const { net: fresh, saved } = await loadFlights((progress) => setLoad((l) => ({ ...l, progress })));
      setLoad({ status: 'ready', net: fresh });
      if (!saved) notify('Dein Browser konnte die Flugdaten nicht merken. Beim nächsten Besuch musst du sie neu laden.');
    } catch (err) { setLoad({ status: net ? 'ready' : 'missing', net, error: err.message }); }
  };
  const percent = Math.round((load.progress ?? 0) * 100);
  const progress = status === 'loading' && html`<div class="progress" role="progressbar" aria-label="Flugdaten laden" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${percent}>
    <i><b style=${{ width: `${percent}%` }}></b></i><span>${percent < 97 ? `Flugdaten werden geladen, ${percent} %` : 'Fast fertig, Daten werden vorbereitet'}</span></div>`;
  const error = load.error && html`<p class="hint danger" role="alert"><${Icon} name="alert" size=${17} /><span>${load.error}</span></p>`;
  if (!net) {
    if (status === 'new' || status === 'checking') return html`<p class="empty">Einen Moment …</p>`;
    return html`<div class="intro"><${Icon} name="plane" size=${30} /><h2>Wohin kommst du von hier aus?</h2>
      <p>Finde Länder für einen Ausflug und gute Zwischenstopps auf langen Reisen.</p>
      ${progress || html`${error}<button class="primary" onClick=${fetchData}>${load.error ? 'Noch einmal versuchen' : 'Flugdaten laden'} (etwa ${DOWNLOAD_MB} MB)</button>
      <p class="fine">Die Daten kommen direkt von GitHub und bleiben danach auf diesem Gerät.</p>`}</div>`;
  }
  const props = { flights: { ...flights, ui: { ...ui, setMonth: (month) => setView({ month }) } }, data, store, month: view.month, theme, onOpen };
  return html`
    <div class="segments" role="group" aria-label="Flüge">${[['base', 'Meine Basis'], ['stops', 'Zwischenstopps']].map(([id, label]) => html`<button key=${id} aria-pressed=${ui.view === id ? 'true' : 'false'} onClick=${() => setUi({ view: id, focus: null })}>${label}</button>`)}</div>
    ${ui.view === 'base' ? html`<${Base} ...${props} />` : html`<${Layover} ...${props} />`}
    <footer class="source">
      <p class="fine">Flugdaten vom ${formatDate(net.date ?? KNOWN_DATE)}${net.date ? ', ' : ' oder neuer, höchstens '}${age(net.date ?? KNOWN_DATE)}. Strecken können neu, saisonal oder eingestellt sein. Quelle: <a href=${SOURCE_PAGE} target="_blank" rel="noopener">airline-route-data</a>. Preise zeigt erst die Flugsuche.</p>
      ${error}${progress || html`<button class="textbtn" onClick=${fetchData}>Flugdaten neu laden (etwa ${DOWNLOAD_MB} MB)</button>`}
    </footer>`;
}
