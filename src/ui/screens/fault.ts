import { el } from '../dom';
import { icon } from '../icons';
import { wordmark } from './shared';

/** Full-screen error with what to try next. */
export function fault(title: string, body: string, steps: string[]): HTMLElement {
  return el('main', { class: 'page fault', role: 'alert' }, wordmark(), el('div', {}, el('h1', {}, icon('warn') as unknown as Node, title), el('p', {}, body), el('ul', {}, ...steps.map((s) => el('li', {}, s))), el('button', { class: 'go', type: 'button', 'data-first': true, click: () => location.reload() }, 'Try again')));
}
/** Loading screen that counts finished steps, nothing else. */
export class Loading {
  private readonly text = el('p', { role: 'status' }, 'Starting'); private readonly bar = el('i'); private done = 0;
  readonly root = el('div', { class: 'page loading' }, wordmark(), el('div', {}, this.text, el('div', { class: 'steps' }, this.bar)));
  constructor(private readonly total: number) { this.bar.style.transform = 'translateX(-100%)'; }
  async step<T>(label: string, job: Promise<T>): Promise<T> { this.text.textContent = label; const r = await job; this.done++; this.bar.style.transform = `translateX(${(this.done / this.total - 1) * 100}%)`; return r; }
}
