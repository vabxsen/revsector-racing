import type { DriveSpec } from '../config/cars';
import { Sheet, clamp01, mix, type Frame } from './sheet';

type Pen = CanvasRenderingContext2D;
/** The cluster in its own drawing units. The rev scale is part of a very large circle: it climbs from the lower left and levels out on the right. */
const BOX: Frame = { x: 0, y: 0, w: 640, h: 300 }, CX = 446, CY = 640, R = 556, FROM = -41, TO = 15.5, rad = Math.PI / 180, PEDAL = { x: 70, y: 273, w: 90, h: 7, gap: 10 };
const WHITE = '#fff7f4', RED = '#ff3b2c';

/** Rev counter, panel and pedal bars. Everything that glows is drawn once, and each frame only copies what is lit. */
export class Tacho {
  private readonly sheet = new Sheet('tacho', BOX, () => this.redraw()); private art: HTMLCanvasElement[] = []; private spec: DriveSpec | null = null; private solid = false; private shown = '';
  get canvas(): HTMLCanvasElement { return this.sheet.canvas; }
  set(spec: DriveSpec): void { if (spec !== this.spec) { this.spec = spec; this.redraw(); } }
  /** A darker panel for easier reading. */
  plain(on: boolean): void { if (on !== this.solid) { this.solid = on; this.redraw(); } }
  private get full(): number { return Math.ceil(this.spec!.limiterRpm / 1000) * 1000; }

