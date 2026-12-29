export const SCORING = {
  /** Points for one clean pass before the three multipliers. */
  base: 100,
  /** Speed multiplier: 1 at `speedFrom`, plus one for every further 100 km/h. */
  speedFrom: 100 / 3.6, speedStep: 100 / 3.6, speedMax: 4,
  /** Proximity multiplier: up to `closeMax` for the smallest gap, none beyond `closeRange` metres. It fades over `closeFade` seconds. */
  closeRange: 1.7, closeMax: 3, closeFade: 3.5,
  /** Combo multiplier: a tenth for every pass in a row. */
  comboStep: 0.1, comboMax: 5,
  /** Gaps in metres that earn a name, and the extra for passing between two cars at once. */
  hair: 0.4, near: 0.85, thread: 0.9, threadBonus: 150,
  minClosing: 10 / 3.6,
  chainWindow: 4.5,
  confirm: 0.2,
  recoveryPenalty: 5,
  /** Length of the timed run, m. */
  sprint: 8000,
  checkpoints: 5,
  impactCooldown: 0.6,
  /** Cut Up: a hit this hard ends the run, m/s. Anything softer costs a tenth of the points and the combo. */
  crash: 1.7, tapCost: 0.1,
  /** Cut Up: seconds the crash is shown before a new run, and how slowly a run may be driven for how long. */
  down: 1.7, slow: 70 / 3.6, slowTime: 4,
} as const;
