import { CARS, modelName, rating, tuned } from '../../config/cars';
import type { CarId, Tune } from '../../config/cars';
import type { TimeOfDay } from '../../config/graphics';
import { SCORING } from '../../config/scoring';
import { ROUTES } from '../../config/routes';
import type { Setup, Store } from '../../settings';
import { clock, el, km, points } from '../dom';

export const modeOf = (s: Setup): { name: string; text: string } => ROUTES[s.route].modes.find((m) => m.id === s.mode)!;
/** The best result of one exact setup. */
export function bestLine(store: Store, s: Setup): string {
  const b = store.best(s);
  if (s.mode === 'sprint') return b.time === undefined ? `${km(SCORING.sprint)}. No time set yet` : `Best ${clock(b.time)}`;
  return b.score ? `Best ${points(b.score)}, ${b.chain ?? 0} in a row` : 'No score yet';
}
export const TRAFFIC = [['none', 'None', 'An empty road. With nobody to pass, the score stays at zero.'], ['light', 'Light', '20 other cars around you, with wide gaps.'], ['normal', 'Normal', '34 other cars around you. There is always someone to pass.'], ['dense', 'Dense', '50 other cars around you. Gaps are short, lanes fill up and combos grow fast.']] as const;
export const ASSIST = [['standard', 'Standard', 'Anti-lock brakes, traction control and a little help in a slide. On a keyboard, the car straightens up when you let go.'], ['raw', 'Raw', 'No anti-lock, no traction control, no help. Wheels spin and lock when you ask too much.']] as const;
export const HOURS: readonly (readonly [TimeOfDay, string, string])[] = [['sunset', 'Sunset', 'Low sun ahead on the first long straight, lamps just on.'], ['night', 'Night', 'Street lamps, lit towers and the glow of the cars ahead.'], ['day', 'Day', 'Clear sky and long sight lines. The easiest to read.']];
export const TUNES = [['stock', 'Stock', 'The car as it was built.'], ['street', 'Street', 'About a third more power, sticky tyres, firmer springs and downforce. Made for cutting through traffic.']] as const;

/** One number for the whole car, worked out from the figures the physics uses. */
export function badge(id: CarId, tune: Tune): HTMLElement { return el('span', { class: 'badge' }, 'Rating ', el('b', {}, String(rating(tuned(id, tune), tune).index))); }
/** The name of the game, leaning forward. */
export const wordmark = (): HTMLElement => el('p', { class: 'wordmark', 'aria-hidden': 'true' }, 'Rev', el('b', {}, 'Sector'));
/** Five measured ratings as bars. */
export function bars(id: CarId, tune: Tune): HTMLElement {
  const r = rating(tuned(id, tune), tune), base = rating(CARS[id], 'stock'), row = (name: string, k: 'speed' | 'launch' | 'grip' | 'braking' | 'agility'): HTMLElement => el('div', {}, el('dt', {}, name), el('dd', {}, el('i', { style: `--v:${(r[k] * 10).toFixed(0)}%;--b:${(base[k] * 10).toFixed(0)}%` }), r[k].toFixed(1)));
  return el('dl', { class: 'bars' }, row('Speed', 'speed'), row('Launch', 'launch'), row('Handling', 'grip'), row('Braking', 'braking'), row('Agility', 'agility'));
}
/** The car in use, as shown at the top of every menu. */
export function carPlate(store: Store, id: CarId, tune: Tune): HTMLElement { const c = CARS[id]; return el('div', { class: 'plate-car' }, el('img', { src: store.picture(id), alt: '' }), el('div', {}, badge(id, tune), el('span', { class: 'maker' }, c.maker), el('strong', {}, modelName(c)))); }
