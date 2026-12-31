import { CARS } from '../../config/cars';
import type { QualityName, ShadowLevel } from '../../config/graphics';
import { BIND_NAMES, DEFAULT_KEYS, allowed, keyName, rebind } from '../../input/bindings';
import type { BindName } from '../../input/bindings';
import { defaults } from '../../settings';
import type { Settings } from '../../settings';
import { button, choice, hints, slider, toggle } from '../controls';
import { easeIn, el } from '../dom';
import { CAMERAS } from './index';
import type { Screens } from './index';
import type { Group, Page } from './types';

const GROUPS: readonly (readonly [Group, string])[] = [['graphics', 'Graphics'], ['audio', 'Audio'], ['controls', 'Controls'], ['camera', 'Camera'], ['display', 'Display']];
const KEYS: Record<Group, readonly (keyof Settings)[]> = {
  graphics: ['quality', 'resolution', 'dynamic', 'cap', 'shadows', 'reflections', 'motionBlur'], audio: ['master', 'engine', 'effects', 'traffic', 'interface', 'muted'], controls: ['sensitivity', 'deadZone', 'rumble'],
  camera: ['camera', 'fov', 'shake', 'speedEffects'], display: ['units', 'hud', 'hudScale', 'cues', 'goals', 'contrast', 'reducedMotion'],
};
let open: Group = 'graphics';
export const setGroup = (g: Group): void => { open = g; };

