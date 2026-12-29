import { typing } from './controls';
import type { Controls } from './controls';

type Dir = 'up' | 'down' | 'left' | 'right';
export interface MenuHost {
  readonly root: HTMLElement;
  /** False while driving, when nothing here may react. */
  active(): boolean;
  back(): void;
  /** Shoulder buttons: next or previous car, or settings group. */
  step(by: number): void;
  /** Right stick, or Q and E: turns the car over in the inspection view. */
  turn(x: number, y: number): void;
  /** A shortcut of the open screen: R or X, C or Y. */
  quick(code: string): void;
  sound(kind: 'focus' | 'confirm' | 'back'): void;
}
const ARROWS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const BACK: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const PICK = 'button, a[href], input', SHORT: Record<number, string> = { 2: 'KeyR', 3: 'KeyC' };

/** Moves the focus with arrow keys, the D-pad and the left stick, and remembers which device was used last. */
export class MenuInput {
  private trail: { from: HTMLElement; to: HTMLElement; dir: Dir } | null = null;
  private readonly was: boolean[] = []; private dir: Dir | null = null; private next = 0; private readonly spin = new Set<string>();
  constructor(private readonly controls: Controls, private readonly host: MenuHost) {
    this.device('keys');
    // A held Enter or Space must not press the button on the next screen too.
    addEventListener('keydown', (e) => { if (e.repeat && host.active() && (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter')) e.preventDefault(); }, true);
    addEventListener('keydown', (e) => {
      this.device('keys'); if (!host.active() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typing(e) && e.code !== 'ArrowUp' && e.code !== 'ArrowDown') return;
      if (e.code === 'KeyQ' || e.code === 'KeyE') this.spin.add(e.code);
      if (!e.repeat && !this.host.root.querySelector('[role=alertdialog]') && (e.code === 'KeyR' || e.code === 'KeyC')) this.host.quick(e.code);
      const d = ARROWS[e.code], at = document.activeElement; if (!d) return;
      if (at instanceof HTMLInputElement && at.type === 'range' && (d === 'left' || d === 'right')) return;
      e.preventDefault(); this.move(d);
    });
    addEventListener('keyup', (e) => { this.spin.delete(e.code); }); addEventListener('blur', () => this.spin.clear());
    addEventListener('pointermove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.device('mouse'); }); addEventListener('pointerdown', () => this.device('mouse'));
    host.root.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest(PICK); if (b && !(b as HTMLElement).dataset.quiet) host.sound('confirm'); });
  }
  private device(d: 'keys' | 'pad' | 'mouse'): void { const s = document.documentElement.dataset; if (s.input !== d) s.input = d; }
  private scope(): HTMLElement { return this.host.root.querySelector<HTMLElement>('[role=alertdialog]') ?? this.host.root; }
  private list(): HTMLElement[] { return [...this.scope().querySelectorAll<HTMLElement>(PICK)].filter((e) => e.tabIndex >= 0 && !(e as HTMLButtonElement).disabled && !e.closest('.leaving') && e.getClientRects().length > 0); }

  move(d: Dir): void {
    const all = this.list(), now = document.activeElement as HTMLElement | null; if (!all.length) return;
    if (!now || !all.includes(now)) { (all.find((e) => 'first' in e.dataset) ?? all[0]!).focus(); return; }
    // Going straight back returns to where you came from, even between tiles of different sizes.
    const t = this.trail; if (t && t.to === now && t.dir === BACK[d] && all.includes(t.from)) { this.trail = { from: now, to: t.from, dir: d }; t.from.focus(); this.host.sound('focus'); return; }
    const a = now.getBoundingClientRect(), v = d === 'up' || d === 'down', sign = d === 'down' || d === 'right' ? 1 : -1; let best: HTMLElement | null = null, score = Infinity;
    for (const e of all) {
      if (e === now) continue; const b = e.getBoundingClientRect();
      const along = v ? ((b.top + b.bottom) - (a.top + a.bottom)) / 2 * sign : ((b.left + b.right) - (a.left + a.right)) / 2 * sign; if (along < 4) continue;
      const cross = v ? Math.max(0, a.left - b.right, b.left - a.right) : Math.max(0, a.top - b.bottom, b.top - a.bottom), centre = v ? Math.abs((b.left + b.right) - (a.left + a.right)) / 2 : Math.abs((b.top + b.bottom) - (a.top + a.bottom)) / 2;
      const edge = v ? (sign > 0 ? b.top - a.bottom : a.top - b.bottom) : sign > 0 ? b.left - a.right : a.left - b.right; // Something still beside us is not in this direction.
      const s = along + cross * (v ? 1.4 : 6) + centre * 0.12 + Math.max(0, -edge - 8) * 5; if (s < score) { score = s; best = e; }
    }
    if (best) { this.trail = { from: now, to: best, dir: d }; best.focus(); best.scrollIntoView({ block: 'nearest' }); this.host.sound('focus'); }
  }
  /** Left and right change the value of a slider or a choice before they move the focus. */
  private push(d: Dir): void {
    const at = document.activeElement;
    if (at instanceof HTMLInputElement && at.type === 'range' && (d === 'left' || d === 'right')) { const before = at.value; if (d === 'right') at.stepUp(); else at.stepDown(); if (at.value !== before) at.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const ring = at?.closest('.arc'); if (ring) { const e = new KeyboardEvent('keydown', { code: `Arrow${d[0]!.toUpperCase()}${d.slice(1)}`, bubbles: false, cancelable: true }); ring.dispatchEvent(e); if (e.defaultPrevented) return; }
    if (at?.getAttribute('role') === 'radio' || at?.getAttribute('role') === 'tab') { const e = new KeyboardEvent('keydown', { code: `Arrow${d[0]!.toUpperCase()}${d.slice(1)}`, bubbles: false, cancelable: true }); at.parentElement!.dispatchEvent(e); if (e.defaultPrevented) return; }
    this.move(d);
  }

  /** Reads the pad once a frame. */
  poll(now: number, dt: number): void {
    const p = this.controls.gamepad, on = this.host.active(), x0 = (this.spin.has('KeyE') ? 1 : 0) - (this.spin.has('KeyQ') ? 1 : 0); if (on && x0) this.host.turn(x0 * dt * 1.6, 0);
    if (!p) { this.was.length = 0; this.dir = null; return; }
    const hit = (i: number): boolean => { const v = p.buttons[i]?.pressed ?? false, h = v && !this.was[i]; this.was[i] = v; return h; }, a = hit(0), b = hit(1), l = hit(4), r = hit(5);
    const X = p.axes[0] ?? 0, Y = p.axes[1] ?? 0, btn = (i: number): boolean => p.buttons[i]?.pressed ?? false;
    const d: Dir | null = btn(12) || Y < -0.55 && Math.abs(Y) >= Math.abs(X) ? 'up' : btn(13) || Y > 0.55 && Math.abs(Y) >= Math.abs(X) ? 'down' : btn(14) || X < -0.55 ? 'left' : btn(15) || X > 0.55 ? 'right' : null;
    if (a || b || l || r || d) this.device('pad');
    if (!on) { this.dir = d; this.next = Infinity; return; }
    if (d !== this.dir) { this.dir = d; this.next = now + 380; if (d) this.push(d); } else if (d && now > this.next) { this.next = now + 110; this.push(d); }
    const dead = (v: number): number => (Math.abs(v) < 0.18 ? 0 : v), rx = dead(p.axes[2] ?? 0), ry = dead(p.axes[3] ?? 0); if (rx || ry) this.host.turn(rx * dt * 2.4, ry * dt * 1.2);
    if (l || r) this.host.step(r ? 1 : -1);
    for (const i of [2, 3]) if (hit(i) && !this.host.root.querySelector('[role=alertdialog]')) { this.device('pad'); this.host.quick(SHORT[i]!); return; }
    if (b) this.host.back(); else if (a) { const at = document.activeElement as HTMLElement | null; if (at && this.list().includes(at)) at.click(); else this.move('down'); }
  }
}
