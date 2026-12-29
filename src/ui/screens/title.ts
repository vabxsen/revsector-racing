import { GAME } from '../../config/game';
import { el } from '../dom';
import type { Screens } from './index';
import type { Page } from './types';

/** First picture of the game: the car on the road and one button. */
export function titleScreen(ui: Screens): Page {
  void ui.host.stage({ car: ui.host.store.settings.car, shot: 'hero' });
  return { node: el('main', { class: 'page title' }, el('h1', { 'aria-label': GAME.name }, ...['Rev', 'Sector'].map((w, k) => el('span', {}, ...[...w].map((c, i) => el('i', { style: `--n:${i + k * 3}` }, c))))), el('button', { class: 'press', type: 'button', 'data-first': true, 'data-id': 'Start', click: () => ui.show('menu') }, el('span', { class: 'k' }, 'Press Enter to start'), el('span', { class: 'p' }, 'Press A to start'), el('span', { class: 'm' }, 'Click to start'))) };
}
