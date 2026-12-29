import { DISTRICTS, OPPOSITE, TUNNEL } from '../config/graphics';
import { SCORING } from '../config/scoring';
import { Rng } from '../sim/math';
import { LENGTH, newPose, sampleRoad } from '../sim/road';
import { svg } from './dom';

/** World metres to drawing units, turned so that the long straights run across. The whole loop fits 500 by 230. */
const pose = newPose(), X = (z: number): number => (4900 - z) / 19.6, Y = (x: number): number => (x + 2250) / 19.6;
export function routePoint(s: number, d = 0): { x: number; y: number; turn: number } { sampleRoad(s, d, pose); return { x: X(pose.z), y: Y(pose.x), turn: (pose.heading * 180) / Math.PI + 90 }; }
const trace = (from: number, to: number, d: number, step = 40): string => { const p: string[] = []; for (let s = from; s <= to; s += step) { const { x, y } = routePoint(s, d); p.push(`${x.toFixed(2)},${y.toFixed(2)}`); } return p.join('L'); };
let path = '';
/** The real centreline as one closed path. Its length attribute is in metres, so any stretch can be drawn by distance. */
const course = (): string => (path ||= `M${trace(0, LENGTH - 40, -OPPOSITE / 2)}Z`);
/** Draws a stretch of the route as a dash on the full path. */
export function stretch(e: SVGElement, from: number, to: number): void { e.setAttribute('stroke-dasharray', `0 ${from.toFixed(1)} ${Math.max(0, to - from).toFixed(1)} ${LENGTH * 2}`); }

/** Illustrated map. Every shape comes from the same route data as the 3D world. */
export function atlas(pick: (id: string) => void): { node: SVGElement; show(from: number, to: number, view: number): void } {
  const rng = new Rng(5), side = (from: number, to: number, a: number, b: number, cls: string): SVGElement => svg('path', { class: cls, d: `M${trace(from, to, a, 60)}L${trace(from, to, b, 60).split('L').reverse().join('L')}Z` }), left = (d: number): number => -d - OPPOSITE;
  const land = [side(DISTRICTS.freight - 60, DISTRICTS.span + 60, 1150, left(1150), 'm-shore'), side(DISTRICTS.freight, DISTRICTS.span, 950, left(950), 'm-land'), side(DISTRICTS.approach, DISTRICTS.towers, 900, left(900), 'm-hill'), side(DISTRICTS.towers, DISTRICTS.span, 640, left(640), 'm-city')];
  const blocks: string[] = [], yards: string[] = [], trees: SVGElement[] = [];
  const box = (list: string[], s: number, d: number, l: number, w: number): void => { const c = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([a, b]) => { const p = routePoint(s + a! / 2, d + b! / 2); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }); list.push(`M${c.join('L')}Z`); };
  for (let s = DISTRICTS.towers + 120; s < DISTRICTS.span - 60; s += 185) for (const a of [110, 260, 410, 560]) for (const m of [-1, 1]) if (rng.next() < 0.86) box(blocks, s, m > 0 ? a : left(a), rng.range(90, 160), rng.range(70, 120));
  for (let s = DISTRICTS.freight + 100; s < DISTRICTS.approach - 80; s += 230) for (const a of [120, 300]) for (const m of [-1, 1]) if (rng.next() < 0.8) box(yards, s, m > 0 ? a : left(a), 170, rng.range(70, 130));
  for (let i = 0; i < 150; i++) { const p = routePoint(rng.range(DISTRICTS.approach + 60, DISTRICTS.towers - 60), rng.next() < 0.5 ? rng.range(90, 860) : left(rng.range(90, 860))); trees.push(svg('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: rng.range(1.5, 3.4).toFixed(1), class: 'm-tree' })); }
  const line = (extra: Record<string, string | number>): SVGElement => svg('path', { d: course(), pathLength: LENGTH, fill: 'none', 'stroke-linejoin': 'round', ...extra }), lit = line({ class: 'm-lit', 'stroke-width': 5.5 }), tunnel = line({ class: 'm-tunnel', 'stroke-width': 3 }); stretch(tunnel, TUNNEL.start, TUNNEL.end);
  const you = svg('g', {}, svg('path', { class: 'm-you', d: 'M0 -11L8 8L0 4L-8 8Z' })), flag = (s: number, d: number, text: string, id?: string): SVGElement => { const p = routePoint(s, d), t = svg('text', { x: 0, y: 2.6, 'text-anchor': 'middle' }), w = text.length * 4 + 10; t.textContent = text; const g = svg('g', { class: id ? 'm-pin' : 'm-flag', transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`, ...(id ? { 'data-pin': id } : {}) }, svg('rect', { x: -w / 2 - 2, y: -6.5, width: w + 4, height: 13, rx: 6.5 }), t); if (id) g.addEventListener('click', () => pick(id)); return g; };
  const cables = [20700, 22400].map((s) => { const p = routePoint(s, -OPPOSITE / 2); return svg('path', { class: 'm-cable', d: 'M0 -9V9M-5 -9H5M-5 9H5', transform: `translate(${p.x} ${p.y}) rotate(${p.turn})` }); });
  const node = svg('svg', { viewBox: '-14 -14 528 258', class: 'atlas', preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': 'Map of the highway. Two long straights joined by four wide corners, driven clockwise.' }, svg('rect', { x: -900, y: -900, width: 2600, height: 2200, class: 'm-water' }),
    ...land, svg('path', { d: yards.join(''), class: 'm-yard' }), svg('path', { d: blocks.join(''), class: 'm-block' }), ...trees, line({ class: 'm-edge', 'stroke-width': 8 }), line({ class: 'm-road', 'stroke-width': 5 }), lit, line({ class: 'm-dash', 'stroke-width': 0.7 }), tunnel, ...cables,
    flag(0, -330, 'Sprint start'), flag(SCORING.sprint, -330, 'Sprint finish'), flag(1900, 430, 'Saltmere Viaduct', 'viaduct'), flag(5600, 430, 'Ironhythe Docks', 'docks'), flag(9800, 600, 'Cutter Hill', 'tunnel'), flag(15200, 430, 'Lantern Row', 'towers'), flag(21600, 520, 'North Span', 'span'), you);
  return { node, show(from, to, view) { stretch(lit, from, to); const p = routePoint(view); you.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.turn.toFixed(1)})`); } };
}
