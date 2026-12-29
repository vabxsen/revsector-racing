import { ArcMenu } from '../arc';
import { hints } from '../controls';
import { el } from '../dom';
import type { Screens } from './index';
import { carPlate, wordmark } from './shared';
import type { Page } from './types';

/** The same list over the frozen road. */
export function pauseScreen(ui: Screens, reason: string): Page {
  const { host } = ui, s = host.store.settings, sprint = s.mode === 'sprint', lost = sprint ? 'This run will be lost.' : 'Points from this drive that are not a best yet will be lost.';
  const list = new ArcMenu('Pause', [
    { id: 'Resume', what: 'Back to the road', big: true, open: () => host.resume() },
    { id: 'Restart', what: 'From the beginning', open: () => ui.ask('Restart?', lost, 'Restart now', 'Keep driving', () => host.start()) },
    { id: 'Settings', what: 'Graphics, sound, controls', open: () => ui.openSettings() },
    { id: 'End run', what: sprint ? 'Sets no time' : 'Keeps your best and shows the results', open: () => (sprint ? ui.ask('End this run?', 'An unfinished Sprint sets no time.', 'End now', 'Keep driving', () => host.end()) : host.end()) },
    { id: 'Main menu', what: 'Leave the road', open: () => ui.ask('Leave the road?', `${lost}${sprint ? '' : ' Choose End run to keep them.'}`, 'Leave now', 'Keep driving', () => host.menu()) },
  ], ui.pausedAt, { calm: () => s.reducedMotion, tick: () => host.tick(), moved: (id) => { ui.pausedAt = id; } });
  return { back: () => host.resume(), ready: () => list.stop(), leave: () => list.stop(),
    node: el('main', { class: 'page hub held', wheel: (e) => list.scroll(e as WheelEvent) }, wordmark(), list.node, el('div', { class: 'hub-side' }, el('h1', { class: 'hub-name' }, 'Paused'), el('p', { class: 'now' }, host.progress().text), reason ? el('p', { class: 'warnline', role: 'status' }, reason) : '', carPlate(host.store, s.car, s.tune)), hints(['↑ ↓', '↑ ↓', 'Choose'], ['Enter', 'A', 'Select'], ['Esc', 'B', 'Resume'])) };
}