  /** Lights the scale up to the revs. `shift` turns all of it red. */
  draw(rpm: number, throttle: number, brake: number, shift: boolean): void {
    if (!this.art.length || !this.spec) return; const rev = Math.round(clamp01(rpm / this.full) * 400), t = Math.round(throttle * 40), b = Math.round(brake * 40), key = `${rev} ${t} ${b} ${shift}`; if (key === this.shown) return; this.shown = key;
    const s = this.sheet, g = s.begin(), a = this.angle(rev / 400); s.put(this.art[0]!, BOX);
    if (rev > 1) { g.save(); g.beginPath(); g.moveTo(CX, CY); g.arc(CX, CY, R + 60, (FROM - 91.5) * rad, (a - 90 + 0.12) * rad); g.closePath(); g.clip(); s.put(this.art[shift ? 2 : 1]!, BOX); g.restore(); }
    g.save(); g.translate(CX, CY); g.rotate(a * rad); g.drawImage(this.art[3]!, -20, -R - 26, 40, 84); g.restore();
    const { x, y, w, h, gap } = PEDAL; if (b) { g.fillStyle = RED; g.beginPath(); g.roundRect(x + w * (1 - b / 40), y, (w * b) / 40, h, h / 2); g.fill(); } if (t) { g.fillStyle = WHITE; g.beginPath(); g.roundRect(x + w + gap, y, (w * t) / 40, h, h / 2); g.fill(); }
  }
  private angle(v: number): number { return mix(FROM, TO, v); }
  private redraw(): void {
    if (!this.spec || !this.sheet.scale) return; const s = this.sheet, full = this.full, red = this.spec.redline / full, count = full / 100, at = (deg: number, r: number): [number, number] => [CX + Math.sin(deg * rad) * r, CY - Math.cos(deg * rad) * r];
    const tick = (g: Pen, i: number): void => { const major = i % 10 === 0, half = i % 5 === 0, a = this.angle(i / count), v = i / count, grow = mix(0.62, 1, v), inner = R - (major ? 34 : half ? 25 : 19) * grow, w = (major ? 4 : 2.7) * mix(0.8, 1.1, v), [x0, y0] = at(a, R - 5), [x1, y1] = at(a, inner); g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const rim = (g: Pen, from: number, to: number, w: number, r = R): void => { g.lineWidth = w; g.beginPath(); g.arc(CX, CY, r, (this.angle(from) - 90) * rad, (this.angle(to) - 90) * rad); g.stroke(); };
    const lit = (all: boolean) => (g: Pen): void => {
      const px = g.getTransform().a; g.lineCap = 'round';
      for (const glow of [true, false]) { g.save(); if (glow) { g.shadowBlur = (all ? 18 : 11) * px; g.shadowColor = all ? '#ff2a1c' : 'rgba(255,214,204,.75)'; } for (let i = 0; i <= count; i++) { const hot = all || i / count >= red - 1e-6; g.strokeStyle = hot ? (all ? '#ff5a46' : RED) : WHITE; if (glow && hot) g.shadowColor = '#ff2a1c'; tick(g, i); } g.strokeStyle = all ? '#ff5a46' : WHITE; rim(g, 0, all ? 1 : red, 3.4); if (!all) { g.strokeStyle = RED; rim(g, red, 1, 5); } g.restore(); }
    };
    this.art = [s.still(BOX, (g) => {
      // Smoked glass, cut along the scale: high on the right and running out to a point on the left.
      const px = g.getTransform().a, top = R + 27, [lx, ly] = at(FROM - 1, top), panel = new Path2D(); panel.moveTo(lx, ly); panel.arc(CX, CY, top, (FROM - 91) * rad, (TO - 88.6) * rad); panel.quadraticCurveTo(629, 86, 627, 112); panel.lineTo(610, 266); panel.quadraticCurveTo(607, 292, 582, 292); panel.lineTo(66, 292); panel.quadraticCurveTo(28, 292, 34, 260); panel.quadraticCurveTo(38, 224, lx, ly); panel.closePath();
      const fill = g.createLinearGradient(40, 0, 620, 0), k = this.solid ? 1 : 0; fill.addColorStop(0, `rgba(12,6,9,${mix(0.5, 1, k)})`); fill.addColorStop(0.45, `rgba(14,7,10,${mix(0.72, 1, k)})`); fill.addColorStop(1, `rgba(10,5,8,${mix(0.84, 1, k)})`);
      g.save(); g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = 16 * px; g.fillStyle = fill; g.fill(panel); g.restore();
      g.save(); g.clip(panel); const sheen = g.createLinearGradient(0, 60, 0, 230); sheen.addColorStop(0, 'rgba(255,236,230,.13)'); sheen.addColorStop(1, 'rgba(255,236,230,0)'); g.fillStyle = sheen; g.fillRect(0, 0, 640, 300); const warm = g.createRadialGradient(600, 300, 10, 600, 300, 260); warm.addColorStop(0, 'rgba(170,24,20,.34)'); warm.addColorStop(1, 'rgba(170,24,20,0)'); g.fillStyle = warm; g.fillRect(0, 0, 640, 300); g.restore();
      const edge = g.createLinearGradient(40, 0, 620, 0); edge.addColorStop(0, 'rgba(255,226,220,.1)'); edge.addColorStop(1, 'rgba(255,226,220,.34)'); g.strokeStyle = edge; g.lineWidth = 1.4; g.stroke(panel);
      g.lineCap = 'round'; for (let i = 0; i <= count; i++) { g.strokeStyle = i / count >= red - 1e-6 ? 'rgba(255,70,54,.62)' : i % 10 ? 'rgba(255,240,236,.26)' : 'rgba(255,240,236,.5)'; tick(g, i); } g.strokeStyle = 'rgba(255,240,236,.3)'; rim(g, 0, red, 2.4); g.strokeStyle = 'rgba(255,70,54,.85)'; rim(g, red, 1, 5);
      g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i <= full / 1000; i++) { const v = (i * 1000) / full, a = this.angle(v), size = mix(13, 20, v), [x, y] = at(a, R - 34 * mix(0.62, 1, v) - size * 0.86); g.fillStyle = v >= red - 1e-6 ? '#ff8472' : 'rgba(255,244,240,.86)'; g.font = `italic 800 ${size}px Archivo, sans-serif`; g.fillText(String(i), x, y); }
      const { x, y, w, h, gap } = PEDAL; g.fillStyle = 'rgba(255,226,220,.17)'; for (const at of [x, x + w + gap]) { g.beginPath(); g.roundRect(at, y, w, h, h / 2); g.fill(); }
    }), s.still(BOX, lit(false)), s.still(BOX, lit(true)), s.still({ x: -20, y: -26, w: 40, h: 84 }, (g) => { const px = g.getTransform().a; g.lineCap = 'round'; g.shadowColor = '#ff2a1c'; g.shadowBlur = 12 * px; g.strokeStyle = RED; g.lineWidth = 5.5; g.beginPath(); g.moveTo(0, -9); g.lineTo(0, 37); g.stroke(); g.shadowBlur = 0; g.strokeStyle = '#ffe6df'; g.lineWidth = 2; g.stroke(); })]; this.shown = '';
  }
}
