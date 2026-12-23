import { html, render, useEffect, useMemo, useRef, useState } from '../vendor/preact.js';
import { Globe } from './globe.js';
import { Store } from './store.js';
import { loadCore, loadDetail, loadNewerWarnings, temperature, visaText, MONTHS, VISITED_COLOR, WISH } from './data.js';
import { buildModel, legend } from './layers.js';
import { Explore, MonthBar } from './ui/explore.js';
import { Mine, statistics } from './ui/mine.js';
import { Country } from './ui/country.js';
import { City } from './ui/city.js';
import { euro, isCity } from './city.js';
import { Search } from './ui/search.js';
import { Finder, Scope, useFinder } from './ui/finder.js';
import { Compare } from './ui/costs.js';
import { MAX_COMPARE } from './costs.js';
import { finderLegend, highlight } from './finder.js';
import { FlightsPanel, useFlights } from './ui/flights.js';
import { AddPlace, Trip, useTrip } from './ui/trip.js';
import { Icon, Legend } from './ui/bits.js';

const mobileQuery = matchMedia('(max-width: 860px)');

function useMobile() {
  const [mobile, setMobile] = useState(mobileQuery.matches);
  useEffect(() => {
    const update = () => setMobile(mobileQuery.matches);
    mobileQuery.addEventListener('change', update);
    return () => mobileQuery.removeEventListener('change', update);
  }, []);
  return mobile;
}

function Tooltip({ hover, data, warnings, view, hit, note }) {
  if (!hover) return null;
  const city = data.cities[hover.id], home = city?.c ?? hover.id, c = data.countries[home];
  if (!c) return null;
  const level = warnings.countries[home]?.[0], t = temperature(c, view.month);
  return html`<div class=${`tip${hover.y < 110 ? ' below' : ''}`} style=${{ left: `${hover.x}px`, top: `${hover.y}px` }}>
    <b>${city?.name ?? c.name}</b><span>${city ? `~${euro(city.cost)} a month · ${city.fixed} Mbps` : visaText(c)}</span>
    ${hit && html`<span>Rank ${hit.place} · Score ${hit.score}</span>`}
    ${note && html`<span>${note}</span>`}
    ${view.mode === 'best' && !hit && !city && html`<span>Avg. ${t.value}°C in ${MONTHS[view.month]}${t.estimated ? ' (estimated)' : ''}</span>`}
    ${level > 0 && html`<span class="warn">${level === 2 ? 'Travel warning' : 'Partial travel warning'}</span>`}
  </div>`;
}

