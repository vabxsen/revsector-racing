// The driving display's own look: light bars shaped like a tail lamp. Glows are drawn once into bitmaps and only copied while driving.
type Pen = CanvasRenderingContext2D;
interface Point { x: number; y: number; nx: number; ny: number; }
export interface Frame { readonly x: number; readonly y: number; readonly w: number; readonly h: number; }
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** A canvas that keeps its own drawing units and always matches the screen's pixels. `redo` runs whenever those pixels change. */
export class Sheet {
  readonly canvas = document.createElement('canvas'); readonly pen = this.canvas.getContext('2d')!; scale = 0;
  constructor(name: string, readonly frame: Frame, private readonly redo: () => void) {
    this.canvas.className = name; this.canvas.setAttribute('aria-hidden', 'true');
    new ResizeObserver(() => { const s = (this.canvas.clientWidth * devicePixelRatio) / frame.w; if (s > 0 && Math.abs(s - this.scale) > 1e-3) { this.scale = s; this.canvas.width = Math.round(frame.w * s); this.canvas.height = Math.round(frame.h * s); this.redo(); } }).observe(this.canvas);
  }
  /** Starts a frame: empty, in drawing units. */
  begin(): Pen { const g = this.pen, f = this.frame, s = this.scale; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, this.canvas.width, this.canvas.height); g.setTransform(s, 0, 0, s, -f.x * s, -f.y * s); return g; }
  /** Draws something once, to be copied later with `put`. */
  still(f: Frame, draw: (g: Pen) => void): HTMLCanvasElement { const c = document.createElement('canvas'), g = c.getContext('2d')!, s = this.scale; c.width = Math.max(1, Math.ceil(f.w * s)); c.height = Math.max(1, Math.ceil(f.h * s)); g.setTransform(s, 0, 0, s, -f.x * s, -f.y * s); draw(g); return c; }
  put(c: HTMLCanvasElement, f: Frame): void { this.pen.drawImage(c, f.x, f.y, f.w, f.h); }
}

/** Runs level, turns up and leans out. dir 1 turns up on the right, -1 on the left. */
export function lampPath(dir: 1 | -1, corner: number, bottom: number, run: number, rise: number, r: number, lean: number): Point[] {
  const pts: Point[] = [], step = 2, put = (x: number, y: number, tx: number, ty: number): void => { pts.push({ x, y, nx: ty * dir, ny: -tx * dir }); };
  for (let t = 0; t < run - r; t += step) put(corner - dir * (run - t), bottom, dir, 0);
  const turn = Math.PI / 2 - lean, ox = corner - dir * r, oy = bottom - r; for (let a = 0; a < turn; a += step / r) put(ox + dir * Math.sin(a) * r, oy + Math.cos(a) * r, dir * Math.cos(a), -Math.sin(a));
  const tx = dir * Math.cos(turn), ty = -Math.sin(turn), ex = ox + dir * Math.sin(turn) * r, ey = oy + Math.cos(turn) * r; for (let t = 0; t < rise; t += step) put(ex + tx * t, ey + ty * t, tx, ty); return pts;
}
/** A band along the path between two of its points. `half` gives half its width. */
function band(pts: Point[], from: number, to: number, half: (t: number) => number): Path2D {
  const P = new Path2D(), n = pts.length; for (let k = from; k <= to; k++) { const p = pts[k]!, h = half(k / n); P[k === from ? 'moveTo' : 'lineTo'](p.x + p.nx * h, p.y + p.ny * h); } for (let k = to; k >= from; k--) { const p = pts[k]!, h = half(k / n); P.lineTo(p.x - p.nx * h, p.y - p.ny * h); } P.closePath(); return P;
}
export interface Lamp { readonly pts: Point[]; readonly cells: number; readonly from: number; readonly to: number; /** Where the red zone starts, 0 to 1. */ hot: number; readonly tone: (t: number) => string; }
const width = (l: Lamp, t: number): number => mix(l.from, l.to, t ** 1.25);
const cell = (l: Lamp, i: number, inset = 0): Path2D => { const n = l.pts.length - 1; return band(l.pts, Math.floor((i / l.cells) * n) + 2, Math.floor(((i + 1) / l.cells) * n) - 1, (t) => width(l, t) / 2 - inset); };
/** The smoked lens with every cell dark. */
export function lampOff(g: Pen, l: Lamp): void {
  const lens = band(l.pts, 0, l.pts.length - 1, (t) => width(l, t) / 2 + 5); g.lineJoin = 'round'; g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 16 * g.getTransform().a; g.fillStyle = 'rgba(16,5,8,.88)'; g.fill(lens); g.restore(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.2)'; g.stroke(lens);
  for (let i = 0; i < l.cells; i++) { g.fillStyle = i / l.cells >= l.hot ? 'rgba(255,255,255,.26)' : 'rgba(255,60,50,.17)'; g.fill(cell(l, i)); }
}
/** Every cell burning: red, or white when it has something to say. */
export function lampOn(g: Pen, l: Lamp, white: boolean): void {
  const all = new Path2D(); for (let i = 0; i < l.cells; i++) all.addPath(cell(l, i)); g.save(); g.fillStyle = g.shadowColor = white ? '#ffd9d0' : '#ff2a1c'; g.shadowBlur = 16 * g.getTransform().a; g.fill(all); g.restore();
  for (let i = 0; i < l.cells; i++) { const t = i / l.cells; g.fillStyle = white ? '#fff' : l.tone(t); g.fill(cell(l, i)); if (white) continue; g.globalAlpha = mix(0.35, 0.85, t); g.fillStyle = '#ffd2c2'; g.fill(cell(l, i, width(l, t) * 0.36)); g.globalAlpha = 1; }
}
/** Limits drawing to the first part of the lamp, glow included. */
export function lampClip(g: Pen, l: Lamp, value: number): void { const to = Math.round(clamp01(value) * (l.pts.length - 1)); g.clip(band(l.pts, 0, Math.max(1, to), () => 34)); }

