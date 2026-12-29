import { CARS, CAR_IDS, driveName, modelName, peakPower, tuned } from '../../config/cars';
import type { CarId, Tune } from '../../config/cars';
import { WHEEL_SPOT } from '../../config/routes';
import { button, choice, hints } from '../controls';
import { el, inUnits, unitName } from '../dom';
import type { Screens } from './index';
import { TUNES, badge, bars } from './shared';
import type { Page } from './types';

/** The garage: a wall of cards, with the figures of the one in focus beside them. The first press takes a car, and pressing it again goes back to the menu with it. */
export function carScreen(ui: Screens): Page {
  const { host } = ui, draft = ui.draft, setup = draft ?? host.store.settings, u = host.store.settings.units; let tune: Tune = setup.tune, at: CarId = setup.car;
  const side = el('aside', { class: 'spec' }), wall = el('div', { class: 'wall', role: 'group', 'aria-label': 'Cars' });
  const write = (id: CarId): void => {
    at = id; const c = CARS[id], t = tuned(id, tune), m = c.measured[tune], rows: [string, string][] = [['Engine', c.layout], ['Drive', driveName(c)], ['Power', `${(Math.round(peakPower(t) / 5) * 5).toLocaleString('en-GB')} hp`], ['Weight', `${c.physics.mass.toLocaleString('en-GB')} kg`], ['0 to 100 km/h', `${m.to100.toFixed(1)} s`], ['Top speed', `${inUnits(m.top, u)} ${unitName(u)}`]];
    side.replaceChildren(el('div', { class: 'head-plate' }, el('span', {}, c.maker), el('h2', {}, modelName(c))), el('div', { class: 'spec-body' }, bars(id, tune), el('dl', { class: 'facts' }, ...rows.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))), el('p', {}, c.blurb)));
  };
  const take = (id: CarId): void => { if (draft) { draft.car = id; draft.tune = tune; ui.openSetup(true); return; } if (id === setup.car) { out(); return; } setup.car = id; host.changed(); at = id; cards(); wall.querySelector<HTMLElement>('.mine')?.focus({ preventScroll: true }); void host.stage({ car: id, s: WHEEL_SPOT, shot: 'ring' }); };
  const out = (): void => (draft ? ui.leaveChild() : ui.show('menu', undefined, true));
  const cards = (): void => wall.replaceChildren(...CAR_IDS.map((id) => { const c = CARS[id], mine = id === setup.car, b = el('button', { class: `card${mine ? ' mine' : ''}`, type: 'button', 'data-id': c.short, 'aria-label': `${c.name}${mine ? ', your car' : ''}`, ...(id === at ? { 'data-first': true } : {}), click: () => take(id) }, el('span', { class: 'card-top' }, el('small', {}, c.maker), el('strong', {}, modelName(c))), el('img', { src: host.store.picture(id), alt: '', draggable: 'false' }), el('span', { class: 'card-foot' }, badge(id, tune), mine ? el('em', {}, 'Your car') : '')); b.addEventListener('focus', () => write(id)); b.addEventListener('pointermove', () => { if (id !== at) write(id); }); return b; }));
  cards(); write(at);
  const tunes = choice('Tune', TUNES.map(([t, n]) => [t, n] as const), () => tune, (t) => { tune = t; if (!draft) { setup.tune = t; host.changed(); } const on = wall.contains(document.activeElement); cards(); write(at); if (on) wall.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }); }, { class: 'pills' });
  return { back: out, step: (by) => tunes.step(by), node: el('main', { class: 'page garage veil' }, el('header', { class: 'bar-head' }, el('h1', {}, draft ? 'Change Car' : 'Garage'), el('div', { class: 'tune' }, el('span', {}, 'Tune'), tunes.node)), wall, side, el('footer', {}, button('Back', out, { icon: 'back' }), ...(draft ? [] : [button('Customise', () => ui.show('custom'), { icon: 'brush' }), button('Look Around', () => ui.show('look'), { icon: 'eye' })]), hints(['Enter', 'A', 'Take this car'], ['Esc', 'B', 'Back'], ['', 'LB RB', 'Change tune']))) };
}
