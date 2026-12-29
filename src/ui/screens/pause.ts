import { hints } from '../controls';
import { el } from '../dom';
import { Ring } from '../ring';
import type { RingItem } from '../ring';
import type { Screens } from './index';
import { carPlate, wordmark } from './shared';
import type { Page } from './types';

/** The same ring over the frozen road. */
export function pauseScreen(ui: Screens, reason: string): Page {
  const { host } = ui, s = host.store.settings, sprint = s.mode === 'sprint', lost = sprint ? 'This run will be lost.' : 'Points from this drive that are not a best yet will be lost.';
  const items: RingItem[] = [
    { id: 'Resume', fact: '', what: 'Back to the road.', act: 'Drive on', open: () => host.resume() }, { id: 'Restart', fact: '', what: 'Start again from the beginning.', act: 'Restart', open: () => ui.ask('Restart?', lost, 'Restart now', 'Keep driving', () => host.start()) },
    { id: 'Settings', fact: '', what: 'Graphics, sound, controls, camera and display.', open: () => ui.openSettings() }, { id: 'End run', fact: '', what: sprint ? 'An unfinished Sprint sets no time.' : 'Keeps your best run and shows the results.', act: 'End run', open: () => (sprint ? ui.ask('End this run?', 'An unfinished Sprint sets no time.', 'End now', 'Keep driving', () => host.end()) : host.end()) },
    { id: 'Main menu', text: 'Menu', fact: '', what: 'Leave the road.', act: 'Leave', open: () => ui.ask('Leave the road?', `${lost}${sprint ? '' : ' Choose End run to keep them.'}`, 'Leave now', 'Keep driving', () => host.menu()) },
  ];
  const ring = new Ring('Pause', { calm: () => s.reducedMotion, tick: () => host.tick(), moved: (id) => { ui.pausedAt = id; } });
  return { back: () => host.resume(), ready: () => ring.load(items, ui.pausedAt), leave: () => ring.stop(),
    node: el('main', { class: 'page hub held', wheel: (e) => ring.scroll(e as WheelEvent) }, wordmark(), ring.node, el('div', { class: 'hub-side' }, el('h1', { class: 'hub-name' }, 'Paused'), el('p', { class: 'now' }, host.progress().text), reason ? el('p', { class: 'warnline', role: 'status' }, reason) : '', carPlate(host.store, s.car, s.tune)), ring.say, hints(['↑ ↓', '↑ ↓', 'Turn'], ['Enter', 'A', 'Select'], ['Esc', 'B', 'Resume'])) };
}
