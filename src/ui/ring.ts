import { el } from './dom';
import { Sheet, type Frame } from './tailLight';

export interface RingItem { /** Name of the button. */ id: string; /** What the ring shows, when that is shorter. */ text?: string; /** One bold line about it. */ fact: string; what: string; /** Word on the red button. */ act?: string; open(): void; }
/** Sizes in units of a 1920 by 1080 screen, around the middle of the wheel. The camera's RING puts the wheel there. */
const LAMP = 742, TEXT = 786, CELL = 94 / 65, STEP = CELL * 7, GEAR = 0.72, WHITE = 5, BAND = 15, /** Half the arc in degrees. It runs off the top and the bottom of the screen. */ END = 84;
const BOX: Frame = { x: -790, y: -800, w: 760, h: 1600 }, rad = Math.PI / 180;

/** The names stand around the car's front wheel and turn with it. The one in the middle is chosen. */
export class Ring {
  readonly say = el('div', { class: 'say' }); readonly node: HTMLElement;
  private readonly lamp = new Sheet('ring-lamp', BOX, () => this.light()); private art: HTMLCanvasElement[] = [];
  private items: readonly RingItem[] = []; private buttons: HTMLButtonElement[] = []; private wide: number[] = [];
  /** Where the ring stands, where it is going and how fast it turns, in names. */
  private pos = 0; private goal = 0; private speed = 0; private base = 0; private frame = 0; private last = 0; private wheelAt = 0; private wheelSum = 0;
  constructor(label: string, private readonly o: { calm(): boolean; tick(): void; roll?(angle: number): void; moved?(id: string): void }) {
    this.node = el('div', { class: 'ring', role: 'group', 'aria-label': label, keydown: (e) => { const by = { ArrowDown: 1, ArrowUp: -1 }[(e as KeyboardEvent).code]; if (by) { e.preventDefault(); this.turn(by); } } }, this.lamp.canvas);
  }
  get at(): RingItem { return this.items[this.index]!; }
  private get index(): number { const n = this.items.length; return ((Math.round(this.goal) % n) + n) % n; }

  /** Puts other names on the ring. It swings in from one side. */
  load(items: readonly RingItem[], at?: string, from = 0): void {
    const turned = this.pos + this.base, focus = from !== 0 || this.node.contains(document.activeElement); this.items = items; this.goal = Math.max(0, items.findIndex((i) => i.id === at)); this.pos = this.goal - from * 1.6; this.speed = 0; this.base = turned - this.pos;
    this.buttons = items.map((item, k) => el('button', { type: 'button', 'data-id': item.id, 'aria-label': item.id, click: () => { if (k === this.index) item.open(); else { let by = k - this.index; const n = items.length; if (by > n / 2) by -= n; else if (by < -n / 2) by += n; this.turn(by); } } }, item.text ?? item.id));
    this.node.replaceChildren(this.lamp.canvas, ...this.buttons); this.wide = this.buttons.map((b) => b.offsetWidth / parseFloat(getComputedStyle(b).fontSize)); this.mark(focus); if (from && !this.o.calm()) this.run(); else this.stop();
  }
  turn(by: number): void { this.goal += by; this.o.tick(); this.mark(true); if (this.o.calm()) this.stop(); else this.run(); }
  /** Turns with the mouse wheel, one name per notch. */
  scroll(e: WheelEvent): void { const now = e.timeStamp; if (now - this.wheelAt > 260) this.wheelSum = 0; this.wheelSum += e.deltaY * (e.deltaMode ? 34 : 1); if (Math.abs(this.wheelSum) < 40 || (now - this.wheelAt < 70 && this.wheelSum)) { if (Math.abs(this.wheelSum) < 40) this.wheelAt = now; return; } this.wheelAt = now; this.turn(Math.sign(this.wheelSum)); this.wheelSum = 0; }
  /** Ends any movement at once. */
  stop(): void { cancelAnimationFrame(this.frame); this.frame = 0; this.pos = this.goal; this.speed = 0; this.draw(); }

