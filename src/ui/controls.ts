import { el } from './dom';
import { icon } from './icons';
import type { IconName } from './icons';

export function button(text: string, click: () => void, o: { kind?: 'go' | 'act'; first?: boolean; icon?: IconName; label?: string; id?: string } = {}): HTMLButtonElement {
  return el('button', { class: o.kind ?? 'act', type: 'button', 'data-id': o.id ?? text, ...(o.first ? { 'data-first': true } : {}), ...(o.label ? { 'aria-label': o.label } : {}), click }, ...(o.icon ? [icon(o.icon), el('span', {}, text)] : [text]));
}
export interface Choice { node: HTMLElement; sync(): void; step(by: number): void; }
/** One choice out of a few, with arrow keys. Only the chosen one is a tab stop. */
export function choice<T extends string>(label: string, options: readonly (readonly [T, string, string?])[], get: () => T, set: (v: T) => void, o: { class?: string; vertical?: boolean; role?: 'radio' | 'tab' } = {}): Choice {
  const role = o.role ?? 'radio', state = role === 'tab' ? 'aria-selected' : 'aria-checked';
  const buttons = options.map(([v, text, more]) => el('button', { type: 'button', role, 'data-value': v, 'data-id': `${label} ${text}`, ...(more ? { 'aria-label': text } : {}), click: () => { set(v); sync(); } }, el('span', {}, text), more ? el('small', {}, more) : ''));
  const step = (by: number, focus = false): void => { const i = (options.findIndex(([v]) => v === get()) + by + options.length) % options.length; set(options[i]![0]); sync(); if (focus) buttons[i]!.focus(); };
  const node = el('div', { class: o.class ?? 'seg', role: role === 'tab' ? 'tablist' : 'radiogroup', 'aria-label': label, ...(o.vertical ? { 'aria-orientation': 'vertical' } : {}), keydown: (e) => {
    const k = (e as KeyboardEvent).code, by = o.vertical ? (k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0) : k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0; if (!by) return;
    const i = options.findIndex(([v]) => v === get()) + by; if (o.vertical && (i < 0 || i >= options.length)) return; // Leaves the group at either end.
    e.preventDefault(); step(by, true);
  } }, ...buttons);
  const sync = (): void => options.forEach(([v], i) => { const on = v === get(); buttons[i]!.setAttribute(state, String(on)); buttons[i]!.tabIndex = on ? 0 : -1; });
  sync(); return { node, sync, step };
}
export function slider(label: string, o: { min: number; max: number; step: number; show: (v: number) => string }, get: () => number, set: (v: number) => void): { node: HTMLElement; sync(): void } {
  const out = el('output', {}), i = el('input', { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step), 'aria-label': label, 'data-quiet': '1', input: () => { set(Number(i.value)); text(); } });
  const text = (): void => { const v = Number(i.value); out.textContent = o.show(v); i.style.setProperty('--at', `${((v - o.min) / (o.max - o.min)) * 100}%`); i.setAttribute('aria-valuetext', o.show(v)); };
  const sync = (): void => { i.value = String(get()); text(); }; sync(); return { node: el('div', { class: 'slide' }, i, out), sync };
}
export function toggle(label: string, get: () => boolean, set: (v: boolean) => void): { node: HTMLElement; sync(): void } {
  const word = el('span', { 'aria-hidden': 'true' }), i = el('input', { type: 'checkbox', 'aria-label': label, change: () => { set(i.checked); sync(); } });
  const sync = (): void => { i.checked = get(); word.textContent = i.checked ? 'On' : 'Off'; }; sync(); return { node: el('label', { class: 'switch' }, word, i, el('i', {})), sync };
}
/** What the buttons do, for the device used last. Hidden while the mouse is in use. */
export function hints(...list: (readonly [keys: string, pad: string, text: string])[]): HTMLElement {
  return el('p', { class: 'hints', 'aria-hidden': 'true' }, ...list.map(([k, p, t]) => el('span', { ...(k ? {} : { class: 'pad-only' }) }, el('kbd', { class: 'k' }, k), el('kbd', { class: 'p' }, p), t)));
}
