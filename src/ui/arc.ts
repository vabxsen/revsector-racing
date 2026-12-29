import { el } from './dom';
import { Sheet, type Frame } from './sheet';

export interface ArcItem { /** Name of the button. */ id: string; /** What is written, when that is shorter. */ text?: string; /** One short line about it. */ what: string; /** The main choices are larger and stand first. */ big?: boolean; open(): void; }
/** Sizes in units of a 1920 by 1080 screen, around the middle of the car's front wheel. The camera's RING puts the wheel there. */
const LAMP = 742, TEXT = 782, CELL = 94 / 65, BAND = 15, /** Half the arc in degrees. It runs off the top and the bottom of the screen. */ END = 84, /** Cells that burn white beside the chosen name. */ WHITE = 6;
const BIG = 134, SMALL = 100, GAP = 22, TOP = -486;
const BOX: Frame = { x: -790, y: -800, w: 760, h: 1600 }, rad = Math.PI / 180;

/** A plain list that stands still beside a lit arc. Everything is in sight, one click or one Enter opens it, and the white part of the lamp slides to the chosen name. */
export class ArcMenu {
  readonly node: HTMLElement;
  private readonly lamp = new Sheet('arc-lamp', BOX, () => this.light()); private art: HTMLCanvasElement[] = []; private readonly buttons: HTMLButtonElement[]; private readonly angles: number[] = [];
  private index = 0; /** Where the white cells are and how fast they move, degrees up from the middle. */ private pos = 0; private speed = 0; private frame = 0; private last = 0;
  constructor(label: string, private readonly items: readonly ArcItem[], at: string, private readonly o: { calm(): boolean; tick(): void; roll?(angle: number): void; moved?(id: string): void }) {
    let y = TOP; const rows = items.map((i, k) => { const h = i.big ? BIG : SMALL; if (k && items[k - 1]!.big && !i.big) y += GAP; const mid = y + h / 2; y += h; return { mid, h }; });
    this.buttons = items.map((item, k) => {
      const { mid, h } = rows[k]!, low = Math.abs(mid) + h * 0.5, x = Math.sqrt(TEXT ** 2 - low ** 2); this.angles.push(-Math.asin(mid / LAMP) / rad);
      const b = el('button', { type: 'button', 'data-id': item.id, 'aria-label': item.id, 'aria-describedby': `arc-${k}`, class: item.big ? 'big-item' : '', style: `--x:${(-x).toFixed(1)};--y:${mid.toFixed(1)};--i:${k}`, click: () => { this.choose(k, false); item.open(); } }, el('span', {}, item.text ?? item.id), el('small', { id: `arc-${k}` }, item.what));
      b.addEventListener('focus', () => this.choose(k, false)); b.addEventListener('pointermove', () => { if (k !== this.index) { this.choose(k, true); o.tick(); } }); return b;
    });
    this.node = el('div', { class: 'arc', role: 'group', 'aria-label': label, keydown: (e) => { const by = { ArrowDown: 1, ArrowUp: -1 }[(e as KeyboardEvent).code]; if (by && this.node.contains(document.activeElement)) { e.preventDefault(); this.step(by); } } }, this.lamp.canvas, ...this.buttons);
    this.index = Math.max(0, items.findIndex((i) => i.id === at)); this.pos = this.angles[this.index]!; this.mark();
  }
  /** One name on, from the last to the first and back. */
  step(by: number): void { const n = this.items.length; this.choose((this.index + by + n) % n, true); this.o.tick(); }
  /** One name per notch of the mouse wheel. */
  private wheelAt = 0; private wheelSum = 0;
  scroll(e: WheelEvent): void { const now = e.timeStamp; if (now - this.wheelAt > 260) this.wheelSum = 0; this.wheelSum += e.deltaY * (e.deltaMode ? 34 : 1); if (Math.abs(this.wheelSum) < 40 || now - this.wheelAt < 70) { if (Math.abs(this.wheelSum) < 40) this.wheelAt = now; return; } this.wheelAt = now; this.step(Math.sign(this.wheelSum)); this.wheelSum = 0; }
  stop(): void { cancelAnimationFrame(this.frame); this.frame = 0; this.pos = this.angles[this.index]!; this.speed = 0; this.lights(); }

  private choose(k: number, focus: boolean): void {
    if (focus) this.buttons[k]!.focus({ preventScroll: true }); if (k === this.index) return; this.index = k; this.mark();
    if (this.o.calm()) this.stop(); else if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.run); }
  }
  private mark(): void { this.buttons.forEach((b, k) => { const on = k === this.index; b.toggleAttribute('data-first', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); this.o.moved?.(this.items[this.index]!.id); }
  /** The movement is solved exactly, so it takes the same time at any frame rate. */
  private readonly run = (now: number): void => {
    const goal = this.angles[this.index]!, dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000)), w = 19, x = this.pos - goal, a = this.speed + w * x, e = Math.exp(-w * dt); this.last = now; this.pos = goal + (x + a * dt) * e; this.speed = (this.speed - w * a * dt) * e;
    if (Math.abs(this.pos - goal) < 0.02 && Math.abs(this.speed) < 0.3) { this.stop(); return; } this.lights(); this.frame = requestAnimationFrame(this.run);
  };
  /** The parts of the lamp that never move: the smoked lens, its red cells and their glow. */
  private light(): void {
    const s = this.lamp, arc = (g: CanvasRenderingContext2D, from: number, to: number, w: number, color: string): void => { g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.arc(0, 0, LAMP, (180 - to) * rad, (180 - from) * rad); g.stroke(); }, mid = (WHITE / 2) * CELL, patch: Frame = { x: -LAMP - 70, y: -110, w: 140, h: 220 };
    this.art = [s.still(BOX, (g) => {
      const px = g.getTransform().a; g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 20 * px; arc(g, -END, END, BAND + 10, 'rgba(16,5,8,.88)'); g.restore(); g.save(); g.shadowColor = '#ff2a1c'; g.shadowBlur = 26 * px; arc(g, -END, END, BAND - 3, 'rgba(255,42,28,.55)'); g.restore(); arc(g, -END, END, BAND + 6, 'rgba(30,6,8,.72)');
      for (let a = -CELL * Math.ceil(END / CELL); a < END; a += CELL) { const edge = 1 - Math.abs(a) / 110; arc(g, a + 0.11, a + CELL - 0.11, BAND, `rgb(255 ${Math.round(40 + 14 * edge)} ${Math.round(28 + 12 * edge)} / ${(0.35 + 0.65 * edge).toFixed(3)})`); }
    }), s.still(patch, (g) => { const px = g.getTransform().a; g.save(); g.shadowColor = '#ff9a86'; g.shadowBlur = 30 * px; arc(g, -mid, mid, BAND + 1, '#ffd9d0'); g.restore(); for (let i = 0; i < WHITE; i++) arc(g, -mid + i * CELL + 0.11, -mid + (i + 1) * CELL - 0.11, BAND, '#fff'); })]; this.lights();
  }
  private lights(): void {
    if (!this.art[0]) return; const g = this.lamp.begin(); this.lamp.put(this.art[0], BOX); g.save(); g.rotate(this.pos * rad); g.drawImage(this.art[1]!, -LAMP - 70, -110, 140, 220); g.restore();
    this.o.roll?.(this.pos * rad * 1.15);
  }
}
