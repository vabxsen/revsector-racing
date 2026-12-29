import { CARS } from '../../config/cars';
import { ROUTES } from '../../config/routes';
import type { TimeOfDay } from '../../config/graphics';
import type { Setup } from '../../settings';
import { button, choice, hints } from '../controls';
import { el } from '../dom';
import type { Screens } from './index';
import { ASSIST, HOURS, TRAFFIC, TUNES, badge, bestLine, modeOf } from './shared';
import type { Page } from './types';

/** Rows of choices, as in the settings. Nothing is kept until Drive or Save. */
export function setupScreen(ui: Screens): Page {
  const { host } = ui, d = ui.draft!, r = ROUTES[d.route], title = el('h2', {}), text = el('p', {}), rows = el('div', { class: 'rows' }), rules = el('p', {}), best = el('p', { class: 'strong' });
  const sum = (): void => { const t = TRAFFIC.find(([k]) => k === d.density)![1].toLowerCase(); rules.textContent = `${modeOf(d).name}, ${t === 'none' ? 'no' : t} traffic, ${HOURS.find(([k]) => k === d.time)![1].toLowerCase()}, ${ASSIST.find(([k]) => k === d.assist)![1]} assist`; best.textContent = bestLine(host.store, d); };
  const row = <K extends 'mode' | 'density' | 'time' | 'assist' | 'tune'>(key: K, name: string, list: readonly (readonly [Setup[K] & string, string, string])[]): void => {
    const say = (v: string): void => { title.textContent = `${name}: ${list.find(([k]) => k === v)![1]}`; text.textContent = list.find(([k]) => k === v)![2]; };
    const c = choice(name, list.map(([v, t]) => [v, t] as const), () => d[key] as Setup[K] & string, (v) => { d[key] = v; say(v); sum(); if (key === 'time') host.relight(v as TimeOfDay); }), node = el('div', { class: 'opt' }, el('span', { class: 'name' }, name), c.node);
    const over = (e: Event): void => say((e.target as HTMLElement).closest<HTMLElement>('[data-value]')?.dataset.value ?? d[key]); node.addEventListener('focusin', over); node.addEventListener('pointerover', over); rows.append(node); if (key === 'mode') say(d.mode);
  };
  row('mode', 'Mode', r.modes.map((m) => [m.id, m.name, m.text] as const)); row('density', 'Traffic', TRAFFIC); row('time', 'Time of day', HOURS); row('assist', 'Driving assist', ASSIST); row('tune', 'Car tune', TUNES); rows.querySelector('[aria-checked=true]')?.setAttribute('data-first', ''); sum();
  const keep = (): void => { Object.assign(host.store.settings, d); host.changed(); }, out = (): void => { host.relight(host.store.settings.time); ui.show('menu', undefined, true); };
  return { back: out, node: el('main', { class: 'page sheet-page setup veil' }, el('header', { class: 'bar-head' }, el('h1', {}, 'Race Setup')), rows, el('aside', { class: 'spec' }, el('div', { class: 'head-plate' }, title), el('div', { class: 'spec-body', 'aria-live': 'polite' }, text, el('hr', {}), el('div', { class: 'run-car' }, el('img', { src: host.store.picture(d.car), alt: '' }), el('div', {}, badge(d.car, d.tune), el('strong', {}, CARS[d.car].name))), button('Change car', () => ui.show('car')), rules, best)),
    el('footer', {}, button('Drive', () => { keep(); host.start(); }, { kind: 'go', icon: 'drive' }), button('Save', () => { keep(); ui.show('menu'); }), button('Back', out), hints(['Esc', 'B', 'Back without saving']))) };
}