export function settingsScreen(ui: Screens): Page {
  const { host } = ui, { store, controls } = host, s = store.settings, before = structuredClone(s), keysBefore = structuredClone(store.keys);
  const list = el('div', { class: 'rows', role: 'tabpanel' }), help = el('div', { class: 'help' }), said = el('p', { class: 'note', role: 'status' }); let syncs: (() => void)[] = [];
  const put = <K extends keyof Settings>(k: K, v: Settings[K]): void => { s[k] = v; host.changed(); };
  const explain = (title: string, text: string): void => { help.replaceChildren(el('div', { class: 'head-plate' }, el('h2', {}, title)), el('p', {}, text)); };
  const row = (label: string, text: string, c: { node: HTMLElement; sync?(): void } | string): HTMLElement => {
    const r = el('div', { class: 'opt' }, el('span', { class: 'name' }, label), typeof c === 'string' ? el('span', { class: 'fixed' }, c) : c.node), show = (): void => { explain(label, text); };
    if (typeof c !== 'string' && c.sync) syncs.push(c.sync); r.addEventListener('focusin', show); r.addEventListener('pointerenter', show); return r;
  };
  type Num = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings]; type Bool = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
  const num = (k: Num, label: string, text: string, min: number, max: number, step: number, show: (v: number) => string): HTMLElement => row(label, text, slider(label, { min, max, step, show }, () => s[k], (v) => put(k, v)));
  const yes = (k: Bool, label: string, text: string): HTMLElement => row(label, text, toggle(label, () => s[k], (v) => put(k, v)));
  const pick = <K extends 'quality' | 'shadows' | 'cap' | 'camera' | 'units' | 'hud' | 'contrast'>(k: K, label: string, text: string, options: readonly (readonly [Settings[K], string])[], get = (): Settings[K] => s[k]): HTMLElement => row(label, text, choice<Settings[K] & string>(label, options, get, (v) => put(k, v)));
  const pct = (v: number): string => `${Math.round(v * 100)}%`;

  const graphics = (): HTMLElement[] => {
    const full = document.fullscreenEnabled ? toggle('Fullscreen', () => !!document.fullscreenElement, (on) => { void (on ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => { said.textContent = 'The browser refused to change to fullscreen.'; }).finally(() => { for (const f of syncs) f(); }); }) : null;
    return [row('Quality', 'Sets sharpness, glow, shadows and how far you can see. It never changes how the car drives.', choice<QualityName>('Quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => s.quality, (v) => { s.quality = v; put('shadows', v); for (const f of syncs) f(); })),
      num('resolution', '3D resolution', 'Draws the 3D picture smaller and scales it up. Lower is faster and softer. Text stays sharp.', 0.5, 1, 0.05, pct), yes('dynamic', 'Adjust resolution automatically', 'Lowers the 3D resolution for a moment when frames take too long, and raises it again afterwards.'),
      pick('cap', 'Frame limit', 'Holds the picture to a steady rate. This saves power and heat. Off follows your display.', [['off', 'Off'], ['30', '30'], ['60', '60'], ['120', '120']]),
      pick('shadows', 'Shadows', 'Real shadows from cars, posts, bridges and buildings. Higher is sharper and reaches farther down the road. Off is the fastest. Choosing a quality sets this too.', [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as readonly (readonly [ShadowLevel, string])[]), yes('reflections', 'Lamp reflections', 'Street lamps shining on the road and tunnel tiles. Low quality never draws them. The picture may pause briefly when this changes.'),
      num('motionBlur', 'Motion blur', 'Streaks the road and whatever is close as you go faster. Your own car stays sharp.', 0, 1, 0.1, pct),
      full ? row('Fullscreen', 'Fills the whole display. Browsers leave fullscreen when you press Escape.', full) : row('Fullscreen', 'This browser, or the page the game sits in, does not allow fullscreen.', 'Not available'),
      host.running() ? '' : row('Benchmark', 'Drives the route by itself for about a minute and reports the frame rate. Your results are not touched.', { node: button('Run 60-second benchmark', () => host.benchmark()) })].filter((x): x is HTMLElement => x !== '');
  };
  const audio = (): HTMLElement[] => [num('master', 'Volume', 'Everything at once.', 0, 1, 0.05, pct), num('engine', 'Engine', 'Your own engine.', 0, 1, 0.05, pct), num('effects', 'Road and wind', 'Wind, tyres on the road, skids and impacts.', 0, 1, 0.05, pct), num('traffic', 'Traffic', 'Other cars as they go by.', 0, 1, 0.05, pct), num('interface', 'Menu sounds', 'The short sounds when you move, confirm and go back.', 0, 1, 0.05, pct), yes('muted', 'Mute', `Turns all sound off. ${keyName(store.keys.mute[0]!)} does the same at any time.`)];
  const controlRows = (): HTMLElement[] => {
    const keyRow = ([name, label]: readonly [BindName, string]): HTMLElement => {
      const slot = (i: number): HTMLElement => {
        const code = store.keys[name][i], b: HTMLButtonElement = button(code ? keyName(code) : 'Add', () => {
          b.textContent = 'Press a key'; b.classList.add('wait'); said.textContent = `Press the new key for ${label}. Escape cancels.`;
          controls.capture = (e) => {
            if (e.code !== 'Escape' && !allowed(e.code)) { said.textContent = `${e.key || 'That key'} is needed by the game or the browser. Press another one.`; return; }
            controls.capture = null; if (e.code === 'Escape') said.textContent = 'Nothing changed.';
            else { const other = rebind(store.keys, name, i, e.code); store.saveKeys(); const o = BIND_NAMES.find(([n]) => n === other)?.[1]; said.textContent = o ? `${keyName(e.code)} was used for ${o}. ${o} is now ${store.keys[other!].map(keyName).join(' or ')}.` : `${label} is now ${store.keys[name].map(keyName).join(' or ')}.`; }
            draw(`${name}${i}`);
          };
        }, { kind: 'act', id: `${name}${i}`, label: `${label}, key ${i + 1}: ${code ? keyName(code) : 'none'}` }); b.classList.add('key'); return b;
      };
      return row(label, 'Choose a key to replace it. If another action already uses the new key, the two swap.', { node: el('div', { class: 'keys' }, slot(0), slot(1)) });
    };
    const p = controls.gamepad ? 'Connected' : controls.oddPad ? 'Not supported' : 'Not connected', note = controls.oddPad ? `The browser does not know the button layout of ${controls.oddPad}, so the game ignores it.` : 'Right trigger accelerates, left trigger brakes, left stick steers. A handbrake, B look back, X recover, Y camera, Menu pauses. These buttons cannot be changed.';
    return [...BIND_NAMES.map(keyRow), num('sensitivity', 'Steering sensitivity', 'How strongly the car answers to the stick or keys.', 0.5, 1.6, 0.05, pct), row('Gamepad', note, p), num('deadZone', 'Gamepad dead zone', 'How far the stick must move before the car steers. Raise it if the car drifts by itself.', 0, 0.4, 0.01, pct), yes('rumble', 'Gamepad vibration', 'Shakes the gamepad when you hit or scrape something.')];
  };
  const camera = (): HTMLElement[] => { const car = CARS[s.car], inside = !!car.cockpit; return [pick('camera', 'Camera view', inside ? 'The view you start with. You can also change it while driving.' : `The view you start with. The ${car.name} model has no interior, so it has no cockpit view.`, CAMERAS.filter(([m]) => inside || m !== 'cockpit'), () => (s.camera === 'cockpit' && !inside ? 'bonnet' : s.camera)),
    num('fov', 'Field of view', 'Wider shows more road and feels faster. Narrower brings distant cars closer.', 45, 75, 1, (v) => `${v}°`), num('shake', 'Camera shake', 'Movement from the road surface, knocks and wind at high speed.', 0, 1, 0.05, pct), num('speedEffects', 'Speed effect', 'How much the view widens and drops as you go faster, and how much dust rushes by.', 0, 1, 0.05, pct)]; };
  const display = (): HTMLElement[] => [pick('units', 'Speed', 'Used for the speedometer, the results and the car facts.', [['kmh', 'km/h'], ['mph', 'mph']]), pick('hud', 'Driving display', 'Minimal shows speed, gear and warnings only.', [['full', 'Full'], ['minimal', 'Minimal']]), num('hudScale', 'Display size', 'Size of the instruments while driving.', 0.8, 1.4, 0.05, pct),
    yes('cues', 'Pass messages', 'Points shown after each clean pass. Your score counts either way.'), yes('goals', 'Challenge of the day', 'Shows the challenge you are closest to in the top left corner.'), pick('contrast', 'Text background', 'Solid puts a dark plate behind the instruments so they are easier to read.', [['soft', 'Soft'], ['solid', 'Solid']]), yes('reducedMotion', 'Reduce motion', 'Stops camera shake, the widening view and moving transitions.')];
  const pages: Record<Group, () => HTMLElement[]> = { graphics, audio, controls: controlRows, camera, display };

  const reset = button('Reset', () => { const d = defaults() as unknown as Record<string, unknown>; for (const k of KEYS[open]) (s as unknown as Record<string, unknown>)[k] = d[k]; if (open === 'controls') { Object.assign(store.keys, structuredClone(DEFAULT_KEYS)); store.saveKeys(); } host.changed(); draw(); said.textContent = 'This group is back to its defaults.'; }, { id: 'reset' });
  function draw(focus = ''): void {
    syncs = []; const title = GROUPS.find(([g]) => g === open)![1]; list.replaceChildren(...pages[open]()); list.setAttribute('aria-label', title); reset.textContent = `Reset ${title.toLowerCase()}`;
    if (focus) list.querySelector<HTMLElement>(`[data-id="${focus}"]`)?.focus(); else explain(title, 'Changes apply at once and are saved. Undo changes brings back what you had when you opened this screen.');
  }
  const rail = choice('Settings groups', GROUPS, () => open, (g) => { open = g; controls.capture = null; said.textContent = ''; draw(); easeIn(list); }, { class: 'rail', vertical: true, role: 'tab' }); draw();
  const undo = button('Undo changes', () => { Object.assign(s, before); Object.assign(store.keys, structuredClone(keysBefore)); store.saveKeys(); host.changed(); draw(); said.textContent = 'Your earlier settings are back.'; });
  const fs = (): void => { for (const f of syncs) f(); }; document.addEventListener('fullscreenchange', fs);
  return { back: () => ui.closeSub(), sync: fs, step: (by) => rail.step(by), leave: () => { controls.capture = null; document.removeEventListener('fullscreenchange', fs); }, node: el('main', { class: 'page sheet-page options veil' }, el('header', { class: 'bar-head' }, el('h1', {}, 'Settings')), rail.node, list,
    el('aside', { class: 'spec' }, help, el('div', { class: 'spec-body' }, said, el('p', { class: 'small store' }, store.persistent ? 'Settings and best results are kept in this browser.' : 'This browser is blocking storage, so settings and best results last only until you close the page.'))),
    el('footer', {}, button('Back', () => ui.closeSub(), { icon: 'back', first: true }), undo, reset, button('Credits', () => ui.show('credits')), hints(['', 'LB RB', 'Change group'], ['Esc', 'B', 'Back']))) };
}
