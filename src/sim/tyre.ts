/**
 * One tyre with combined slip. Force rises to a peak and then fades, so a car can be held on the
 * limit, pushed past it and gathered up again.
 */
export interface TyreSpec {
  /** Peak friction at the design load. */
  mu: number;
  /** Slip ratio and slip angle (tangent) where the force peaks. */
  peakX: number; peakY: number;
  /** Load the figures are given for, N. */
  load: number;
}
/** Share of peak grip kept in a long slide. */
const TAIL = 0.8, LOAD_LOSS = 0.1;

/** Friction falls a little as a tyre is loaded harder. This is why weight transfer matters. */
export const grip = (t: TyreSpec, load: number): number => t.mu * Math.max(0.72, 1 - LOAD_LOSS * (load / t.load - 1));
/** Share of peak force at a normalised slip, where 1 is the peak. */
export function curveOf(slip: number): number { const k = (2 * slip) / (1 + slip * slip); return slip <= 1 ? k : TAIL + (1 - TAIL) * k; }
/** Normalised slip that gives a wanted share of peak force, on the rising side. */
export function slipFor(share: number): number { const q = Math.min(0.985, Math.abs(share)); return q < 1e-4 ? q / 2 : (1 - Math.sqrt(1 - q * q)) / q; }
