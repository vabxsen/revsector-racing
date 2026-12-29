import { ROUTES } from '../../config/routes';
import { SCORING } from '../../config/scoring';
import { button, choice, hints } from '../controls';
import { el, km } from '../dom';
import { atlas } from '../routeLine';
import type { Screens } from './index';
import { bestLine } from './shared';
import type { Page } from './types';

export function mapScreen(ui: Screens): Page {
  const { host } = ui, base = ui.draft ?? host.store.setup(), r = ROUTES[base.route]; let at = r.districts[0]!.id;
  const name = el('h2', {}), text = el('p', {}), map = atlas((id) => { go(id); pick.sync(); });
  function go(id: string): void { at = id; const d = r.districts.find((x) => x.id === id)!; name.textContent = d.name; text.textContent = `${d.text} ${km(d.from)} to ${km(d.to)}.`; map.show(d.from, d.to, d.view); for (const p of map.node.querySelectorAll('[data-pin]')) p.classList.toggle('on', p.getAttribute('data-pin') === id); }
  const pick = choice('District', r.districts.map((d) => [d.id, d.name] as const), () => at, go, { class: 'places', vertical: true }); go(at); pick.node.querySelector('[aria-checked=true]')?.setAttribute('data-first', '');
  return { back: () => ui.leaveChild(), step: (by) => pick.step(by), node: el('main', { class: 'page world' }, map.node as unknown as Node,
    el('section', { class: 'info' }, el('div', { class: 'head-plate' }, el('span', {}, km(r.length)), el('h1', {}, r.name)), el('div', { class: 'info-body' }, el('p', {}, r.blurb), pick.node, el('div', { class: 'place' }, name, text), el('dl', { class: 'facts' }, ...r.modes.map((m) => el('div', {}, el('dt', {}, `${m.name}${m.id === 'sprint' ? `, ${km(SCORING.sprint)}` : ''}`), el('dd', {}, bestLine(host.store, { ...base, mode: m.id }))))))),
    el('footer', {}, button('Back', () => ui.leaveChild(), { icon: 'back' }), hints(['↑ ↓', 'LB RB', 'Look around'], ['Esc', 'B', 'Back']))) };
}
