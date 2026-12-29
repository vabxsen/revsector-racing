import type { Game } from '../sim/game';
import { neutralInput } from '../sim/input';
import type { View } from '../render/view';
import { DT } from '../sim/loop';
import { GAME } from '../config/game';
import { button } from '../ui/controls';
import { el } from '../ui/dom';

/** Five 12-second runs, one per district, so the minute covers the whole route. */
const STOPS = [['viaduct', 500], ['tunnel', 1750], ['freight', 3900], ['towers', 6100], ['span', 7900]] as const;
const WARM = 5, LEG = 12, SETTLE = 0.6, SPEED = 170 / 3.6;
export interface BenchmarkReport { game: string; when: string; browser: string; gpu: string; preset: string; output: string; seconds: number; frames: number; fps: number; frameMs: Record<string, number>; scriptMs: Record<string, number>; worstLeg: string; legs: Record<string, { fps: number; p99: number; draws: number; triangles: number }>; droppedSimSeconds: number; }
const stats = (list: number[]): Record<string, number> => { const f = [...list].sort((a, b) => a - b), at = (p: number): number => +(f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0).toFixed(2); return { mean: +(list.reduce((a, b) => a + b, 0) / Math.max(1, list.length)).toFixed(2), p50: at(0.5), p95: at(0.95), p99: at(0.99), p999: at(0.999), max: at(1) }; };

/** Seeded, driven by the autopilot at a fixed render scale. Scores are never recorded. */
export class Benchmark {
  readonly input = neutralInput(); active = false; report: BenchmarkReport | null = null;
  private t = 0; private leg = -1; private readonly dt: number[] = []; private readonly cpu: number[] = []; private readonly byLeg: { ms: number[]; draws: number; tris: number }[] = []; private dropped = 0;
  constructor(private readonly game: Game, private readonly view: View, private readonly done: (r: BenchmarkReport) => void) {}
  start(dropped: number): void { this.active = true; this.t = -WARM; this.leg = -1; this.dt.length = this.cpu.length = this.byLeg.length = 0; this.dropped = dropped; this.game.start({ mode: 'free', density: 'normal', assist: 'standard', seed: 2026, car: this.game.options.car ?? 'm4' }); this.game.jump(STOPS[0][1], SPEED); this.view.snap(); }
  tick(): void { const g = this.game; g.autopilot.drive(DT, g.player, g.s, g.d, g.traffic, SPEED, this.input); if (g.autopilot.wedged) { g.recover(); g.autopilot.reset(); } }
  frame(dt: number, cpu: number, dropped: number): void {
    this.t += dt; if (this.t < 0) return;
    const leg = Math.floor(this.t / LEG);
    if (leg !== this.leg && leg < STOPS.length) { this.leg = leg; this.byLeg[leg] = { ms: [], draws: 0, tris: 0 }; this.game.jump(STOPS[leg]![1], SPEED); this.view.snap(); return; }
    if (leg >= STOPS.length) { this.finish(dropped); return; }
    if (this.t - leg * LEG < SETTLE) return;
    const b = this.byLeg[leg]!, s = this.view.stats; this.dt.push(dt * 1000); this.cpu.push(cpu); b.ms.push(dt * 1000); b.draws = Math.max(b.draws, s.calls); b.tris = Math.max(b.tris, s.triangles);
  }
  private finish(dropped: number): void {
    this.active = false; const s = this.view.stats, frame = stats(this.dt);
    const legs = Object.fromEntries(this.byLeg.map((b, i) => { const q = stats(b.ms); return [STOPS[i]![0], { fps: +(1000 / q.mean!).toFixed(1), p99: q.p99!, draws: b.draws, triangles: b.tris }]; }));
    this.report = { game: `${GAME.name} ${__VERSION__}`, when: new Date().toISOString(), browser: navigator.userAgent, gpu: s.gpu, preset: this.view.settings.quality, output: `${s.width}x${s.height}`, seconds: +(this.dt.reduce((a, b) => a + b, 0) / 1000).toFixed(1), frames: this.dt.length, fps: +(1000 / frame.mean!).toFixed(1), frameMs: frame, scriptMs: stats(this.cpu), worstLeg: Object.entries(legs).sort((a, b) => a[1].fps - b[1].fps)[0]![0], legs, droppedSimSeconds: +(dropped - this.dropped).toFixed(3) };
    this.done(this.report);
  }
}
export function reportCard(r: BenchmarkReport, close: () => void): HTMLElement {
  const save = (): void => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })), download: 'revsector-benchmark.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const dl = el('dl', { class: 'facts' }); for (const [k, v] of [['99% of frames under', `${r.frameMs.p99} ms`], ['Slowest frame', `${r.frameMs.max} ms`], ['Slowest section', `${r.worstLeg}, ${r.legs[r.worstLeg]!.fps} fps`], ['Rendered at', `${r.output}, ${r.preset}`], ['Graphics', /ANGLE \([^,]+, (.+?)(?: \(0x| Direct3D|,)/.exec(r.gpu)?.[1] ?? r.gpu]] as const) dl.append(el('div', {}, el('dt', {}, k), el('dd', {}, v)));
  return el('main', { class: 'page end free' }, el('h1', {}, 'Benchmark'), el('p', { class: 'big' }, `${r.fps} fps`), dl, el('div', { class: 'buttons' }, button('Main menu', close, { kind: 'go', first: true }), button('Save report', save)));
}
