import type { Action, Controls } from '../input/controls';
import { handheld } from '../settings';
import { el } from './dom';
import { icon } from './icons';

/**
 * Driving with thumbs. The left side of the screen steers: put a thumb down anywhere and slide.
 * The right side has the pedals. It shows itself on the first touch and goes away as soon as a key is pressed.
 */
export function touchPads(controls: Controls, act: (a: Action) => void): HTMLElement {
  const html = document.documentElement, t = controls.touch, REACH = 74;
  const knob = el('i'), track = el('div', { class: 't-track' }, knob), steer = el('div', { class: 't-steer' }, track, el('span', {}, 'Slide to steer'));
  let id = -1, from = 0;
  const turn = (x: number): void => { t.steer = Math.max(-1, Math.min(1, x / REACH)); knob.style.transform = `translateX(${(t.steer * REACH).toFixed(1)}px)`; };
  steer.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; from = e.clientX; steer.setPointerCapture(id); steer.classList.add('held'); track.style.left = `${Math.max(REACH + 30, e.clientX)}px`; turn(0); });
  steer.addEventListener('pointermove', (e) => { if (e.pointerId === id) turn(e.clientX - from); });
  const drop = (e: PointerEvent): void => { if (e.pointerId !== id) return; id = -1; steer.classList.remove('held'); turn(0); };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) steer.addEventListener(n, drop);
  const pedal = (name: string, key: 'throttle' | 'brake'): HTMLElement => {
    const b = el('div', { class: `t-pedal t-${key}`, role: 'button', 'aria-label': name }, el('span', {}, name)), set = (on: boolean): void => { t[key] = on ? 1 : 0; b.classList.toggle('held', on); };
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, () => set(false)); return b;
  };
  const small = (name: string, a: Action, mark: Node | string): HTMLElement => el('button', { type: 'button', class: 't-small', 'aria-label': name, tabindex: '-1', click: () => act(a) }, mark);
  t.on = handheld(); html.classList.toggle('touch', t.on);
  addEventListener('pointerdown', (e) => { const on = e.pointerType === 'touch'; html.classList.toggle('touch', on); t.on = on; }, true);
  addEventListener('keydown', () => { html.classList.remove('touch'); t.on = false; }, true);
  const root = el('div', { class: 'touch-pads' }, steer, pedal('Brake', 'brake'), pedal('Go', 'throttle'), el('div', { class: 't-top' }, small('Change the camera', 'camera', icon('camera') as unknown as Node), small('Pause', 'pause', el('i', { class: 't-pause' }))));
  root.addEventListener('contextmenu', (e) => e.preventDefault()); return root;
}
