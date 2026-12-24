// „Trips nearby“ im Stadtprofil: Ausflüge ohne Flug
import { html, useEffect, useState } from '../../vendor/preact.js';
import { guideUrl, loadNearby, nearbyTrips, routeUrl } from '../nearby.js';
import { Icon } from './bits.js';

const FEW = 4;

function Group({ label, hint, places, from }) {
  const [all, setAll] = useState(false);
  if (!places.length) return null;
  return html`<h3 class="near-head">${label}<small>${hint}</small></h3>
    <ul class="near">${places.slice(0, all ? undefined : FEW).map((p) => html`<li key=${p.title}>
      <a class="near-name" href=${guideUrl(p.title)} target="_blank" rel="noopener"><b>${p.name}</b><em>${p.km} km</em></a>
      ${p.text && html`<p>${p.text}</p>`}
      <a class="stay-link" href=${routeUrl(from, p.ll)} target="_blank" rel="noopener" aria-label=${`Route to ${p.name} in Google Maps`}>Bus, train or car<${Icon} name="link" size=${13} /></a>
    </li>`)}</ul>
    ${!all && places.length > FEW && html`<button class="textbtn" onClick=${() => setAll(true)}>Show all ${places.length}</button>`}`;
}

export function Nearby({ id, city }) {
  const [load, setLoad] = useState({ state: 'load' });
  useEffect(() => {
    let on = true;
    loadNearby().then((data) => on && setLoad({ state: 'ok', data }), () => on && setLoad({ state: 'error' }));
    return () => { on = false; };
  }, []);
  const { day, weekend } = nearbyTrips(load.data?.cities[id], city.ll);
  return html`<section class="block" id="nearby"><h2>Trips nearby without a flight</h2>
    ${load.state === 'load' && html`<p class="fine">Loading ideas…</p>`}
    ${load.state === 'error' && html`<p class="fine">The ideas are not available right now.</p>`}
    ${load.state === 'ok' && !day.length && !weekend.length && html`<p class="fine">No ideas for this city yet.</p>`}
    <${Group} key=${`${id}-day`} label="Day trip" hint="up to 70 km" places=${day} from=${city.ll} />
    <${Group} key=${`${id}-weekend`} label="Weekend" hint="70 to 250 km" places=${weekend} from=${city.ll} />
    ${day.length + weekend.length > 0 && html`<p class="fine">Distance in a straight line, the way there is longer. Google Maps does not know every local bus or ferry. Check travel advice and visa rules if you cross a border. Ideas and texts: <a href="https://en.wikivoyage.org/" target="_blank" rel="noopener">Wikivoyage</a>, shortened, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>`}
  </section>`;
}
