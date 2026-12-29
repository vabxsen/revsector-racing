/** One cylinder: when it fires, in degrees of the 720 degree cycle, which exhaust bank it feeds and how strongly. */
export type Cylinder = readonly [degree: number, bank: 0 | 1, strength: number];
export interface Engine {
  readonly cylinders: readonly Cylinder[];
  /** Length of the pipe from each port, and from there to the tail, metres. They set the notes the exhaust rings at. */
  readonly runner: number; readonly pipe: number;
  /** How much of one bank reaches the other's tailpipe. */
  readonly cross: number;
  /** Where the silencer starts to take the top off, Hz, and how much passes it untouched. */
  readonly silencer: number; readonly open: number;
  /** Airbox note, Hz, and how loud the intake is beside the exhaust. */
  readonly airbox: number; readonly intake: number;
  /** Hardness of the pressure wave under load. */
  readonly bite: number;
  /** Tappets, chains and injectors. */
  readonly clatter: number;
}
export type EngineName = 'six' | 'flat6' | 'v8' | 'v8t' | 'flat8' | 'v10' | 'v12';

/** Evenly spaced firing. `banks` lists the bank of each cylinder in firing order. */
const even = (banks: string, strength: readonly number[]): Cylinder[] => [...banks].map((b, i) => [(720 / banks.length) * i, b === 'L' ? 0 : 1, strength[i % strength.length]!] as const);

export const ENGINES: Record<EngineName, Engine> = {
  // Straight six, 1-5-3-6-2-4: the front and rear three each have a manifold, so they take turns.
  six: { cylinders: even('LRLRLR', [1, 0.93, 1.05, 0.9, 1.03, 0.96]), runner: 0.27, pipe: 2.2, cross: 0.26, silencer: 2000, open: 0.4, airbox: 230, intake: 0.55, bite: 1.25, clatter: 0.5 },
  // Boxer six, 1-6-2-4-3-5: two separate banks with short, unequal pipes. That is where the hard-edged howl comes from.
  flat6: { cylinders: even('LRLRLR', [1.08, 0.86, 1.04, 0.9, 1.1, 0.84]), runner: 0.62, pipe: 1.55, cross: 0.16, silencer: 2300, open: 0.42, airbox: 310, intake: 0.85, bite: 1.25, clatter: 1.1 },
  // Cross-plane V8, 1-5-4-8-6-3-7-2: each bank fires at 180, 270, 180 and 90 degrees. The uneven beat is the burble.
  v8: { cylinders: even('LRLRRLRL', [1.05, 0.97, 1.02, 1.04, 0.95, 1.03, 0.98, 1]), runner: 0.5, pipe: 2.4, cross: 0.24, silencer: 1500, open: 0.32, airbox: 190, intake: 0.7, bite: 1, clatter: 0.6 },
  // The same crank with cross-bank manifolds and two turbochargers: evener and deeper.
  v8t: { cylinders: even('LRLRLRLR', [1.06, 0.94, 1.03, 0.9, 1.05, 0.97, 0.92, 1.02]), runner: 0.24, pipe: 2.5, cross: 0.42, silencer: 1500, open: 0.32, airbox: 170, intake: 0.42, bite: 1.1, clatter: 0.4 },
  // Flat-plane V8: the banks take turns, so it screams like two fours a beat apart.
  flat8: { cylinders: even('LRLRLRLR', [1.05, 0.92, 1.03, 0.95, 1.06, 0.9, 1.02, 0.94]), runner: 0.5, pipe: 1.35, cross: 0.2, silencer: 3000, open: 0.5, airbox: 470, intake: 0.6, bite: 1.45, clatter: 0.8 },
  // Ninety-degree V10 on shared crank pins: the gaps are 90 and 54 degrees in turn.
  v10: { cylinders: Array.from({ length: 10 }, (_, i) => [Math.floor(i / 2) * 144 + (i % 2) * 90, (i % 2) as 0 | 1, [1.04, 0.95, 1.02, 0.97, 1.05, 0.93, 1.01, 0.96, 1.03, 0.94][i]!] as const), runner: 0.34, pipe: 1.8, cross: 0.42, silencer: 2300, open: 0.4, airbox: 340, intake: 0.95, bite: 1.2, clatter: 0.7 },
  v12: { cylinders: even('LRLRLRLRLRLR', [1.03, 0.96, 1.01, 0.97, 1.04, 0.95]), runner: 0.55, pipe: 1.6, cross: 0.2, silencer: 2700, open: 0.45, airbox: 360, intake: 1.15, bite: 1.25, clatter: 1.2 },
};
export const AUDIO = { voices: 4, reach: 62, impacts: 4, tunnelTail: 1.9 } as const;
