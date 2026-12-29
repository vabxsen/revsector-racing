import { CARS, CAR_IDS } from '../../config/cars';
import type { CarId } from '../../config/cars';
import { FAMILIES, LAST_REWARD, REWARDS, STEP_NAMES, STEP_XP, amount, goal, rank } from '../../config/career';
import type { Reward } from '../../config/career';
import type { Ending, Entry } from '../../career';
import { SHIFTS } from '../../config/looks';
import type { WheelStyle } from '../../config/looks';
import { DESIGNS } from '../../render/rims';
import type { Mode } from '../../sim/game';
import type { Store } from '../../settings';
import { button, choice, hints } from '../controls';
import { clock, el, inUnits, km, points, svg, unitName } from '../dom';
import { icon } from '../icons';
import type { Screens } from './index';
import { ASSIST, HOURS, TRAFFIC, TUNES } from './shared';
import type { Page } from './types';

export type CareerTab = 'challenges' | 'rewards' | 'top' | 'history';
const TABS: readonly (readonly [CareerTab, string])[] = [['challenges', 'Challenges'], ['rewards', 'Rewards'], ['top', 'Top 10'], ['history', 'Run History']];
const MODES: readonly (readonly [Mode, string])[] = [['cutup', 'Cut Up'], ['sprint', 'Sprint'], ['free', 'Cruise']], ENDS: Record<Ending, string> = { crash: 'Crashed', slow: 'Too slow', ended: 'Ended', finished: 'Finished', unfinished: 'Not finished' };
const day = (at: number): string => (at ? new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Earlier'), named = <T extends string>(list: readonly (readonly [T, string, ...unknown[]])[], v: T): string => list.find(([k]) => k === v)![1];

export const bar = (share: number, label = ''): HTMLElement => el('i', { class: 'bar', style: `--v:${(Math.min(1, share) * 100).toFixed(1)}%`, ...(label ? { role: 'img', 'aria-label': label } : {}) });
/** The driver: level, name and the way to the next level. */
export function levelPlate(store: Store): HTMLElement { const c = store.career, { level, into, need } = c.level; return el('div', { class: 'level-plate' }, el('div', {}, el('strong', {}, c.name), bar(into / need), el('span', {}, `${points(into)} of ${points(need)} XP`)), el('b', {}, el('small', {}, 'Level'), String(level))); }
/** A wheel drawn from the same figures as the real one. */
function wheelArt(style: Exclude<WheelStyle, 'stock'>, colour: string): SVGElement {
  const D = DESIGNS[style], R = 43, at = (r: number, a: number, w: number): string => `${(50 + Math.cos(a) * r - Math.sin(a) * w).toFixed(1)} ${(50 + Math.sin(a) * r + Math.cos(a) * w).toFixed(1)}`; let d = '';
  for (let i = 0; i < D.count; i++) D.group.forEach((g, j) => { const a = (i / D.count) * Math.PI * 2 + g - Math.PI / 2, t = D.twists?.[j] ?? D.twist, n = 6, side = (s: number, k: number): string => { const q = k / n; return at(R * (0.2 + 0.8 * q), a + t * q, s * R * (D.hub + (D.lip - D.hub) * q)); }; d += `M${Array.from({ length: n + 1 }, (_, k) => side(-1, k)).join('L')}L${Array.from({ length: n + 1 }, (_, k) => side(1, n - k)).join('L')}Z`; });
  return svg('svg', { viewBox: '0 0 100 100' }, svg('circle', { cx: 50, cy: 50, r: 48, fill: '#0b0d10' }), svg('circle', { cx: 50, cy: 50, r: 31, fill: '#4a5056' }), svg('path', { d, fill: colour }), svg('circle', { cx: 50, cy: 50, r: 44, fill: 'none', stroke: colour, 'stroke-width': 4 }), svg('circle', { cx: 50, cy: 50, r: 10, fill: colour }), svg('circle', { cx: 50, cy: 50, r: 4, fill: '#0b0d10' }));
}
/** Today's three as rows with a bar each. */
export function todayRows(store: Store): HTMLElement { const u = store.settings.units; return el('ul', { class: 'today' }, ...store.career.today().map((d) => { const g = goal(d.goal); return el('li', { ...(d.done ? { class: 'done' } : {}) }, el('span', { class: 'what' }, g.text(d.n, u)), el('b', {}, d.done ? 'Done' : `+${d.xp} XP`), bar(d.value / d.n), el('small', {}, d.done ? `${d.xp} XP earned` : amount(d.value, d.n, g.kind))); })); }
/** A small picture of a reward: its colour, or its letter shape. */
export function chip(r: Reward): HTMLElement {
  const s = r.kind === 'shift' ? SHIFTS.find(([k]) => k === r.id)! : null;
  const art = r.kind === 'wheel' ? wheelArt(r.id as Exclude<WheelStyle, 'stock'>, '#d3d6da') : r.kind === 'rim' ? wheelArt('split', r.id) : r.kind === 'caliper' ? svg('svg', { viewBox: '0 0 100 100' }, svg('circle', { cx: 50, cy: 50, r: 40, fill: 'none', stroke: '#8a9096', 'stroke-width': 15 }), svg('path', { d: 'M20.700 22.700A40 40 0 0 0 20.700 77.300', fill: 'none', stroke: '#0b0d10', 'stroke-width': 29 }), svg('path', { d: 'M20.700 22.700A40 40 0 0 0 20.700 77.300', fill: 'none', stroke: r.id, 'stroke-width': 24 })) : null;
  return el('span', { class: `chip ${r.kind} is-${r.id.replace('#', '')}`, style: s ? `--c:${s[2]};--e:${s[3]}` : r.id.startsWith('#') ? `--c:${r.id}` : '', 'aria-hidden': 'true' }, art ? (art as unknown as Node) : r.kind === 'plateStyle' && r.id !== 'check' ? 'REV' : '');
}
const left = (): string => { const n = new Date(), end = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1), m = Math.max(1, Math.round((end.getTime() - n.getTime()) / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

/** Everything that lasts longer than one run. */
export function careerScreen(ui: Screens): Page {
  const { host } = ui, { store } = host, c = store.career, u = store.settings.units, body = el('div', { class: 'career-body', role: 'tabpanel' }), foot = el('p', { class: 'foot-note' });
  let mode: Mode = store.settings.mode, only: 'all' | 'mine' = 'all';
  const use = (e: Entry): void => { ui.draft = { car: e.car, route: store.settings.route, mode: e.mode, density: e.density, assist: e.assist, tune: e.tune, time: e.time }; host.relight(e.time); ui.openSetup(); };
  const result = (e: Entry): string => (e.mode === 'sprint' ? (e.end === 'finished' ? clock(e.secs) : 'No time') : points(e.score)), known = (e: Entry, v: string): string => (e.at ? v : '–');
  /** A run as one row. Pressing it opens Race Setup with the same choices. */
  const row = (e: Entry, first: string, cells: string[], label: string): HTMLElement => el('button', { type: 'button', class: 'run', 'data-id': label, 'aria-label': `${label}. Open this setup`, click: () => use(e) }, el('span', { class: 'no' }, first), el('strong', {}, result(e)), ...cells.map((t) => el('span', {}, t)));
  const head = (...names: string[]): HTMLElement => el('div', { class: 'run run-head', 'aria-hidden': 'true' }, ...names.map((n) => el('span', {}, n)));
  const setupText = (e: Entry): string => { const t = named(TRAFFIC, e.density); return `${t === 'None' ? 'No' : t} traffic, ${named(TUNES, e.tune).toLowerCase()}${e.assist === 'raw' ? `, ${named(ASSIST, e.assist).toLowerCase()}` : ''}${e.at ? `, ${named(HOURS, e.time).toLowerCase()}` : ''}`; };
  const pages: Record<CareerTab, () => HTMLElement[]> = {
    challenges: () => { foot.textContent = 'Challenges count by themselves while you drive. Runs you leave without ending do not count.'; return [
      el('section', { class: 'daily' }, el('header', {}, el('h2', {}, 'Today'), el('span', {}, `New ones in ${left()}`)), todayRows(store)),
      el('section', { class: 'families' }, ...FAMILIES.map((f) => { const k = c.steps[f.id]!, g = goal(f.goal), n = f.steps[Math.min(2, k)]!, v = c.total[g.stat]; return el('article', { class: `family step-${k}` }, el('header', {}, el('h3', {}, f.name), el('span', { class: 'pips', role: 'img', 'aria-label': `${k} of 3 steps done` }, ...[0, 1, 2].map((i) => el('i', { ...(i < k ? { class: 'on' } : {}) })))), el('p', {}, g.text(n, u)), bar(k === 3 ? 1 : v / n), el('small', {}, k === 3 ? `All done. Title: ${f.title}` : amount(v, n, g.kind)), el('small', { class: 'pay' }, k === 3 ? '' : `${STEP_NAMES[k]}, +${points(STEP_XP[k]!)} XP${k === 2 ? ' and a title' : ''}`)); })),
    ]; },
    rewards: () => {
      const lv = c.level.level, have = REWARDS.filter((r) => r.level <= lv).length, titles = c.titles(); foot.textContent = 'Press a reward to try it on your car. Everything the game had before stays free.';
      const own = choice<string>('Title', [['', rank(lv)], ...titles.map((t) => [t, t] as const)], () => c.title, (t) => { c.wear(t); plate(); }, { class: 'pills' });
      return [el('section', { class: 'daily titles' }, el('header', {}, el('h2', {}, `${have} of ${REWARDS.length} unlocked`), el('span', {}, lv >= LAST_REWARD ? 'You have them all' : `Next at level ${c.next!.level}`)), el('div', { class: 'wear' }, el('span', {}, 'Your title'), own.node, titles.length ? '' : el('small', {}, 'The gold step of every lasting challenge earns one more.'))),
        el('section', { class: 'rewards' }, ...REWARDS.map((r) => { const on = r.level <= lv; return el('button', { type: 'button', class: `reward${on ? ' on' : ''}${r === c.next ? ' next' : ''}`, 'data-id': r.name, 'aria-label': `${r.name}, ${r.what}, level ${r.level}${on ? ', unlocked' : ', locked'}`, click: () => { ui.tryOn = r; ui.show('custom'); } }, chip(r), el('span', { class: 'at' }, ...(on ? [icon('check')] : [icon('lock'), String(r.level)])), el('strong', {}, r.name), el('small', {}, r.what)); }))];
    },
    top: () => {
      const id: CarId = store.settings.car, list = c.top(mode, only === 'mine' ? id : undefined); foot.textContent = mode === 'sprint' ? 'Fastest finished Sprints. Press a run to open its setup.' : 'Press a run to open its setup.';
      const modes = choice('Mode', MODES, () => mode, (m) => { mode = m; draw(`Mode ${named(MODES, m)}`); }, { class: 'pills' }), cars = choice('Cars', [['all', 'All cars'], ['mine', CARS[id].short]] as const, () => only, (v) => { only = v; draw(`Cars ${v === 'all' ? 'All cars' : CARS[id].short}`); }, { class: 'pills' });
      return [el('div', { class: 'filters' }, modes.node, ...(CAR_IDS.length > 1 ? [cars.node] : [])), el('section', { class: `table t-top` }, head('', mode === 'sprint' ? 'Time' : 'Points', 'Car', 'Passes', 'In a row', 'Setup', 'Date'), ...(list.length ? list.map((e, i) => row(e, String(i + 1), [CARS[e.car].name, known(e, String(e.passes)), String(e.chain || '–'), setupText(e), day(e.at)], `${i + 1}. ${result(e)}, ${CARS[e.car].name}`)) : [el('p', { class: 'empty' }, mode === 'sprint' ? 'No finished Sprint yet. Your first one goes straight to the top.' : 'Nothing here yet. Your first run with points goes straight to the top.')]))];
    },
    history: () => {
      foot.textContent = 'Your last 60 runs. Press a run to open its setup.'; const t = c.total;
      const sum = ([['Runs', points(t.runs)], ['Driven', km(t.metres)], ['Time', `${Math.floor(t.secs / 3600)} h ${Math.floor(t.secs / 60) % 60} min`], ['Clean passes', points(t.passes)], ['Close passes', points(t.close)], ['Top speed', `${inUnits(t.top * 3.6, u)} ${unitName(u)}`]] as const);
      return [el('dl', { class: 'strip totals' }, ...sum.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))), el('section', { class: 'table t-history' }, head('Mode', 'Result', 'Car', 'Passes', 'Distance', 'Top speed', 'End', 'Date'), ...(c.history.length ? c.history.map((e) => row(e, named(MODES, e.mode), [CARS[e.car].name, String(e.passes), km(e.metres), `${inUnits(e.top * 3.6, u)} ${unitName(u)}`, ENDS[e.end], day(e.at)], `${day(e.at)}, ${named(MODES, e.mode)}, ${result(e)}, ${CARS[e.car].name}`)) : [el('p', { class: 'empty' }, 'No runs yet. Every run you finish from now on is kept here.')]))];
    },
  };
  const slot = el('div', {}), plate = (): void => slot.replaceChildren(levelPlate(store));
  const draw = (focus = ''): void => { body.className = `career-body b-${ui.careerTab}`; body.replaceChildren(...pages[ui.careerTab]()); body.scrollTop = 0; if (focus) [...body.querySelectorAll<HTMLElement>('[data-id]')].find((e) => e.dataset.id === focus)?.focus(); };
  const tabs = choice('Career', TABS, () => ui.careerTab, (t) => { ui.careerTab = t; draw(); }, { class: 'tabs', role: 'tab' }), out = (): void => { ui.tab = 'career'; ui.show('menu', undefined, true); }; plate(); draw(); tabs.node.querySelector('[aria-selected=true]')?.setAttribute('data-first', '');
  return { back: out, step: (by) => { tabs.step(by); tabs.node.querySelector<HTMLElement>('[aria-selected=true]')!.focus(); }, node: el('main', { class: 'page career veil' }, el('header', { class: 'bar-head' }, el('h1', {}, 'Career'), slot), el('div', { class: 'tabbar flat' }, el('kbd', { class: 'p' }, 'LB'), tabs.node, el('kbd', { class: 'p' }, 'RB')), body, el('footer', {}, button('Back', out, { icon: 'back' }), foot, hints(['Esc', 'B', 'Back'], ['', 'LB RB', 'Change tab']))) };
}
