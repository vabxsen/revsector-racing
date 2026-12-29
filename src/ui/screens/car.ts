import { CARS, CAR_IDS, driveName, modelName, peakPower, tuned } from '../../config/cars';
import type { CarId, Tune } from '../../config/cars';
import { button, choice, hints } from '../controls';
import { el, inUnits, unitName } from '../dom';
import type { Screens } from './index';
import { TUNES, badge, bars } from './shared';
import type { Page } from './types';

/** The garage: a wall of cards, with the figures of the one in focus beside them. */
export function carScreen(ui: Screens): Page {
  const { host } = ui, setup = ui.draft ?? host.store.settings, u = host.store.settings.units; let tune: Tune = setup.tune, at: CarId = setup.car;
  const side = el('aside', { class: 'spec' }), wall = el('div', { class: 'wall', role: 'group', 'aria-label': 'Cars' });
  const write = (id: CarId): void => {
    at = id; const c = CARS[id], t = tuned(id, tune), m = c.measured[tune], rows: [string, string][] = [['Engine', c.layout], ['Drive', driveName(c)], ['Power', `${(Math.round(peakPower(t) / 5) * 5).toLocaleString('en-GB')} hp`], ['Weight', `${c.physics.mass.toLocaleString('en-GB')} kg`], ['0 to 100 km/h', `${m.to100.toFixed(1)} s`], ['Top speed', `${inUnits(m.top, u)} ${unitName(u)}`]];
    side.replaceChildren(el('div', { class: 'head-plate' }, el('span', {}, c.maker), el('h2', {}, modelName(c))), el('div', { class: 'spec-body' }, bars(id, tune), el('dl', { class: 'facts' }, ...rows.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))), el('p', {}, c.blurb)));
  };
  const take = (id: CarId): void => { if (ui.draft) { ui.draft.car = id; ui.draft.tune = tune; ui.openSetup(true); } else { host.store.settings.car = id; host.store.settings.tune = tune; host.changed(); ui.show('menu'); } };
  const cards = (): void => wall.replaceChildren(...CAR_IDS.map((id) => { const c = CARS[id], mine = id === setup.car, b = el('button', { class: `card${mine ? ' mine' : ''}`, type: 'button', 'data-id': c.short, 'aria-label': `${c.name}${mine ? ', your car' : ''}`, ...(id === at ? { 'data-first': true } : {}), click: () => take(id) }, el('span', { class: 'card-top' }, el('small', {}, c.maker), el('strong', {}, modelName(c))), el('img', { src: host.store.picture(id), alt: '', draggable: 'false' }), el('span', { class: 'card-foot' }, badge(id, tune), mine ? el('em', {}, 'Your car') : '')); b.addEventListener('focus', () => write(id)); b.addEventListener('pointerenter', () => write(id)); return b; }));
  cards(); write(at);
  const tunes = choice('Tune', TUNES.map(([t, n]) => [t, n] as const), () => tune, (t) => { tune = t; cards(); write(at); }, { class: 'pills' });
  return { back: () => ui.leaveChild(), step: (by) => tunes.step(by), node: el('main', { class: 'page garage veil' }, el('header', { class: 'bar-head' }, el('h1', {}, 'Change Car'), el('div', { class: 'tune' }, el('span', {}, 'Tune'), tunes.node)), wall, side, el('footer', {}, button('Back', () => ui.leaveChild(), { icon: 'back' }), hints(['Enter', 'A', 'Drive this car'], ['Esc', 'B', 'Back'], ['', 'LB RB', 'Change tune']))) };
}
