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

const weekday = (iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' }).format(new Date(iso));

export function Now({ profile }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(timer); }, []);
  const { state, value } = useLive(() => loadWeather(profile.at), profile.at.join());
  const time = localTime(profile.tz, now), w = value?.data, look = w && weatherText(w.code, w.night);
  return html`<section class="block"><h2>Gerade in ${profile.city}</h2>
    <div class="now-cards">
      <div class="card">
        ${w ? html`<span class="big"><${Icon} name=${look.icon} size=${22} />${w.temp} °C</span><span>${look.label}</span>
          <ul class="days">${w.days.slice(1).map((d) => html`<li key=${d.date}><span>${weekday(d.date)}</span><${Icon} name=${weatherText(d.code).icon} size=${15} /><b>${d.max}°</b><small>${d.min}°</small></li>`)}</ul>`
        : html`<span class="big"><${Icon} name="cloud" size=${22} />–</span><span>${state === 'load' ? 'Wetter wird geladen …' : 'Wetter gerade nicht abrufbar'}</span>`}
      </div>
      <div class="card"><span class="big"><${Icon} name="clock" size=${22} />${time.clock}</span><span>${time.day}</span><small>${time.text}</small>${profile.zones && html`<small>Mehrere Zeitzonen im Land</small>`}</div>
    </div>
    ${w && html`<p class="fine">Wetter: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>${value.stale ? ', älterer Stand' : ''}</p>`}
  </section>`;
}

export const Offers = ({ profile }) => html`<section class="block"><h2>Was bietet das Land?</h2>
  <p>${profile.top}</p>
  <ul class="offers">${Object.keys(INTERESTS).filter((i) => profile.has[i]).sort((a, b) => profile.has[b] - profile.has[a])
    .map((i) => html`<li key=${i} class=${profile.has[i] === 2 ? 'strong' : ''}><${Icon} name=${i} size=${15} />${INTERESTS[i]}${profile.has[i] === 2 && html`<span class="sr">, besonders stark</span>`}</li>`)}</ul>
  <p class="fine">Kräftig gefärbt: besonders stark. Eigene Einschätzung als Richtwert.</p>
</section>`;

const names = (() => { try { return new Intl.DisplayNames(['de'], { type: 'currency' }); } catch { return null; } })();
const parse = (text) => { const n = parseFloat(text.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
const amount = (n) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: n < 1 ? 4 : n < 1000 ? 2 : 0 }).format(n);

export function Money({ currency }) {
  const euro = currency === 'EUR';
  const { state, value } = useLive(() => loadRate(currency), !euro && currency);
  const [input, setInput] = useState({ side: 'eur', text: '100' });
  const name = names?.of(currency) ?? currency, rate = value?.data.rate;
  if (euro) return html`<div class="fold flat"><${Icon} name="coins" /><span>Währung</span><em>Euro</em></div>`;
  const n = parse(input.text);
  const show = (side) => (input.side === side ? input.text : n == null ? '' : amount(side === 'eur' ? n / rate : n * rate));
  const field = (side, label) => html`<label><span>${label}</span><input inputmode="decimal" autocomplete="off" value=${show(side)} onFocus=${(e) => e.target.select()} onInput=${(e) => setInput({ side, text: e.target.value })} /></label>`;
  return html`<details class="fold">
    <summary><${Icon} name="coins" /><span>Geld umrechnen</span><em>${rate ? `1 € = ${amount(rate)} ${currency}` : currency}</em></summary>
    ${rate ? html`<div class="convert">${field('eur', 'Euro')}<b aria-hidden="true">=</b>${field('local', name)}</div>
      <p class="fine">Mittelkurs vom ${formatDate(value.data.date)}, <a href="https://frankfurter.dev/" target="_blank" rel="noopener">Frankfurter</a>${value.stale ? ' (älterer Stand)' : ''}. Beim Wechseln und Abheben bekommst du meist etwas weniger.</p>`
    : html`<p class="fine">Landeswährung: ${name}. ${state === 'load' ? 'Der Kurs wird geladen …' : 'Der Kurs ist gerade nicht abrufbar.'}</p>`}
  </details>`;
}

const longDate = (iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
const shortDate = (iso) => new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso));

export function Holidays({ a2 }) {
  const { state, value } = useLive(() => loadHolidays(a2), a2);
  const next = value?.find((h) => !h.regional) ?? value?.[0];
  return html`<details class="fold">
    <summary><${Icon} name="calendar" /><span>Feiertage</span><em>${next ? `${shortDate(next.date)} ${next.name}` : state === 'load' ? 'Lädt …' : 'Keine Daten'}</em></summary>
    ${value?.length ? html`<ul class="holidays">${value.map((h) => html`<li key=${h.date + h.name}><span>${longDate(h.date)}</span><b>${h.name}${h.regional && html`<small>nur in einigen Regionen</small>`}</b></li>`)}</ul>
      <p class="fine">Quelle: <a href="https://date.nager.at/" target="_blank" rel="noopener">Nager.Date</a></p>`
    : html`<p class="fine">${state === 'load' ? 'Die Feiertage werden geladen …' : state === 'error' ? 'Die Feiertage sind gerade nicht abrufbar.' : 'Die Quelle hat für dieses Land keine Feiertage. Schau bitte vor der Reise selbst nach.'}</p>`}
  </details>`;
}

const SOS = ['Polizei', 'Rettung', 'Feuerwehr'];
export const Practical = ({ profile, link }) => html`<details class="fold">
  <summary><${Icon} name="plug" /><span>Strom und Notruf</span><em>Typ ${profile.plug.join(', ')}${profile.sos ? ` · ${profile.sos[0]}` : ''}</em></summary>
  <dl class="facts">
    <div><dt>Steckdose</dt><dd>Typ ${profile.plug.join(', ')}. ${plugAdvice(profile.plug)}</dd></div>
    <div><dt>Notruf</dt><dd class="sos">${!profile.sos ? 'Keine gesicherte Angabe' : profile.sos.length === 1 ? html`<a href=${`tel:${profile.sos[0]}`}>${profile.sos[0]}</a>`
      : profile.sos.map((n, i) => n && html`<span key=${i}>${SOS[i]} <a href=${`tel:${n}`}>${n}</a></span>`)}</dd></div>
  </dl>
  <p class="fine">Richtwerte, von Hand gepflegt. Notrufnummern bitte vor der Reise ${link ? html`<a href=${link} target="_blank" rel="noopener">beim Auswärtigen Amt</a>` : 'beim Auswärtigen Amt'} prüfen.</p>
</details>`;

// Einordnung für den Zeitraum aus dem Zielfinder
export function Fit({ id, period, result }) {
  const item = result.items.find((x) => x.id === id);
  if (!item) return null;
  const region = regionNames(item);
  return html`<section class="fit"><h2>${period.label}<strong>Platz ${item.place} · ${item.score} Punkte</strong></h2>
    ${region && html`<p>Am besten: <b>${region}</b></p>`}
    <ul>${item.parts.map((p) => html`<li key=${p.id} class=${p.weight ? '' : 'off'}><span>${p.label}</span><i class="meter"><i style=${{ width: `${p.value * 100}%` }}></i></i><em>${p.weight ? p.short : 'Zählt nicht'}</em></li>`)}</ul>
    <${Stay} stay=${item.stay} />
  </section>`;
}