  /** Rewrites the line below the ring after a change behind it. */
  refresh(items: readonly RingItem[]): void { this.items = items; this.mark(true); }
  private mark(focus: boolean): void {
    const at = this.index, item = this.at;
    this.buttons.forEach((b, k) => { const on = k === at; b.tabIndex = on ? 0 : -1; b.toggleAttribute('data-first', on); if (on) { b.setAttribute('aria-current', 'true'); b.setAttribute('aria-describedby', 'ring-say'); delete b.dataset.quiet; } else { b.removeAttribute('aria-current'); b.removeAttribute('aria-describedby'); b.dataset.quiet = '1'; } });
    this.say.replaceChildren(el('div', { id: 'ring-say' }, item.fact ? el('strong', {}, item.fact) : '', el('p', {}, item.what)), el('button', { class: 'go pill', type: 'button', tabindex: '-1', pointerdown: (e) => e.preventDefault(), click: () => this.at.open() }, el('kbd', { class: 'k' }, 'Enter'), el('kbd', { class: 'p' }, 'A'), el('span', {}, item.act ?? 'Open')));
    if (focus) this.buttons[at]!.focus({ preventScroll: true }); this.o.moved?.(item.id);
  }
  private run(): void { if (this.frame) return; this.last = performance.now(); this.draw(); this.frame = requestAnimationFrame(this.step); }
  /** The movement is solved exactly, so it takes the same time at any frame rate. */
  private readonly step = (now: number): void => {
    const dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000)), w = 15, x = this.pos - this.goal, a = this.speed + w * x, e = Math.exp(-w * dt); this.last = now; this.pos = this.goal + (x + a * dt) * e; this.speed = (this.speed - w * a * dt) * e;
    if (Math.abs(this.pos - this.goal) < 6e-4 && Math.abs(this.speed) < 0.02) { this.stop(); return; } this.draw(); this.frame = requestAnimationFrame(this.step);
  };
  private draw(): void {
    const n = this.items.length;
    this.buttons.forEach((b, k) => {
      let o = (((k - this.pos) % n) + n) % n; if (o > n / 2) o -= n; const far = Math.abs(o), a = o * STEP * rad, w = this.wide[k]!, big = Math.min(1.62, 5.75 / w), small = Math.min(0.6, 2.5 / w) - Math.min(2, far) * 0.02, t = Math.min(1, far), s = big + (small - big) * t * (2 - t), show = Math.max(0, Math.min(1, (2.45 - far) * 3));
      b.style.transform = `translate(${(-Math.cos(a) * TEXT) / 100}em, ${(Math.sin(a) * TEXT) / 100}em) translate(-100%, -50%) rotate(${-o * STEP}deg) skewX(-7deg) scale(${s})`; b.style.opacity = String(show); b.style.pointerEvents = show > 0.5 ? '' : 'none'; b.style.color = `rgb(${Math.round(255 - 15 * t)}, ${Math.round(255 - 39 * t)}, ${Math.round(255 - 45 * t)})`;
    });
    this.o.roll?.((this.pos + this.base) * GEAR); this.lights();
  }
  /** The parts of the lamp that never move: the smoked lens and the glow. */
  private light(): void {
    const s = this.lamp, arc = (g: CanvasRenderingContext2D, from: number, to: number, w: number, color: string): void => { g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.arc(0, 0, LAMP, (180 - to) * rad, (180 - from) * rad); g.stroke(); }, mid = (WHITE / 2) * CELL;
    this.art = [s.still(BOX, (g) => {
      const px = g.getTransform().a; g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 20 * px; arc(g, -END, END, BAND + 10, 'rgba(16,5,8,.88)'); g.restore(); g.save(); g.shadowColor = '#ff2a1c'; g.shadowBlur = 26 * px; arc(g, -END, END, BAND - 3, 'rgba(255,42,28,.55)'); g.shadowColor = '#ffb8a8'; arc(g, -mid, mid, BAND, 'rgba(255,190,176,.9)'); g.restore(); arc(g, -END, END, BAND + 6, 'rgba(30,6,8,.72)');
    })]; this.lights();
  }
  /** The cells turn with the ring behind a white window that stays where the chosen name is. */
  private lights(): void {
    if (!this.art[0]) return; const g = this.lamp.begin(); this.lamp.put(this.art[0], BOX);
    const first = (((-this.pos * STEP) % CELL) + CELL) % CELL, mid = (WHITE / 2) * CELL; g.lineWidth = BAND;
    for (let a = -CELL * Math.ceil(END / CELL) + first; a < END; a += CELL) {
      const lo = a + 0.11, hi = a + CELL - 0.11, c = (lo + hi) / 2, white = Math.max(0, Math.min(1, (mid - Math.abs(c)) / 0.5 + 0.5)), edge = 1 - Math.abs(c) / 110;
      g.strokeStyle = white > 0.98 ? '#fff' : `rgb(255 ${Math.round(40 + 14 * edge + 200 * white)} ${Math.round(28 + 12 * edge + 210 * white)} / ${(0.35 + 0.65 * edge).toFixed(3)})`; g.beginPath(); g.arc(0, 0, LAMP, (180 - hi) * rad, (180 - lo) * rad); g.stroke();
    }
  }
}
