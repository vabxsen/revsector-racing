type Attrs = Record<string, string | boolean | ((e: Event) => void)>;
/** Tiny element builder. Text is always set as text, never parsed as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (typeof v === 'function') e.addEventListener(k, v); else if (typeof v === 'boolean') { if (v) e.setAttribute(k, ''); } else if (k === 'class') e.className = v; else e.setAttribute(k, v); }
  e.append(...children.filter((c) => c !== '')); return e;
}
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number>, ...children: SVGElement[]): SVGElement { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); e.append(...children); return e; }
export const clock = (t: number): string => { const cs = Math.round(t * 100); return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`; };
export const points = (n: number): string => Math.round(n).toLocaleString('en-GB');
/** Eases new contents in after a change inside a page. */
export function easeIn(n: HTMLElement, x = '.9rem'): void { if (!document.documentElement.classList.contains('calm')) n.animate([{ opacity: 0, translate: `${x} 0` }, { opacity: 1, translate: '0 0' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.25,1)' }); }
export type Units = 'kmh' | 'mph';
export const unitName = (u: Units): string => (u === 'mph' ? 'mph' : 'km/h');
export const inUnits = (kmh: number, u: Units): number => Math.round(u === 'mph' ? kmh / 1.609344 : kmh);
export const km = (metres: number): string => `${(metres / 1000).toFixed(1).replace(/\.0$/, '')} km`;
