import { GAME } from '../../config/game';
import { GATE } from '../../config/routes';
import { handheld } from '../../settings';
import { el } from '../dom';
import type { Screens } from './index';
import type { Page } from './types';

/** First picture of the game: the car in the tunnel, lamps lit, the name on the road behind it and one way on. The whole screen is the button. */
export function titleScreen(ui: Screens): Page {
  void ui.host.stage({ car: ui.host.store.settings.car, s: GATE.s, d: GATE.d, shot: 'gate' });
  return { node: el('main', { class: 'page title', click: () => ui.show('menu') }, el('h1', { 'aria-label': GAME.name }, ...['Rev', 'Sector'].map((w, k) => el('span', {}, ...[...w].map((c, i) => el('i', { style: `--n:${i + k * 3}` }, c))))), el('button', { class: 'press', type: 'button', 'data-first': true, 'data-id': 'Start' }, el('span', { class: 'k' }, 'Press ', el('b', {}, 'Enter'), ' to start'), el('span', { class: 'p' }, 'Press ', el('b', {}, 'A'), ' to start'), el('span', { class: 'm' }, handheld() ? 'Tap to start' : 'Click to start'), el('i'))) };
}
