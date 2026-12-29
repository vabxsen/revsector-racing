// Drawings for the driving display and the menus. Glows are drawn once into bitmaps and only copied afterwards.
type Pen = CanvasRenderingContext2D;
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
