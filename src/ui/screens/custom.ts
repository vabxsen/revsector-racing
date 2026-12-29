import { CARS } from '../../config/cars';
import { CALIPERS, FINISHES, PAINTS, PLATE_MAX, PLATE_STYLES, RIMS, SHIFTS, STOCK, TINTS, WHEELS, cleanPlate, fromHsv, isStock, randomPlate, sameLook, toHsv } from '../../config/looks';
import type { Look } from '../../config/looks';
import type { Shot } from '../../render/camera';
import type { RewardKind } from '../../config/career';
import { button, choice, hints, slider } from '../controls';
import { easeIn, el } from '../dom';
import type { Screens } from './index';
import { walkPad } from './look';
import type { Page } from './types';

type Part = 'paint' | 'wheels' | 'glass' | 'plate';
const PARTS: readonly (readonly [Part, string])[] = [['paint', 'Paint'], ['wheels', 'Wheels'], ['glass', 'Glass'], ['plate', 'Plate']], SHOT: Record<Part, Shot> = { paint: 'paint', wheels: 'wheel', glass: 'glass', plate: 'plate' };

/** Changes how the car looks, live on the real car. Nothing is kept until Save. */
export function customScreen(ui: Screens): Page {
  const { host } = ui, { store } = host, id = store.settings.car, car = CARS[id], before = store.look(id), look: Look = { ...before }; let part: Part = 'paint', saved = false;
  /** A reward picked in the Career screen is put on straight away, locked or not. Only saving needs the level. */
  const trial = ui.tryOn; ui.tryOn = null; if (trial) { Object.assign(look, trial.kind === 'shift' ? { paint: 'stock', shift: trial.id } : { [trial.kind]: trial.id }); part = trial.kind === 'shift' || trial.kind === 'finish' ? 'paint' : trial.kind === 'plateStyle' ? 'plate' : 'wheels'; }
  const lock = (kind: RewardKind, v: string): string => { const n = store.career.locked(kind, v); return n ? `, level ${n}` : ''; };
  const panel = el('div', { class: 'parts', role: 'tabpanel' }), save = button('Save', () => { store.setLook(id, { ...look, plate: look.plate.trim() }); saved = true; host.photograph(); out(); }, { kind: 'go', icon: 'check' });
  const state = el('span', { role: 'status' });
  const home = (): void => { host.turn.yaw = host.turn.pitch = 0; }, aim = (): void => { home(); void host.stage({ car: id, shot: SHOT[part] }); };
  const show = (): void => { host.dress(id, { ...look }); const same = sameLook({ ...look, plate: look.plate.trim() }, before), wait = store.career.lockedLook(look); save.disabled = same || wait > 0; state.textContent = wait ? `Trying it on. Unlocks at level ${wait}` : same ? (isStock(before) ? 'Original look' : 'Your own look') : 'Not saved yet'; }, put = <K extends keyof Look>(k: K, v: Look[K]): void => { look[k] = v; if (k === 'paint') look.shift = 'none'; show(); };
  const row = (name: string, node: HTMLElement, note = ''): HTMLElement => el('div', { class: 'part' }, el('h3', {}, name), node, note ? el('p', { class: 'small' }, note) : '');
  /** A grid of colours. Walking over them shows the name; pressing one uses it. */
  const swatches = (label: string, key: 'paint' | 'shift' | 'rim' | 'caliper', list: readonly (readonly [string, string])[], stock: string): { node: HTMLElement; sync(): void } => {
    const name = el('output', {}), said = (): string => { const v = look[key]; if (key === 'paint' && look.shift !== 'none') return SHIFTS.find(([k]) => k === look.shift)![1]; return v === 'stock' || v === 'none' ? stock : list.find(([c]) => c === v)?.[1] ?? 'Your own colour'; };
    const all = ([...(key === 'shift' ? [] : [['stock', stock] as const]), ...list] as const).map(([c, n0]) => { const n = n0 + (key === 'paint' ? '' : lock(key, c)), s = key === 'shift' ? SHIFTS.find(([k]) => k === c) : null, b = el('button', { type: 'button', class: `swatch${c === 'stock' ? ' own' : s ? ' shifts' : ''}${n === n0 ? '' : ' locked'}`, 'data-id': `${label} ${n0}`, 'aria-label': `${label}: ${n}`, title: n, ...(c === 'stock' ? {} : { style: s ? `--c:${s[2]};--e:${s[3]}` : `--c:${c}` }), click: () => { if (key === 'shift') look.paint = 'stock'; put(key, c); for (const f of syncs) f(); } }); b.addEventListener('focus', () => { name.textContent = n; }); b.addEventListener('blur', () => { name.textContent = said(); }); b.addEventListener('pointerenter', () => { name.textContent = n; }); b.addEventListener('pointerleave', () => { name.textContent = said(); }); return [c, b] as const; });
    const sync = (): void => { for (const [c, b] of all) b.setAttribute('aria-pressed', String(look[key] === c && !(key === 'paint' && look.shift !== 'none'))); name.textContent = said(); }; sync(); syncs.push(sync); return { node: el('div', {}, el('div', { class: 'swatches', role: 'group', 'aria-label': label }, ...all.map(([, b]) => b)), name), sync };
  };
  let syncs: (() => void)[] = [];
  const pick = <K extends 'finish' | 'wheel' | 'tint' | 'plateStyle'>(k: K, label: string, list: readonly (readonly [Look[K], string])[]): HTMLElement => { const c = choice<Look[K] & string>(label, k === 'tint' ? list : list.map(([v, t]) => [v, t + lock(k as RewardKind, v)] as const), () => look[k], (v) => put(k, v), { class: 'pills' }); syncs.push(c.sync); return c.node; };
  const pages: Record<Part, () => HTMLElement[]> = {
    paint: () => {
      const hsv: [number, number, number] = look.paint === 'stock' ? [210, 80, 80] : toHsv(look.paint), mix = (i: 0 | 1 | 2, v: number): void => { hsv[i] = v; put('paint', fromHsv(...hsv)); for (const f of syncs) if (f !== tune) f(); };
      const bars = (['Hue', 'Strength', 'Brightness'] as const).map((n, i) => slider(n, { min: 0, max: i ? 100 : 355, step: i ? 2 : 5, show: (v) => (i ? `${v}%` : `${v}°`) }, () => hsv[i]!, (v) => mix(i as 0 | 1 | 2, v))), grid = swatches('Colour', 'paint', PAINTS, 'Original');
      const tune = (): void => { if (look.paint !== 'stock') hsv.splice(0, 3, ...toHsv(look.paint)); for (const b of bars) b.sync(); }; syncs.push(tune);
      return [row('Colour', grid.node), row('Colour shift', swatches('Colour shift', 'shift', SHIFTS.map(([k, n]) => [k, n] as const), 'Changes colour as you walk around the car').node), row('Mix your own', el('div', { class: 'mix' }, ...bars.flatMap((b, i) => [el('span', {}, ['Hue', 'Strength', 'Brightness'][i]!), b.node]))), row('Finish', pick('finish', 'Finish', FINISHES))];
    },
    wheels: () => { const has = host.partsOf(id); return [row('Design', pick('wheel', 'Design', WHEELS), 'Only the look changes. Size, weight and grip stay the same.'), row('Colour', swatches('Wheel colour', 'rim', RIMS, 'Original').node), has.caliper ? row('Brake calipers', swatches('Caliper colour', 'caliper', CALIPERS, 'Original').node) : row('Brake calipers', el('p', {}, 'This model has no visible calipers.'))]; },
    glass: () => { const has = host.partsOf(id); return [row('Window tint', pick('tint', 'Window tint', TINTS.filter(([t]) => has.clear || t !== 'clear')), has.clear ? 'Your view from the driver\'s seat never gets darker.' : 'This model has no interior, so its windows cannot be clear.')]; },
    plate: () => {
      const box = el('input', { type: 'text', class: 'number', maxlength: String(PLATE_MAX), 'aria-label': 'Plate text', 'data-id': 'plate', placeholder: car.plate, autocomplete: 'off', spellcheck: 'false', input: () => { const v = cleanPlate(box.value); if (v !== box.value) box.value = v; put('plate', v); } }); box.value = look.plate; syncs.push(() => { box.value = look.plate; });
      return [row('Your plate', el('div', { class: 'plate-row' }, box, button('Surprise me', () => { put('plate', randomPlate()); for (const f of syncs) f(); })), `Up to ${PLATE_MAX} letters and numbers. Leave it empty for ${car.plate}.`), row('Plate colour', pick('plateStyle', 'Plate colour', PLATE_STYLES))];
    },
  };
  const draw = (): void => { syncs = []; panel.replaceChildren(...pages[part]()); panel.setAttribute('aria-label', PARTS.find(([p]) => p === part)![1]); };
  const tabs = choice('Part', PARTS, () => part, (p) => { part = p; draw(); aim(); easeIn(panel); }, { class: 'tabs', role: 'tab' }), out = (): void => ui.show(trial ? 'career' : 'car', undefined, true); draw(); aim(); void host.stage({ car: id, shot: SHOT[part] }).then(() => { if (!saved) show(); }); show();
  const stock = button('Reset to original', () => { Object.assign(look, STOCK); show(); draw(); });
  [...panel.querySelectorAll<HTMLElement>('[data-id]')].find((e) => (trial ? e.dataset.value === trial.id || e.dataset.id!.endsWith(`: ${trial.name}`) || (e.classList.contains('swatch') && e.dataset.id!.endsWith(` ${trial.name}`)) : e.getAttribute('aria-pressed') === 'true'))?.setAttribute('data-first', '');
  return { back: out, turns: true, step: (by) => { tabs.step(by); panel.querySelector<HTMLElement>('button, input')?.focus(); }, leave: () => { home(); if (!saved) host.dress(id, before); },
    node: el('main', { class: 'page custom' }, walkPad(ui), el('section', { class: 'side' }, el('div', { class: 'head-plate' }, state, el('h1', {}, car.name)), el('div', { class: 'tab-row' }, el('kbd', { class: 'p' }, 'LB'), tabs.node, el('kbd', { class: 'p' }, 'RB')), panel), el('footer', {}, save, button('Back', out, { icon: 'back' }), stock, hints(['Q E', 'Right stick', 'Turn the car'], ['Esc', 'B', 'Back without saving']))) };
}
