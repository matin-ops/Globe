// Bausteine des Länderprofils: aktuelle Lage, Angebote, Geld, Feiertage, Praktisches
import { html, useEffect, useState } from '../../vendor/preact.js';
import { INTERESTS } from '../finder.js';
import { formatDate } from '../data.js';
import { loadHolidays, loadRate, loadWeather, localTime, plugAdvice, weatherText } from '../live.js';
import { Icon } from './bits.js';
import { Stay, regionNames } from './finder.js';

// state: load, ok oder error
function useLive(load, key) {
  const [live, setLive] = useState({ state: 'load' });
  useEffect(() => {
    let on = true;
    if (key) load().then((value) => on && setLive({ state: 'ok', value }), () => on && setLive({ state: 'error' }));
    return () => { on = false; };
  }, [key]);
  return live;
}

const weekday = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(iso));

export function Now({ profile }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(timer); }, []);
  const { state, value } = useLive(() => loadWeather(profile.at), profile.at.join());
  const time = localTime(profile.tz, now), w = value?.data, look = w && weatherText(w.code, w.night);
  return html`<section class="block"><h2>Right now in ${profile.city}</h2>
    <div class="now-cards">
      <div class="card">
        ${w ? html`<span class="big"><${Icon} name=${look.icon} size=${22} />${w.temp}°C</span><span>${look.label}</span>
          <ul class="days">${w.days.slice(1).map((d) => html`<li key=${d.date}><span>${weekday(d.date)}</span><${Icon} name=${weatherText(d.code).icon} size=${15} /><b>${d.max}°</b><small>${d.min}°</small></li>`)}</ul>`
        : html`<span class="big"><${Icon} name="cloud" size=${22} />–</span><span>${state === 'load' ? 'Loading the weather…' : 'Weather not available right now'}</span>`}
      </div>
      <div class="card"><span class="big"><${Icon} name="clock" size=${22} />${time.clock}</span><span>${time.day}</span><small>${time.text}</small>${profile.zones && html`<small>Several time zones in the country</small>`}</div>
    </div>
    ${w && html`<p class="fine">Weather: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>${value.stale ? ', older data' : ''}</p>`}
  </section>`;
}

export const Offers = ({ profile, title = 'What does it offer?' }) => html`<section class="block"><h2>${title}</h2>
  <p>${profile.top}</p>
  <ul class="offers">${Object.keys(INTERESTS).filter((i) => profile.has[i]).sort((a, b) => profile.has[b] - profile.has[a])
    .map((i) => html`<li key=${i} class=${profile.has[i] === 2 ? 'strong' : ''}><${Icon} name=${i} size=${15} />${INTERESTS[i]}${profile.has[i] === 2 && html`<span class="sr">, especially good</span>`}</li>`)}</ul>
  <p class="fine">Strong colour: especially good. Our own view, as a rough guide.</p>
</section>`;

const names = (() => { try { return new Intl.DisplayNames(['en-GB'], { type: 'currency' }); } catch { return null; } })();
// Liest „1,234.56“ und auch „12,5“. Ein einzelnes Komma trennt nur dann Tausender, wenn genau drei Ziffern folgen.
export function parseAmount(text) {
  let s = text.replace(/\s/g, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  const decimal = comma > dot && s.indexOf(',') === comma && (dot >= 0 || !/^[1-9]\d{0,2},\d{3}$/.test(s));
  s = decimal ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const amount = (n) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: n < 1 ? 4 : n < 1000 ? 2 : 0 }).format(n);

