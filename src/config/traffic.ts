export type Density = 'none' | 'light' | 'normal' | 'dense';
export type HeavyKind = 'truck' | 'bus' | 'semi';
export type VehicleKind = 'sedan' | 'suv' | 'van' | 'hatch' | 'wagon' | 'pickup' | 'taxi' | 'm4' | HeavyKind | 'coupe' | 'classic' | 'e39' | 'e60' | 'f90' | 'countach' | 'stradale';
/** Styles drawn from supplied models in the private build only. */
export type PrivateKind = 'e39' | 'e60' | 'f90' | 'countach' | 'stradale';

export interface KindSpec { length: number; width: number; height: number; mass: number; weight: number; wheelRadius: number; /** Lorries and coaches keep to the two slower lanes. */ heavy?: true; }

export const PRIVATE_KIND_NAMES: readonly PrivateKind[] = __ALL_CARS__ ? ['e39', 'e60', 'f90', 'countach', 'stradale'] : [];
const PRIVATE_KINDS: Record<PrivateKind, KindSpec> = {
  e39: { length: 4.77, width: 1.8, height: 1.38, mass: 1800, weight: 0.055, wheelRadius: 0.325 },
  e60: { length: 4.83, width: 1.85, height: 1.46, mass: 1830, weight: 0.055, wheelRadius: 0.342 },
  f90: { length: 4.98, width: 1.9, height: 1.45, mass: 1860, weight: 0.055, wheelRadius: 0.342 },
  countach: { length: 4.67, width: 2.07, height: 1.08, mass: 1700, weight: 0.012, wheelRadius: 0.34 },
  stradale: { length: 3.93, width: 1.69, height: 1.04, mass: 800, weight: 0.012, wheelRadius: 0.319 },
};
/** Physical footprints. Visual bodies are built to the same numbers. Weights are relative. */
export const KINDS = {
  sedan: { length: 4.76, width: 1.84, height: 1.45, mass: 1500, weight: 0.2, wheelRadius: 0.33 },
  hatch: { length: 4.22, width: 1.79, height: 1.49, mass: 1300, weight: 0.15, wheelRadius: 0.32 },
  suv: { length: 4.5, width: 1.87, height: 1.68, mass: 1700, weight: 0.17, wheelRadius: 0.36 },
  van: { length: 5.9, width: 2.02, height: 2.55, mass: 2300, weight: 0.09, wheelRadius: 0.35 },
  wagon: { length: 4.78, width: 1.84, height: 1.5, mass: 1600, weight: 0.09, wheelRadius: 0.335 },
  pickup: { length: 5.36, width: 1.92, height: 1.83, mass: 2100, weight: 0.07, wheelRadius: 0.39 },
  taxi: { length: 4.76, width: 1.84, height: 1.45, mass: 1550, weight: 0.07, wheelRadius: 0.33 },
  m4: { length: 4.8, width: 1.89, height: 1.42, mass: 1600, weight: 0.03, wheelRadius: 0.366 },
  truck: { length: 8.2, width: 2.34, height: 3.3, mass: 6500, weight: 0.05, wheelRadius: 0.42, heavy: true },
  bus: { length: 11.8, width: 2.5, height: 3.4, mass: 12000, weight: 0.03, wheelRadius: 0.48, heavy: true },
  semi: { length: 16.2, width: 2.5, height: 3.95, mass: 16000, weight: 0.05, wheelRadius: 0.5, heavy: true },
  coupe: { length: 4.4, width: 1.85, height: 1.26, mass: 1500, weight: 0.05, wheelRadius: 0.33 },
  classic: { length: 4.29, width: 1.8, height: 1.26, mass: 1200, weight: 0.02, wheelRadius: 0.315 },
  ...(__ALL_CARS__ ? PRIVATE_KINDS : {}),
} as Record<VehicleKind, KindSpec>;

export const TRAFFIC = {
  count: { none: 0, light: 20, normal: 34, dense: 50 } as Record<Density, number>,
  /** Vehicles live in this window around the player and recycle outside it. */
  ahead: 900,
  behind: 260,
  spawnGap: 26,
  /** Less clear road than this between two vehicles in different lanes counts as side by side, m. */
  abreast: 12.3,
  /** Cruise speed by lane, km/h. Lane 0 is the leftmost. */
  laneSpeed: [128, 114, 101, 88],
  speedSpread: 9,
  /** Lorries and coaches, km/h. */
  heavySpeed: 90,
  /** Least distance between two of them in different lanes when they join the road, m. */
  heavyGap: 70,
  minSpeed: 75,
  maxSpeed: 138,
  idm: { accel: 1.5, brake: 2.2, maxBrake: 7.5, minGap: 2.6, headway: [1.0, 1.8] as [number, number] },
  laneChange: {
    decisionPeriod: 0.4,
    signalTime: 1.1,
    duration: [2.6, 4.2] as [number, number],
    cooldown: [5, 14] as [number, number],
    safeBrake: 2.4,
    threshold: 0.28,
    politeness: 0.35,
    minGapAhead: 9,
    minGapBehind: 10,
    minTtc: 4,
  },
  blockade: { window: 24, boost: 22 / 3.6, time: 7 },
  wreck: { brake: 4.2, grip: 7.5, rejoinAfter: 1.1, clearBehind: 90, removeAfter: 20 },
} as const;
