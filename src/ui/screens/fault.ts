import { el } from '../dom';
import { icon } from '../icons';
import { wordmark } from './shared';

/** Full-screen error with what to try next. */
export function fault(title: string, body: string, steps: string[]): HTMLElement {
  return el('main', { class: 'page fault', role: 'alert' }, wordmark(), el('div', {}, el('h1', {}, icon('warn') as unknown as Node, title), el('p', {}, body), el('ul', {}, ...steps.map((s) => el('li', {}, s))), el('button', { class: 'go', type: 'button', 'data-first': true, click: () => location.reload() }, 'Try again')));
}
/** Loading screen. A light bar fills from its middle with every finished step. When all is ready it flares and the dark splits along it, onto the car. */
export class Loading {
  private readonly text = el('p', { role: 'status' }, 'Starting'); private readonly bars = [el('i'), el('i')] as const; private done = 0;
  readonly root = el('div', { class: 'loading' }, el('div', { class: 'half top' }), el('div', { class: 'half low' }), el('div', { class: 'boot' }, wordmark(), el('div', { class: 'beam' }, el('span', {}, this.bars[0]), el('span', {}, this.bars[1])), this.text));
  constructor(private readonly total: number) { this.fill(); }
  private fill(): void { const left = (1 - this.done / this.total) * 100; this.bars[0].style.transform = `translateX(${left}%)`; this.bars[1].style.transform = `translateX(${-left}%)`; }
  async step<T>(label: string, job: Promise<T>): Promise<T> { this.text.textContent = label; const r = await job; this.done++; this.fill(); return r; }
  /** Opens onto the scene. It never holds anything up: the page below already answers, and any key or click ends it. */
  open(calm: boolean): void {
    if (calm) { this.root.remove(); return; } const off = new AbortController(), end = (): void => { off.abort(); clearTimeout(timer); this.root.remove(); }, timer = setTimeout(end, 1500);
    this.root.classList.add('open'); for (const e of ['keydown', 'pointerdown']) addEventListener(e, end, { signal: off.signal, capture: true });
  }
}
