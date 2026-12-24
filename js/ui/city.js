// Stadtprofil und Städtelisten
import { html } from '../../vendor/preact.js';
import { isoDay } from '../live.js';
import { MONTHS, MONTHS_SHORT, VISA, speedClass, visaText } from '../data.js';
import { SCENE, comfort, goodMonths } from '../city.js';
import { Dot, Flag, Icon } from './bits.js';
import { Airbnb, Costs } from './costs.js';
import { Nearby } from './nearby.js';
import { Alert, Marking, Note, adviceUrl } from './country.js';
import { Fit, Holidays, Money, Now, Offers, Practical } from './profile.js';

// Tageshöchstwert und Regenmenge je Monat, angenehme Monate gefüllt
const Climate = ({ city, months }) => html`<ol class="climate">
  ${MONTHS_SHORT.map((m, i) => { const c = comfort(city, i); return html`<li key=${m} class=${`${c >= 0.6 ? 'good' : c >= 0.4 ? 'fair' : ''} ${months.includes(i) ? 'now' : ''}`}
    title=${`${MONTHS[i]}: ${city.hi[i]} °C, ${city.rain[i]} mm rain`}><span>${m[0]}</span><b>${city.hi[i]}°</b><small>${city.rain[i]}</small></li>`; })}
</ol>`;

// Aufeinanderfolgende Monate zusammenfassen, auch über den Jahreswechsel: „Nov–Mar, Jun“
export function monthRanges(months) {
  if (months.length === 12) return 'All year';
  const starts = months.filter((m) => !months.includes((m + 11) % 12));
  return starts.map((from) => {
    let to = from;
    while (months.includes((to + 1) % 12)) to = (to + 1) % 12;
    return from === to ? MONTHS_SHORT[from] : `${MONTHS_SHORT[from]}–${MONTHS_SHORT[to]}`;
  }).join(', ');
}

export function City({ id, data, entry, warning, month, finding, store, onCountry, onBase, onTrip, onCompare, onClose }) {
  const city = data.cities[id], c = data.countries[city.c], profile = data.profiles[city.c];
  const months = finding ? finding.period.months : [month], good = goodMonths(city), speed = speedClass(city.fixed);
  return html`
    <header class="country-head">
      <${Flag} country=${c} size=${44} />
      <div><h1>${city.name}</h1><button class="crumb" onClick=${() => onCountry(city.c)}>${c.name}</button></div>
      <button class="round" aria-label="Close" onClick=${onClose}><${Icon} name="close" /></button>
    </header>
    <${Marking} entry=${entry} onChange=${(patch) => store.update(id, patch, city.c)} />
    <button class="wide" onClick=${() => onTrip(id)}><${Icon} name="route" size=${17} />Add to trip</button>
    <${Alert} warning=${warning} />
    ${finding && html`<${Fit} id=${id} ...${finding} />`}

    <dl class="facts">
      <div><dt>Internet</dt><dd><${Dot} color=${speed.color} />${city.fixed} Mbps · ${speed.word}</dd></div>
      <div><dt>Mobile</dt><dd>${city.mobile} Mbps</dd></div>
      <div><dt>Nomads</dt><dd>${SCENE[city.scene]} scene</dd></div>
      <div><dt>Areas</dt><dd>${city.areas}</dd></div>
      <div><dt>Visa</dt><dd>${c.visa && html`<${Dot} color=${VISA[c.visa[0]].color} />`}${visaText(c)}</dd></div>
    </dl>

    <${Costs} city=${city} own=${entry.costs} onSave=${(costs) => store.update(id, { costs })} onCompare=${() => onCompare(id)} />
    <${Airbnb} city=${city} country=${c.name} meta=${data.costMeta} planned=${store.trip.stops.find((s) => s.place === id && s.from >= isoDay(new Date()))} start=${finding && `${finding.period.year}-${String(finding.period.from + 1).padStart(2, '0')}-01`} />

    <section class="block"><h2>Weather through the year</h2>
      <${Climate} city=${city} months=${months} />
      <p class="fine">Best: <b>${good.length ? monthRanges(good) : 'no month stands out'}</b>. Daytime high in °C${city.est ? ' (estimated)' : ''}, rain in mm.</p>
      ${city.hazards?.map((h) => html`<p class="fine" key=${h.l}>${h.l}: ${monthRanges(h.m)}</p>`)}
    </section>

    <${Now} profile=${{ ...profile, city: city.name, at: city.ll, tz: city.tz, zones: false }} />
    <${Offers} title="What is it like?" profile=${city} />
    <${Nearby} key=${id} id=${id} city=${city} />
    ${city.iata.length > 0 && html`<button class="wide" onClick=${() => onBase(city)}><${Icon} name="plane" size=${17} />See flights from here</button>`}

    <section class="block"><h2>Good to know</h2>
      <${Money} currency=${profile.cur} /><${Holidays} a2=${c.a2} /><${Practical} profile=${profile} link=${adviceUrl(warning)} />
    </section>
    <section class="block"><h2>Notes</h2><${Note} key=${id} value=${entry.note} onSave=${(note) => store.update(id, { note })} /></section>
    <p class="fine">Monthly budget, nomad scene and areas are a rough guide for one person with their own flat. Rent and transport: Nostos with WhereToEmigrate, Mundevo. Groceries: Mundevo, WhereNext. Airbnb: Inside Airbnb. All CC BY 4.0. Internet: average of Speedtest® by Ookla® open data, ${data.cityMeta.speed}. Climate: NOAA weather stations, rain from NASA POWER.</p>`;
}