export function Money({ currency }) {
  const euro = currency === 'EUR';
  const { state, value } = useLive(() => loadRate(currency), !euro && currency);
  const [input, setInput] = useState({ side: 'eur', text: '100' });
  const name = names?.of(currency) ?? currency, rate = value?.data.rate;
  if (euro) return html`<div class="fold flat"><${Icon} name="coins" /><span>Currency</span><em>Euro</em></div>`;
  const n = parseAmount(input.text);
  const show = (side) => (input.side === side ? input.text : n == null ? '' : amount(side === 'eur' ? n / rate : n * rate));
  const field = (side, label) => html`<label><span>${label}</span><input inputmode="decimal" autocomplete="off" value=${show(side)} onFocus=${(e) => e.target.select()} onInput=${(e) => setInput({ side, text: e.target.value })} /></label>`;
  return html`<details class="fold">
    <summary><${Icon} name="coins" /><span>Convert money</span><em>${rate ? `€1 = ${amount(rate)} ${currency}` : currency}</em></summary>
    ${rate ? html`<div class="convert">${field('eur', 'Euro')}<b aria-hidden="true">=</b>${field('local', name)}</div>
      <p class="fine">Mid-market rate from ${formatDate(value.data.date)}, <a href="https://frankfurter.dev/" target="_blank" rel="noopener">Frankfurter</a>${value.stale ? ' (older rate)' : ''}. You usually get a little less when you exchange or withdraw cash.</p>`
    : html`<p class="fine">Local currency: ${name}. ${state === 'load' ? 'Loading the rate…' : 'The rate is not available right now.'}</p>`}
  </details>`;
}

const longDate = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
const shortDate = (iso) => formatDate(iso).slice(0, -5);

export function Holidays({ a2 }) {
  const { state, value } = useLive(() => loadHolidays(a2), a2);
  const next = value?.find((h) => !h.regional) ?? value?.[0];
  return html`<details class="fold">
    <summary><${Icon} name="calendar" /><span>Public holidays</span><em>${next ? `${shortDate(next.date)} ${next.name}` : state === 'load' ? 'Loading…' : 'No data'}</em></summary>
    ${value?.length ? html`<ul class="holidays">${value.map((h) => html`<li key=${h.date + h.name}><span>${longDate(h.date)}</span><b>${h.name}${h.regional && html`<small>only in some regions</small>`}</b></li>`)}</ul>
      <p class="fine">Source: <a href="https://date.nager.at/" target="_blank" rel="noopener">Nager.Date</a></p>`
    : html`<p class="fine">${state === 'load' ? 'Loading the public holidays…' : state === 'error' ? 'The public holidays are not available right now.' : 'The source has no public holidays for this country. Please look them up before you travel.'}</p>`}
  </details>`;
}

const SOS = ['Police', 'Ambulance', 'Fire'];
export const Practical = ({ profile, link }) => html`<details class="fold">
  <summary><${Icon} name="plug" /><span>Power and emergency</span><em>Type ${profile.plug.join(', ')}${profile.sos ? ` · ${profile.sos[0]}` : ''}</em></summary>
  <dl class="facts">
    <div><dt>Socket</dt><dd>Type ${profile.plug.join(', ')}. ${plugAdvice(profile.plug)}</dd></div>
    <div><dt>Emergency</dt><dd class="sos">${!profile.sos ? 'No reliable data' : profile.sos.length === 1 ? html`<a href=${`tel:${profile.sos[0]}`}>${profile.sos[0]}</a>`
      : profile.sos.map((n, i) => n && html`<span key=${i}>${SOS[i]} <a href=${`tel:${n}`}>${n}</a></span>`)}</dd></div>
  </dl>
  <p class="fine">Rough guide, maintained by hand. Please check the emergency numbers with the ${link ? html`<a href=${link} target="_blank" rel="noopener">German Foreign Office</a>` : 'German Foreign Office'} before you travel.</p>
</details>`;

// Einordnung für den Zeitraum aus dem Zielfinder
export function Fit({ id, period, result }) {
  const item = result.items.find((x) => x.id === id);
  if (!item) return null;
  const region = regionNames(item);
  return html`<section class="fit"><h2>${period.label}<strong>Rank ${item.place} · Score ${item.score}</strong></h2>
    ${region && html`<p>Best region: <b>${region}</b></p>`}
    <ul>${item.parts.map((p) => html`<li key=${p.id} class=${p.weight ? '' : 'off'}><span>${p.label}</span><i class="meter"><i style=${{ width: `${p.value * 100}%` }}></i></i><em>${p.weight ? p.short : 'Not counted'}</em></li>`)}</ul>
    <${Stay} stay=${item.stay} />
  </section>`;
}
