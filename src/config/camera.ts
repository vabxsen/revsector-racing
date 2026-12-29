export type CameraMode = 'chase' | 'close' | 'bonnet' | 'cockpit';
export const CAMERA = {
  fov: 56, maxWiden: 23,
  chase: { distance: 5.6, height: 1.7, aim: 1.0 },
  close: { distance: 4.85, height: 1.5, aim: 0.95 },
  /** At speed the camera moves in and down, m. The car keeps its size while the world stretches away behind it. */
  closeIn: { chase: 1.05, close: 0.45 }, sink: 0.22,
  /** Trembling of the view at top speed, radians, and the side push of a car passed close by, m. */
  tremble: 0.0034, push: 0.11,
  // Bonnet and cockpit eye points belong to each car, in cars.ts.
  yawRate: 8.5, maxLook: 0.12,
  /** Chase arm: metres per m/s2 it gives way, and how quickly the spring answers. */
  give: 0.062, giveMax: 0.8, spring: 62, damping: 11,
  /** Lean into turns, radians per m/s2. */
  lean: 0.0026,
  /** Head movement in the car, metres per m/s2: along, across, up. */
  head: [0.0062, 0.0055, 0.004],
} as const;
