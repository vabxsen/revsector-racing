export const DT = 1 / 120;
const MAX_STEPS = 8;

/** Fixed-step accumulator with bounded catch-up. */
export class FixedLoop {
  private acc = 0;
  steps = 0;
  dropped = 0;
  reset(): void { this.acc = 0; }
  /** Runs due ticks and returns the interpolation factor between the last two poses. */
  advance(frame: number, tick: (dt: number) => void): number {
    this.acc += Math.max(0, frame);
    this.steps = 0;
    while (this.acc >= DT - 1e-9 && this.steps < MAX_STEPS) { tick(DT); this.acc -= DT; this.steps++; }
    if (this.acc >= DT) { this.dropped += this.acc - (this.acc % DT); this.acc %= DT; }
    return Math.max(0, this.acc / DT);
  }
}