function BackupMenu({ store, notify }) {
  const [open, setOpen] = useState(false);
  const file = useRef();
  const save = () => {
    const url = URL.createObjectURL(new Blob([store.exportBackup()], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `my-globe-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setOpen(false);
  };
  const load = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    setOpen(false);
    if (!f) return;
    try { store.importBackup(await f.text()); notify('Import complete. Both versions have been merged.'); } catch (err) { notify(err.message); }
  };
  return html`<div class="menu" onFocusOut=${(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)} onKeyDown=${(e) => e.key === 'Escape' && setOpen(false)}>
    <button class="round glass" aria-label="Back up or transfer data" title="Back up or transfer data" aria-expanded=${open ? 'true' : 'false'} onClick=${() => setOpen(!open)}><${Icon} name="download" /></button>
    ${open && html`<div class="glass">
      <button onClick=${save}><${Icon} name="download" />Export to file</button>
      <button onClick=${() => file.current.click()}><${Icon} name="upload" />Import from file</button>
      <p>Use this to move your data between phone and laptop. An import never deletes anything. For each place, the newer change is kept.</p>
    </div>`}
    <input ref=${file} type="file" accept=".json,application/json" hidden onChange=${load} />
  </div>`;
}

const SUMMARY = [['visited', 'Visited'], ['want', 'Wishlist'], ['neutral', 'Undecided'], ['no', 'Not interested'], ['open', 'Unmarked']];
const Summary = ({ stats, theme, onPick }) => html`<div class="summary glass" role="group" aria-label="Overview">
  ${SUMMARY.map(([key, label]) => html`<button key=${key} onClick=${() => onPick(key)}>
    <b>${stats[key]}</b><span><i class=${`dot${key === 'open' ? ' hollow' : ''}`} style=${{ background: key === 'visited' ? VISITED_COLOR[theme] : WISH[key]?.color }}></i>${label}</span></button>`)}
</div>`;

// Kurze Wörter, damit alle Punkte auch bei 360 px Breite lesbar nebeneinander passen
const TABS = [['map', 'globe', 'Globe'], ['explore', 'layers', 'Views', 'Map views'], ['finder', 'finder', 'Finder'], ['trip', 'route', 'Trip'], ['flights', 'plane', 'Flights'], ['mine', 'list', 'Places', 'My countries']];
const TabButtons = ({ tabs, tab, onPick, size }) => tabs.map(([id, icon, label, title]) => html`<button key=${id} aria-pressed=${tab === id ? 'true' : 'false'} title=${title} aria-label=${title} onClick=${() => onPick(id)}><${Icon} name=${icon} size=${size} />${label}</button>`);
const SPECIAL = ['finder', 'flights', 'trip'];

function App({ store, core }) {
  const mobile = useMobile();
  const [, refresh] = useState(0);
  const [warnings, setWarnings] = useState(core.warnings);
  const [view, patchView] = useState({ mode: 'mine', month: new Date().getMonth(), overlays: { warn: false, hazard: false, cities: true, labels: false } });
  const [tab, setTab] = useState(mobile ? 'map' : 'explore');
  const [filter, setFilter] = useState('visited');
  const [selected, setSelected] = useState(null);
  const [hover, setHover] = useState(null);
  const [toast, setToast] = useState(null);
  const canvas = useRef(), globe = useRef(), side = useRef(), detail = useRef();
  const setView = (patch) => patchView((v) => ({ ...v, ...patch }));
  const { theme } = store, entries = store.entries;
  // Zielfinder, Flugkarte und Route bleiben auf dem Globus sichtbar, wenn das Blatt auf dem Handy zugeht
  const [special, setSpecial] = useState(null);
  useEffect(() => { if (tab !== 'map') setSpecial(SPECIAL.includes(tab) ? tab : null); }, [tab]);
  const [comparing, setComparing] = useState(false); // Kostenvergleich statt Rangliste im Finder
  const finding = special === 'finder' && !comparing;
  const flights = useFlights({ core, warnings, store, theme, active: special === 'flights', needed: !!special, fly: (ll, zoom) => globe.current.flyTo(ll, zoom) });
  const trip = useTrip({ core, warnings, store, active: special === 'trip', net: flights.load.net, fly: (ll, zoom) => globe.current.flyTo(ll, zoom) });
  const { period, result } = useFinder({ data: core, warnings, entries, settings: store.finder, active: finding, net: flights.load.net, place: flights.place });

  useEffect(() => {
    store.onError = setToast;
    const off = store.subscribe(() => refresh((n) => n + 1));
    const sync = (e) => store.syncFrom(e);
    addEventListener('storage', sync);
    globe.current = new Globe(canvas.current, {
      onHover: (id, x, y) => setHover(id ? { id, x, y } : null),
      onSelect: (id) => {
        setHover(null); setSelected(id);
        // Auf dem Handy verdeckt das Blatt den unteren Teil, daher das Land in die Mitte holen
        if (id && mobileQuery.matches) globe.current.flyTo((core.cities[id] ?? core.countries[id]).ll);
      },
    });
    globe.current.setMap(core.map, core.countries);
    loadDetail().then((d) => globe.current.setDetail(d)).catch(() => {});
    loadNewerWarnings(core.warnings).then((w) => w && setWarnings(w));
    return () => { off(); removeEventListener('storage', sync); };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#070C18' : '#DCE9F6';
  }, [theme]);
  useEffect(() => {
    if (!finding) {
      const model = buildModel({ data: core, warnings, entries, view, theme, selected });
      return globe.current.setModel(special === 'trip' && trip.stops.length ? trip.decorate(model) : flights.decorate(model));
    }
    const model = buildModel({ data: core, warnings, entries, view: { ...view, mode: 'mine', month: period.from, overlays: { ...view.overlays, cities: store.finder.scope === 'cities' } }, theme, selected });
    globe.current.setModel(highlight(model, result.items));
  }, [warnings, entries, view, theme, selected, special, result, flights.decorate, trip.decorate]);
  // Neuer Platz 1: kurz warten, damit der Globus beim Schieben der Regler ruhig bleibt
  const first = finding ? result.items[0] : null;
  useEffect(() => {
    if (!first || selected) return;
    const timer = setTimeout(() => globe.current.flyTo(first.ll), 400);
    return () => clearTimeout(timer);
  }, [first?.id]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') setSelected(null); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  useEffect(() => { detail.current?.scrollTo(0, 0); }, [selected]);
  useEffect(() => { if (!selected) side.current?.scrollTo(0, 0); }, [tab]);

  const sheet = mobile && (selected || tab !== 'map');
  const showMonth = (view.mode === 'best' || view.overlays.hazard) && !sheet && !special;
  useEffect(() => {
    globe.current.setInset(mobile
      ? { left: 0, right: 0, top: 64, bottom: sheet ? innerHeight * 0.56 : showMonth ? 250 : 150 }
      : { left: 356, right: selected ? 392 : 64, top: 76, bottom: showMonth ? 176 : 84 });
  }, [mobile, sheet, selected, showMonth]);

  const stats = useMemo(() => statistics(core.countries, entries), [entries]);
  const open = (id) => {
    setSelected(id);
    if (isCity(id)) globe.current.flyTo(core.cities[id].ll, Math.max(3.4, globe.current.zoom)); else globe.current.showCountry(id);
  };
  const startFrom = (city) => { store.setBase(`@${city.iata[0]}`); flights.setUi({ view: 'base' }); setSelected(null); setTab('flights'); };
  const addToTrip = (id) => { trip.add(id); setSelected(null); setTab('trip'); };
  const addToCompare = (id) => {
    const others = store.compare.filter((x) => x !== id && core.cities[x]);
    store.setCompare([...others.slice(-(MAX_COMPARE - 1)), id]);
    setComparing(true); setSelected(null); setTab('finder');
  };
  const goTab = (t) => { setSelected(null); setTab(mobile && t === tab && !selected ? 'map' : t); };
  const pickSummary = (key) => { setFilter(key); setTab('mine'); setSelected(null); if (view.mode !== 'mine') setView({ mode: 'mine' }); };
  const close = () => { if (selected) setSelected(null); else setTab('map'); };

  const explore = html`<${Explore} view=${view} setView=${setView} theme=${theme} warnings=${warnings} />`;
  const mine = html`<${Mine} data=${core} entries=${entries} store=${store} stats=${stats} filter=${filter} setFilter=${setFilter} onOpen=${open} theme=${theme} />`;
  const compare = html`<div><${Scope} value="compare" onPick=${(scope) => { setComparing(false); store.setFinder({ scope }); }} />
    <${Compare} data=${core} store=${store} onOpen=${open} picker=${(p) => html`<${AddPlace} data=${core} cities=${true} ...${p} />`} /></div>`;
  const finder = comparing ? compare : html`<${Finder} store=${store} period=${period} result=${result} entries=${entries} flightFrom=${flights.place?.name} onFlights=${() => setTab('flights')} onOpen=${open} onCompare=${() => setComparing(true)} />`;
  const flightPanel = html`<${FlightsPanel} flights=${flights} data=${core} warnings=${warnings} store=${store} view=${view} setView=${setView} onOpen=${open} theme=${theme} notify=${setToast} />`;
  const tripPanel = html`<${Trip} trip=${trip} store=${store} data=${core} net=${flights.load.net} onOpen=${open} onFlights=${() => setTab('flights')} notify=${setToast} />`;
  const panel = { explore, mine, finder, flights: flightPanel, trip: tripPanel }[tab];
  const shared = selected && { key: selected, id: selected, data: core, entry: store.get(selected), warning: warnings.countries[core.cities[selected]?.c ?? selected], month: view.month, finding: finding && { period, result }, store, onTrip: addToTrip, onClose: () => setSelected(null) };
  const details = selected && (isCity(selected) ? html`<${City} ...${shared} onCountry=${open} onBase=${startFrom} onCompare=${addToCompare} />` : html`<${Country} ...${shared} onOpen=${open} />`);
  const items = finding ? finderLegend(theme) : special === 'trip' ? [] : flights.legend ?? legend(view.mode, theme);

  return html`
    <canvas ref=${canvas} tabindex="0" role="application" aria-label="Globe. Use the arrow keys to rotate, plus and minus to zoom. Use the search to find countries."></canvas>
    <header class="top">
      <div class="brand">my globe.</div>
      <${Search} countries=${core.countries} cities=${core.cities} entries=${entries} onPick=${open} theme=${theme} />
      <div class="actions">
        <button class="round glass" aria-label=${theme === 'dark' ? 'Light theme' : 'Dark theme'} title=${theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick=${() => store.setTheme(theme === 'dark' ? 'light' : 'dark')}><${Icon} name=${theme === 'dark' ? 'sun' : 'moon'} /></button>
        <${BackupMenu} store=${store} notify=${setToast} />
      </div>
    </header>

    ${!mobile && html`<aside class="side glass">
      <nav><${TabButtons} tabs=${TABS.slice(1)} tab=${tab} onPick=${setTab} size=${18} /></nav>
      <div class="scroll" ref=${side}>${panel}</div>
    </aside>`}
    ${!mobile && selected && html`<aside class="detail glass"><div class="scroll" ref=${detail}>${details}</div></aside>`}

    <div class=${`zoom glass${selected ? ' shifted' : ''}`}>
      <button aria-label="Zoom in" onClick=${() => globe.current.zoomBy(1.6)}><${Icon} name="plus" /></button>
      <button aria-label="Zoom out" onClick=${() => globe.current.zoomBy(1 / 1.6)}><${Icon} name="minus" /></button>
      <button aria-label="Reset view" onClick=${() => globe.current.reset()}><${Icon} name="target" /></button>
    </div>

    <div class=${`bottom${selected ? ' shifted' : ''}`}>
      ${mobile && !sheet && (items.length > 0 || special) && html`<div class="mini glass">${items.length > 0 && html`<${Legend} items=${items} />`}
        ${special && html`<button class="textbtn" onClick=${() => setSpecial(null)}>Hide ${special}</button>`}</div>`}
      ${showMonth && html`<${MonthBar} view=${view} setView=${setView} />`}
      ${!mobile && html`<${Summary} stats=${stats} theme=${theme} onPick=${pickSummary} />`}
    </div>

    ${mobile && html`
      ${sheet && html`<section class="sheet glass" key="sheet"><button class="grip" aria-label="Close" onClick=${close}></button>
        <div class="scroll" ref=${selected ? detail : side}>${details || panel}</div></section>`}
      <nav class="tabs glass"><${TabButtons} tabs=${TABS} tab=${tab} onPick=${goTab} size=${20} /></nav>`}
    ${!mobile && html`<${Tooltip} hover=${hover} data=${core} warnings=${warnings} view=${view} hit=${finding && result.items.find((x) => x.id === hover?.id)} note=${flights.note(hover?.id)} />`}
    <div class="toast-area" role="status">${toast && html`<div class="toast">${toast}</div>`}</div>`;
}

const root = document.getElementById('app');
try {
  const core = await loadCore();
  root.textContent = '';
  let storage;
  try { storage = window.localStorage; } catch { storage = { getItem: () => null, setItem() { throw new Error('gesperrt'); } }; }
  render(html`<${App} store=${new Store(storage)} core=${core} />`, root);
} catch (err) {
  console.error(err);
  root.innerHTML = '<p class="boot">The map could not be loaded. Please reload the page.</p>';
}
