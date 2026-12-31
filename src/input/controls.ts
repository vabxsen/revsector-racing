import { neutralInput } from '../sim/input';
import type { DriveInput } from '../sim/input';
import { DEFAULT_KEYS } from './bindings';
import type { Bindings } from './bindings';

export type Action = 'camera' | 'recover' | 'pause' | 'mute' | 'diagnostics';
const FIXED: Record<string, Action> = { Escape: 'pause', F3: 'diagnostics' }, ACTIONS = ['camera', 'recover', 'mute'] as const, HELD = ['throttle', 'brake', 'left', 'right', 'handbrake', 'lookBack'] as const;
const BUTTONS: [number, Action][] = [[3, 'camera'], [2, 'recover'], [9, 'pause']];

/** True while the driver is writing in a text box, when letters are only letters. */
export const typing = (e: Event): boolean => e.target instanceof HTMLInputElement && e.target.type === 'text';

/** Keyboard and gamepad. Everything is released on blur, tab hide or controller loss. */
export class Controls {
  readonly drive: DriveInput = neutralInput();
  lookBack = false;
  keys: Bindings = DEFAULT_KEYS;
  /** Takes the next key press instead of the game, for choosing a new key. */
  capture: ((e: KeyboardEvent) => void) | null = null;
  /** The gamepad in use, or null. Only pads the browser reports in the standard layout are used. */
  gamepad: Gamepad | null = null;
  /** Name of a connected pad whose layout the browser does not know. */
  oddPad = '';
  private live = false; private readonly stale = new Set<number>();
  /** True while a run is live, so page keys such as Space do not scroll or press buttons. */
  get driving(): boolean { return this.live; }
  /** A button still held from a menu does nothing until it is let go. */
  set driving(on: boolean) { if (on && !this.live) this.gamepad?.buttons.forEach((b, i) => { if (b.pressed && i < 6) this.stale.add(i); }); this.live = on; }
  sensitivity = 1; deadZone = 0.1;
  padName = '';
  onAction: (a: Action) => void = () => undefined;
  onPadLost: () => void = () => undefined;
  private readonly held = new Set<string>();
  private pad = -1; private lastPad = 0;
  private readonly pressed = new Map<number, boolean>();

  constructor() {
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.capture(e); return; }
      if (typing(e) && e.code !== 'Escape' && e.code !== 'F3') return;
      const action = FIXED[e.code] ?? ACTIONS.find((a) => this.keys[a].includes(e.code));
      if (action) { if (action === 'diagnostics' || this.driving) e.preventDefault(); if (!e.repeat) this.onAction(action); return; }
      if (!this.driving || !HELD.some((a) => this.keys[a].includes(e.code)) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); if (!e.repeat) this.held.add(e.code); // A key held since the menu waits for a fresh press.
    });
    addEventListener('keyup', (e) => { this.held.delete(e.code); });
    addEventListener('blur', () => this.release());
    addEventListener('gamepadconnected', (e) => { if (e.gamepad.mapping === 'standard') { this.pad = e.gamepad.index; this.padName = e.gamepad.id; } });
    addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index !== this.pad) return; this.pad = -1; this.padName = ''; this.pressed.clear(); this.stale.clear(); const live = this.lastPad > performance.now() - 8000; this.release(); if (live) this.onPadLost(); });
  }
  release(): void { this.held.clear(); this.touch.steer = this.touch.throttle = this.touch.brake = 0; Object.assign(this.drive, neutralInput()); this.lookBack = false; }

  /** What the thumbs on a touch screen ask for. */
  readonly touch = { on: false, steer: 0, throttle: 0, brake: 0 };
  rumble = true; private shaking = 0;
  /** Shakes the gamepad: the slow heavy motor and the fast light one, 0 to 1, for so many ms. A strong shake is not cut short by a weak one. */
  shake(heavy: number, light: number, ms: number): void {
    const p = this.gamepad, now = performance.now(), power = Math.max(heavy, light); if (!this.rumble || !p?.vibrationActuator || this.lastPad < now - 8000 || (now < this.shaking && power < 0.5)) return;
    this.shaking = now + ms * 0.8; void p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, heavy), weakMagnitude: Math.min(1, light) }).catch(() => undefined);
  }

  /** Reads devices once per frame. */
  poll(): void {
    const h = (a: (typeof HELD)[number]): boolean => this.keys[a].some((c) => this.held.has(c)), o = this.drive;
    o.throttle = h('throttle') ? 1 : 0; o.brake = h('brake') ? 1 : 0; o.handbrake = h('handbrake'); o.analog = false;
    o.steer = ((h('right') ? 1 : 0) - (h('left') ? 1 : 0)) * Math.min(1, this.sensitivity); this.lookBack = h('lookBack');
    const f = this.touch; if (f.on && this.driving) { o.throttle = Math.max(o.throttle, f.throttle); o.brake = Math.max(o.brake, f.brake); if (f.steer !== 0) { o.steer = Math.sign(f.steer) * Math.min(1, Math.abs(f.steer) ** 1.4 * this.sensitivity); o.analog = true; } }
    const pads = navigator.getGamepads?.() ?? [];
    const good = (g: Gamepad | null | undefined): g is Gamepad => !!g?.connected && g.mapping === 'standard';
    const mine = this.pad >= 0 ? pads[this.pad] : null, p = this.gamepad = good(mine) ? mine : pads.find(good) ?? null; this.oddPad = p ? '' : pads.find((g) => g?.connected)?.id ?? '';
    if (!p) return;
    const down = (i: number): boolean => { const on = p.buttons[i]?.pressed ?? false; if (!on) this.stale.delete(i); return on && !this.stale.has(i); };
    this.pad = p.index; this.padName = p.id;
    for (const [i, a] of BUTTONS) { const on = down(i); if (on && !this.pressed.get(i)) { this.lastPad = performance.now(); this.onAction(a); } this.pressed.set(i, on); }
    if (!this.driving) return;
    const raw = p.axes[0] ?? 0, mag = Math.max(0, (Math.abs(raw) - this.deadZone) / (1 - this.deadZone));
    const steer = Math.sign(raw) * Math.min(1, mag ** 1.55 * this.sensitivity), t = p.buttons[7]?.value ?? 0, b = p.buttons[6]?.value ?? 0;
    const dead = (v: number): number => (v < 0.04 ? 0 : v);
    if (mag > 0 || t > 0.04 || b > 0.04) this.lastPad = performance.now();
    // Whichever device was touched last drives, without fighting the other.
    if (mag > 0 && o.steer === 0) { o.steer = steer; o.analog = true; }
    o.throttle = Math.max(o.throttle, dead(t)); o.brake = Math.max(o.brake, dead(b));
    o.handbrake = down(0) || o.handbrake; this.lookBack = down(1) || this.lookBack;
  }
}
