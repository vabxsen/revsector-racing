import { SCORING } from '../config/scoring';
import { clamp, footprintGap } from './math';
import type { Footprint } from './math';
import { LANE_WIDTH, deltaS } from './road';

const C = SCORING;

export interface PassSubject { slot: number; gen: number; active: boolean; s: number; d: number; v: number; mode: string; footprint: Footprint; }
export interface PassPlayer { s: number; d: number; /** Signed speed along the road. */ v: number; footprint: Footprint; }
export type PassName = 'pass' | 'near' | 'hair' | 'thread';
export interface PassAward { points: number; gap: number; multiplier: number; speed: number; name: PassName; chain: number; /** Side of the other car, and how much faster we were, m/s. */ side: number; closing: number; }

type Phase = 'idle' | 'behind' | 'beside' | 'confirm' | 'spent';
interface Track { gen: number; phase: Phase; gap: number; ok: boolean; timer: number; }

/** Clean-pass rules: points are speed times proximity times combo. Pure bookkeeping over road coordinates and footprints. */
export class PassScorer {
  score = 0; passes = 0; best = 0; chain = 0; bestChain = 0;
  /** The three multipliers, live. */
  speed = 1; proximity = 1; combo = 1;
  get multiplier(): number { return this.speed * this.proximity * this.combo; }
  /** Which side the last pass was on and how long ago, to notice passing between two cars. */
  private lastSide = 0; private lastPass = 9;
  /** Time left to extend the chain. */
  window = 0;
  private readonly tracks: Track[] = [];

  reset(): void { this.score = this.passes = this.chain = this.bestChain = this.window = this.best = this.lastSide = 0; this.lastPass = 9; this.speed = this.proximity = this.combo = 1; this.tracks.length = 0; }

  private track(o: PassSubject): Track {
    const t = (this.tracks[o.slot] ??= { gen: -1, phase: 'idle', gap: Infinity, ok: true, timer: 0 });
    if (t.gen !== o.gen) { t.gen = o.gen; t.phase = 'idle'; t.gap = Infinity; t.ok = true; t.timer = 0; }
    return t;
  }

  /** Any contact ends the chain and spends the vehicles involved. */
  contact(o?: PassSubject): void {
    if (o) this.track(o).phase = 'spent';
    for (const t of this.tracks) if (t && (t.phase === 'beside' || t.phase === 'confirm')) t.phase = 'spent';
    this.breakChain();
  }

  /** Recovery drops everything in progress. */
  cancelPending(): void {
    for (const t of this.tracks) if (t && t.phase !== 'spent') { t.phase = 'idle'; t.gap = Infinity; t.ok = true; }
    this.breakChain();
  }

  breakChain(): void { this.chain = 0; this.combo = this.proximity = 1; this.window = 0; }
  /** A light touch: some points and the whole combo go. */
  tap(share: number): number { const lost = Math.round(this.score * share); this.score -= lost; this.breakChain(); return lost; }

  update(dt: number, player: PassPlayer, others: readonly PassSubject[], onPass: (a: PassAward) => void): void {
    if (this.window > 0) { this.window -= dt; if (this.window <= 0) this.breakChain(); }
    this.speed = 1 + clamp((player.v - C.speedFrom) / C.speedStep, 0, C.speedMax - 1); this.proximity = Math.max(1, this.proximity - (dt * (C.closeMax - 1)) / C.closeFade); this.lastPass += dt;
    const onShoulder = Math.abs(player.d) + player.footprint.half > LANE_WIDTH * 2 + 0.25;

    for (const o of others) {
      if (!o.active) { const t = this.tracks[o.slot]; if (t && t.phase !== 'spent') t.phase = 'idle'; continue; }
      const t = this.track(o);
      if (t.phase === 'spent') continue;
      const rel = deltaS(player.s, o.s);
      const behind = rel - o.footprint.back > player.footprint.front;
      const ahead = rel + o.footprint.front < -player.footprint.back;

      if (behind) { t.phase = 'behind'; t.gap = Infinity; t.ok = true; continue; }
      if (o.mode === 'wreck') { t.phase = 'spent'; continue; }
      if (!ahead) {
        // Being overtaken, or appearing alongside, never opens a pass.
        if (t.phase === 'behind') t.phase = 'beside';
        if (t.phase === 'beside') { t.gap = Math.min(t.gap, footprintGap(player.footprint, o.footprint)); if (onShoulder || player.v < 1) t.ok = false; }
        else t.phase = 'idle';
        continue;
      }
      if (t.phase === 'beside' || t.phase === 'behind') {
        const closing = player.v - o.v;
        if (t.phase === 'behind' || !t.ok || closing <= C.minClosing || t.gap <= 0) { t.phase = 'spent'; continue; }
        t.phase = 'confirm'; t.timer = C.confirm;
      } else if (t.phase === 'confirm') {
        t.timer -= dt;
        if (t.timer <= 0) { t.phase = 'spent'; this.award(t.gap, player.v, player.v - o.v, Math.sign(o.d - player.d) || 1, onPass); }
      }
    }
  }

  private award(gap: number, speed: number, closing: number, side: number, onPass: (a: PassAward) => void): void {
    this.chain++; this.combo = Math.min(C.comboMax, 1 + this.chain * C.comboStep); this.window = C.chainWindow;
    this.proximity = Math.max(this.proximity, 1 + (C.closeMax - 1) * clamp(1 - gap / C.closeRange, 0, 1));
    const thread = this.lastPass < C.thread && side !== this.lastSide && gap < C.closeRange; this.lastPass = 0; this.lastSide = side;
    const multiplier = this.multiplier, points = Math.round((C.base + (thread ? C.threadBonus : 0)) * multiplier);
    this.score += points; this.passes++; this.best = Math.max(this.best, points); this.bestChain = Math.max(this.bestChain, this.chain);
    onPass({ points, gap, multiplier, speed, chain: this.chain, side, closing, name: thread ? 'thread' : gap < C.hair ? 'hair' : gap < C.near ? 'near' : 'pass' });
  }
}
