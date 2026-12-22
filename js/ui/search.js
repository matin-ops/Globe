import { html, useRef, useState } from '../../vendor/preact.js';
import { WISH, VISITED_COLOR, search } from '../data.js';
import { Dot, Flag, Icon } from './bits.js';

export function Search({ countries, cities, entries, onPick, theme }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef();
  const results = search(countries, query, { cities });
  const show = open && query.trim() !== '';
  const pick = (id) => { setQuery(''); setOpen(false); input.current.blur(); onPick(id); };
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); setQuery(''); input.current.blur(); }
    if (!results.length) return;
    if (e.key === 'Enter') pick(results[active].id);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); setActive((active + step + results.length) % results.length); }
  };
  return html`<div class="search" onFocusOut=${(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
    <label class="glass"><${Icon} name="search" size=${17} />
      <input ref=${input} type="search" placeholder="Search countries and cities" autocomplete="off" spellcheck="false" role="combobox" aria-expanded=${show ? 'true' : 'false'} aria-controls="results"
        aria-activedescendant=${show && results.length ? `r${results[active]?.id}` : null}
        value=${query} onFocus=${() => setOpen(true)} onKeyDown=${keys} onInput=${(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }} /></label>
    ${show && html`<ul id="results" class="glass" role="listbox">
      ${results.map(({ id, c }, i) => { const e = entries[id]; return html`<li key=${id} id=${`r${id}`} role="option" aria-selected=${i === active ? 'true' : 'false'}
        onPointerDown=${(ev) => ev.preventDefault()} onClick=${() => pick(id)}><${Flag} country=${c.country ?? c} /><span>${c.name}${c.country && html`<small>${c.country.name}</small>`}</span>
        ${e?.visited ? html`<${Dot} color=${VISITED_COLOR[theme]} />` : e?.wish && html`<${Dot} color=${WISH[e.wish].color} />`}</li>`; })}
      ${!results.length && html`<li class="none">Nothing found</li>`}
    </ul>`}
  </div>`;
}
