import { CARS, CAR_IDS } from '../../config/cars';
import { ROUTES, WHEEL_SPOT } from '../../config/routes';
import { SCORING } from '../../config/scoring';
import type { Mode } from '../../sim/game';
import { ArcMenu } from '../arc';
import { hints } from '../controls';
import { el, km, points, clock } from '../dom';
import { levelPlate } from './career';
import type { Screens } from './index';
import { ASSIST, HOURS, TRAFFIC, carPlate, wordmark } from './shared';
import type { Page } from './types';

/** The main menu: everything in one list. The top three start driving at once, with the car and the race setup shown on the left. */
export function menuScreen(ui: Screens): Page {
  const { host } = ui, { store } = host, s = store.settings, c = store.career, side = el('div', { class: 'hub-side' });
  const go = (mode: Mode) => (): void => { s.mode = mode; host.changed(); host.start(); }, best = (mode: Mode, none: string): string => { const b = store.best({ ...store.setup(), mode }); return mode === 'sprint' ? (b.time === undefined ? none : `Best ${clock(b.time)}`) : b.score ? `Best ${points(b.score)}` : none; };
  const car = (): void => ui.show('car'), setup = (): void => ui.openSetup();
  const list = new ArcMenu('Main menu', [
    { id: 'Cut Up', what: best('cutup', 'Weave. Stay fast. Touch nothing.'), big: true, open: go('cutup') },
    { id: 'Breakwater Sprint', text: 'Sprint', what: best('sprint', `${km(SCORING.sprint)} against the clock`), big: true, open: go('sprint') },
    { id: 'Cruise', what: best('free', 'Score points, nothing to lose'), big: true, open: go('free') },
    { id: 'Garage', what: `${CAR_IDS.length} cars, paint and wheels`, open: car },
    { id: 'Career', what: c.next ? `Next: ${c.next.name}` : 'Challenges and rewards', open: () => ui.show('career') },
    { id: 'Map', what: ROUTES[s.route].name, open: () => ui.show('map') },
    { id: 'Settings', what: 'Graphics, sound, controls', open: () => ui.openSettings() },
  ], ui.left, { calm: () => s.reducedMotion, tick: () => host.tick(), roll: (a) => host.roll(a), moved: (id) => { ui.left = id; } });
  const key = (k: string, p: string, name: string, act: () => void): HTMLElement => el('button', { class: 'short', type: 'button', 'data-id': name, 'aria-label': name, click: act }, el('kbd', { class: 'k' }, k), el('kbd', { class: 'p' }, p), name);
  const fact = (name: string, value: string): HTMLElement => el('div', {}, el('dt', {}, name), el('dd', {}, value)), of = (l: readonly (readonly [string, string, string])[], v: string): string => l.find(([k]) => k === v)![1];
  const fill = (): void => side.replaceChildren(carPlate(store, s.car, s.tune), key('C', 'Y', 'Change Car', car), ...(host.missing().includes(CARS[s.car].model) ? [el('p', { class: 'warnline', role: 'status' }, 'The model file for this car could not be loaded, so a stand-in is shown. It drives the same.')] : []));
  fill();
  const node = el('main', { class: 'page hub', wheel: (e) => list.scroll(e as WheelEvent) }, wordmark(), list.node, side,
    el('div', { class: 'hub-setup' }, el('dl', {}, fact('Traffic', of(TRAFFIC, s.density)), fact('Time', of(HOURS, s.time)), fact('Assist', of(ASSIST, s.assist))), key('R', 'X', 'Race Setup', setup)),
    el('div', { class: 'hub-top' }, levelPlate(store)), hints(['↑ ↓', '↑ ↓', 'Choose'], ['Enter', 'A', 'Open'], ['Esc', 'B', 'Back']));
  // A model that cannot be loaded is only known once it has been tried.
  return { ready: () => { list.stop(); void host.stage({ car: s.car, s: WHEEL_SPOT, shot: 'ring' }).then(() => { if (node.isConnected) fill(); }); }, back: () => ui.show('title'), keys: { KeyC: car, KeyR: setup }, leave: () => list.stop(), node };
}