export interface Paint { body: string; glass: string; lamp: string; }
/** A car seen from above, standing on 0,0 and facing up. w and l are its size. */
export function topCar(g: Pen, w: number, l: number, c: Paint, heavy = false, signal = 0): void {
  const px = g.getTransform().a; for (const [q, o] of [[0.2, 0.16], [0.1, 0.3]] as const) { g.fillStyle = `rgba(0,0,0,${o})`; g.beginPath(); g.roundRect(-w * (0.5 + q), -l / 2 - w * (q - 0.1), w * (1 + 2 * q), l + w * q * 2, w * 0.5); g.fill(); }
  const shell = new Path2D(); shell.roundRect(-w / 2, -l / 2, w, l, [w * 0.42, w * 0.42, w * 0.28, w * 0.28]); g.fillStyle = c.body; g.fill(shell);
  if (heavy) { g.fillStyle = 'rgba(0,0,0,.16)'; for (let k = -1; k < 4; k++) g.fillRect(-w * 0.4, -l * 0.2 + k * l * 0.16, w * 0.8, l * 0.02); g.fillStyle = c.glass; g.beginPath(); g.roundRect(-w * 0.38, -l * 0.43, w * 0.76, l * 0.09, w * 0.12); g.fill(); }
  else {
    const h = g.createLinearGradient(-w / 2, 0, w / 2, 0); h.addColorStop(0, 'rgba(0,0,0,.28)'); h.addColorStop(0.25, 'rgba(255,255,255,.1)'); h.addColorStop(0.75, 'rgba(255,255,255,.1)'); h.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = h; g.fill(shell);
    g.fillStyle = c.glass; g.beginPath(); g.moveTo(-w * 0.39, -l * 0.13); g.quadraticCurveTo(0, -l * 0.29, w * 0.39, -l * 0.13); g.lineTo(w * 0.3, -l * 0.02); g.quadraticCurveTo(0, -l * 0.09, -w * 0.3, -l * 0.02); g.fill(); g.beginPath(); g.moveTo(-w * 0.3, l * 0.23); g.quadraticCurveTo(0, l * 0.27, w * 0.3, l * 0.23); g.lineTo(w * 0.37, l * 0.34); g.quadraticCurveTo(0, l * 0.4, -w * 0.37, l * 0.34); g.fill();
  }
  g.fillStyle = c.lamp; for (const k of [-1, 1]) { g.beginPath(); g.roundRect(k * w * 0.33 - w * 0.13, l / 2 - w * 0.17, w * 0.26, w * 0.13, w * 0.05); g.fill(); }
  if (signal) { g.save(); g.fillStyle = g.shadowColor = '#ffb020'; g.shadowBlur = w * 0.9 * px; for (const k of [-1, 1]) { g.beginPath(); g.arc(signal * w * 0.46, k * l * 0.4, w * 0.17, 0, 7); g.fill(); } g.restore(); }
}
