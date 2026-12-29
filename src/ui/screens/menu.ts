import { CARS, CAR_IDS } from '../../config/cars';
import { REWARDS } from '../../config/career';
import { ROUTES, WHEEL_SPOT } from '../../config/routes';
import { SCORING } from '../../config/scoring';
import type { Mode } from '../../sim/game';
import { hints } from '../controls';
import { el, km, points } from '../dom';
import { Ring } from '../ring';
import type { RingItem } from '../ring';
import { levelPlate, todayRows } from './career';
import type { CareerTab } from './career';
import type { Screens } from './index';
import { TUNES, bars, bestLine, carPlate, modeOf, wordmark } from './shared';
import type { Group, Page } from './types';

export type HubTab = 'drive' | 'garage' | 'career' | 'options';
const TABS: readonly HubTab[] = ['drive', 'garage', 'career', 'options'], NAMES: Record<HubTab, string> = { drive: 'Main menu', garage: 'Garage', career: 'Career', options: 'Settings' };

/** The main menu: names around the front wheel of your own car. Garage, Career and Settings put their own names on the same wheel. */
export function menuScreen(ui: Screens): Page {
  const { host } = ui, { store } = host, s = store.settings, c = store.career, side = el('div', { class: 'hub-side' }), top = el('div', { class: 'hub-top' }), short = el('div', { class: 'quick' }), title = el('h1', { class: 'hub-name' });
  const go = (mode: Mode): void => { s.mode = mode; host.changed(); host.start(); }, best = (mode: Mode): string => bestLine(store, { ...store.setup(), mode }), about = (mode: Mode): string => modeOf({ ...store.setup(), mode }).text, open = (t: HubTab) => (): void => to(t, 1);
  const options = (g: Group) => (): void => ui.openSettings(g), career = (t: CareerTab) => (): void => { ui.careerTab = t; ui.show('career'); }, back: RingItem = { id: 'Back', fact: '', what: 'Back to the main menu.', act: 'Back', open: () => out() };
  const pages: Record<HubTab, () => RingItem[]> = {
    drive: () => { const next = c.next; return [
      { id: 'Cut Up', fact: best('cutup'), what: 'Weave. Stay fast. Touch nothing.', act: 'Drive', open: () => go('cutup') },
      { id: 'Breakwater Sprint', text: 'Sprint', fact: best('sprint'), what: `${km(SCORING.sprint)} against the clock, traffic included.`, act: 'Drive', open: () => go('sprint') },
      { id: 'Cruise', fact: best('free'), what: about('free'), act: 'Drive', open: () => go('free') },
      { id: 'Garage', fact: CARS[s.car].name, what: `${CAR_IDS.length} cars. Paint, wheels and tune.`, open: open('garage') },
      { id: 'Career', fact: next ? `Next reward: ${next.name}` : c.name, what: 'Challenges, rewards and your best runs.', open: open('career') },
      { id: 'Settings', fact: '', what: 'Graphics, sound, controls, camera and display.', open: open('options') },
      { id: 'Map', fact: ROUTES[s.route].name, what: `${km(ROUTES[s.route].length)}, mostly straight.`, open: () => ui.show('map') },
    ]; },
    garage: () => [
      { id: 'Change Car', fact: CARS[s.car].name, what: CARS[s.car].blurb, open: () => ui.show('car') },
      { id: 'Customise', fact: '', what: 'Paint, wheels, glass and number plate.', open: () => ui.show('custom') },
      { id: 'Tune', fact: s.tune === 'street' ? 'Street tune is on' : 'Stock', what: TUNES.find(([t]) => t === s.tune)![2], act: s.tune === 'street' ? 'Back to stock' : 'Street tune', open: () => { s.tune = s.tune === 'street' ? 'stock' : 'street'; host.changed(); beside(); ring.refresh(pages.garage()); } },
      { id: 'Look Around', fact: '', what: 'Walk around your car.', open: () => ui.show('look') }, back,
    ],
    career: () => { const run = c.top('cutup')[0], last = c.history[0], have = REWARDS.filter((r) => r.level <= c.level.level).length; return [
      { id: 'Challenges', fact: 'Three new ones every day', what: 'And ten that last.', open: career('challenges') },
      { id: 'Rewards', fact: `${have} of ${REWARDS.length} unlocked`, what: c.next ? `Next at level ${c.next.level}: ${c.next.name}.` : 'You have them all.', open: career('rewards') },
      { id: 'Top 10', fact: run ? `Best run ${points(run.score)}` : '', what: 'Your best runs in every mode.', open: career('top') },
      { id: 'Run History', fact: last ? `${points(c.total.runs)} runs, ${km(c.total.metres)}` : '', what: 'Every run you finish.', open: career('history') }, back,
    ]; },
    options: () => [
      { id: 'Graphics', fact: `Quality: ${s.quality}`, what: 'Sharpness, frame limit and motion blur.', open: options('graphics') }, { id: 'Audio', fact: s.muted ? 'Muted' : `Volume ${Math.round(s.master * 100)}%`, what: 'Engine, wind and traffic.', open: options('audio') },
      { id: 'Controls', fact: '', what: 'Keys and gamepad.', open: options('controls') }, { id: 'Camera', fact: '', what: 'View, width and shake.', open: options('camera') }, { id: 'Display', fact: s.units === 'mph' ? 'Miles' : 'Kilometres', what: 'Units, size and easier reading.', open: options('display') },
      { id: 'Credits', fact: '', what: 'Models, textures, lettering and licences.', open: () => ui.show('credits') }, back,
    ],
  };
  const ring = new Ring('Main menu', { calm: () => s.reducedMotion, tick: () => host.tick(), roll: (a) => host.roll(a), moved: (id) => { ui.left[ui.tab] = id; } });
  /** What stands under the name of the game: the car, and more about it in the garage, or the challenges of today. */
  const beside = (): void => {
    const lost = host.missing().includes(CARS[s.car].model), t = ui.tab; title.textContent = NAMES[t]; title.hidden = t === 'drive';
    side.replaceChildren(title, ...(t === 'options' ? [] : t === 'career' ? [el('h2', {}, 'Today'), todayRows(store)] : [carPlate(store, s.car, s.tune)]), ...(t === 'garage' ? [bars(s.car, s.tune)] : []), ...(lost && t !== 'career' ? [el('p', { class: 'warnline', role: 'status' }, 'The model file for this car could not be loaded, so a stand-in is shown. It drives the same.')] : []));
    top.replaceChildren(levelPlate(store)); short.hidden = t !== 'drive';
  };
  const to = (t: HubTab, from: number): void => { ui.tab = t; ring.node.setAttribute('aria-label', NAMES[t]); beside(); ring.load(pages[t](), from > 0 && t !== 'drive' ? undefined : ui.left[t], from); };
  const out = (): void => { if (ui.tab === 'drive') ui.show('title'); else { ui.left.drive = NAMES[ui.tab]; to('drive', -1); } };
  const key = (code: 'KeyC' | 'KeyR', k: string, p: string, name: string): HTMLElement => el('button', { type: 'button', 'data-id': name, 'aria-label': name, click: () => keys[code]() }, el('kbd', { class: 'k' }, k), el('kbd', { class: 'p' }, p), name);
  const keys = { KeyC: () => ui.show('car'), KeyR: () => ui.openSetup() }; short.append(key('KeyC', 'C', 'Y', 'Change Car'), key('KeyR', 'R', 'X', 'Race Setup'));
  const node = el('main', { class: 'page hub', wheel: (e) => ring.scroll(e as WheelEvent) }, wordmark(), ring.node, top, side, ring.say, short, hints(['↑ ↓', '↑ ↓', 'Turn'], ['Esc', 'B', 'Back'], ['', 'LB RB', 'Next menu']));
  return { ready: () => { to(ui.tab, 0); /* A model that cannot be loaded is only known once it has been tried. */ void host.stage({ car: s.car, s: WHEEL_SPOT, shot: 'ring' }).then(() => { if (node.isConnected) beside(); }); }, back: out, keys: { KeyC: () => { if (ui.tab === 'drive') keys.KeyC(); }, KeyR: () => { if (ui.tab === 'drive') keys.KeyR(); } }, leave: () => ring.stop(), step: (by) => to(TABS[(TABS.indexOf(ui.tab) + by + TABS.length) % TABS.length]!, by), node };
}
