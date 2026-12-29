import { SPLIT } from './settings';

/** Notes the clock at every split of a lap and compares it with the best lap at the same place. */
export class SplitClock {
  private readonly times: number[] = []; private at = 0; private clock = 0;
  reset(): void { this.times.length = 0; this.at = this.clock = 0; }
  /** Call once a frame with the distance covered and the clock, penalties included. */
  add(progress: number, clock: number): void {
    const d = progress - this.at;
    while (d > 0 && (this.times.length + 1) * SPLIT <= progress) this.times.push(this.clock + (clock - this.clock) * Math.min(1, Math.max(0, ((this.times.length + 1) * SPLIT - this.at) / d)));
    if (d > 0) { this.at = progress; this.clock = clock; }
  }
  /** The finished lap, ending exactly on its official time. Null if any split is missing. */
  finish(length: number, time: number): number[] | null {
    const n = Math.round(length / SPLIT), out = this.times.slice(0, n - 1); if (out.length < n - 1) return null; return [...out, time];
  }
  /** Seconds behind (positive) or ahead (negative) of a best lap at this distance. */
  static gap(best: readonly number[], progress: number, clock: number): number | null {
    const k = progress / SPLIT, i = Math.floor(k); if (i < 1 || i >= best.length) return null;
    const a = best[i - 1]!, b = best[i]!; return clock - (a + (b - a) * (k - i));
  }
}
