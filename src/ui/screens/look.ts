import { CARS } from '../../config/cars';
import { button, hints } from '../controls';
import { el } from '../dom';
import type { Screens } from './index';
import { badge } from './shared';
import type { Page } from './types';

/** Invisible layer that turns the car while it is dragged. */
export function walkPad(ui: Screens): HTMLElement {
  let drag: { x: number; y: number } | null = null;
  const pad = el('div', { class: 'grab', 'aria-hidden': 'true', pointerdown: (e) => { const p = e as PointerEvent; drag = { x: p.clientX, y: p.clientY }; pad.setPointerCapture(p.pointerId); }, pointermove: (e) => { const p = e as PointerEvent; if (!drag) return; ui.turn(-(p.clientX - drag.x) * 0.006, (p.clientY - drag.y) * 0.0022); drag = { x: p.clientX, y: p.clientY }; }, pointerup: () => { drag = null; }, pointercancel: () => { drag = null; } }); return pad;
}
/** Walk around the real 3D car. */
export function lookScreen(ui: Screens): Page {
  const { host } = ui, s = host.store.settings, reset = (): void => { host.turn.yaw = host.turn.pitch = 0; }; reset(); void host.stage({ car: s.car, shot: 'inspect' });
  return { back: () => ui.show('menu', undefined, true), turns: true, leave: reset, node: el('main', { class: 'page look' }, walkPad(ui), el('div', { class: 'name-plate' }, badge(s.car, s.tune), el('h1', {}, CARS[s.car].name)), el('footer', {}, button('Back', () => ui.show('menu', undefined, true), { icon: 'back', first: true }), button('Reset view', reset), hints(['Q E', 'Right stick', 'Turn the car'], ['Esc', 'B', 'Back']))) };
}
