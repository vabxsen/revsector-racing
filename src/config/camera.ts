export type CameraMode = 'chase' | 'close' | 'bonnet' | 'cockpit';
export const CAMERA = {
  fov: 56, maxWiden: 23,
  /** `ahead` is how far in front of the car the camera looks, `aim` how high above the road, m. From the chase view the road shows over the roof from about 7 m ahead. */
  chase: { distance: 6.7, height: 2.8, aim: 0.6, ahead: 13 },
  close: { distance: 5.6, height: 1.72, aim: 1, ahead: 9 },
  /** At speed the camera moves in and down, m. The car keeps its size while the world stretches away behind it. */
  closeIn: { chase: 0.8, close: 0.7 }, sink: { chase: 0.12, close: 0.2 },
  /** Trembling of the view at top speed, radians, and the side push of a car passed close by, m. */
  tremble: 0.0034, push: 0.11,
  // Bonnet and cockpit eye points belong to each car, in cars.ts.
  yawRate: 8.5, maxLook: 0.12,
  /**
   * Chase arm. Under power it runs out towards `out` metres, and half of that is already there at about 2 m/s2: a car at speed never pulls as hard
   * as it brakes, but the eye has to see both. Under braking it closes by `give` metres per m/s2, `giveMax` at most.
   */
  /** Metres the view dips per metre the arm closes, so that the whole car stays on screen. */ dip: 1.9,
  out: 1.2, outAt: 3, give: 0.062, giveMax: 0.72, spring: 62, damping: 12.5, /** How quickly the arm follows the throttle, 1/s. Slow enough to ride over gear changes. */ ease: 6,
  /** Lean into turns, radians per m/s2. */
  lean: 0.0026,
  /** Head movement in the car, metres per m/s2: along, across, up. */
  head: [0.0062, 0.0055, 0.004],
} as const;
