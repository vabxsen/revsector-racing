/**
 * Player car. Dimensions are measured from art-source/hero.glb (BMW M4 Competition):
 * +Y up, -Z forward, +X right, model origin on the ground midway between the axles.
 */
export const M4 = {
  wheelbase: 2.857,
  /** Wheel order everywhere: FL, FR, RL, RR. */
  wheels: [
    { name: 'FL', x: -0.79, z: -1.428, radius: 0.363 },
    { name: 'FR', x: 0.789, z: -1.428, radius: 0.363 },
    { name: 'RL', x: -0.818, z: 1.428, radius: 0.371 },
    { name: 'RR', x: 0.818, z: 1.428, radius: 0.371 },
  ],
  /** Body footprint without mirror tips. */
  noseZ: -2.29,
  tailZ: 2.505,
  halfWidth: 0.944,
  height: 1.425,
} as const;

export const VEHICLE = {
  mass: 1550,
  /** Height of the physics body origin above the ground. */
  originHeight: 0.5,
  /** Centre of mass relative to the body origin. Slightly forward: about 52% front. */
  com: { x: 0, y: -0.02, z: -0.06 },
  inertia: { x: 2350, y: 2600, z: 620 },

  suspension: { restLength: 0.32, travel: 0.1, ride: 1.55, bump: 0.3, rebound: 0.48, antiRollFront: 0.55, antiRollRear: 0.3, bumpStop: 0.065, maxForce: 24000 },

  tyre: {
    /** Peak friction coefficient, front and rear. Rear is higher for mild understeer. */
    muFront: 1.12, muRear: 1.2,
    /** Cornering stiffness per wheel, N per radian of slip angle. */
    corneringFront: 78000, corneringRear: 118000,
    peakSlip: 0.09,
  },

  drivetrain: {
    torqueCurve: [[900, 260], [2000, 520], [2750, 650], [5500, 650], [6250, 583], [7200, 490], [7500, 440], [7800, 0]] as [number, number][],
    ratios: [3.05, 2.18, 1.67, 1.31, 1.08, 0.91, 0.77],
    reverseRatio: 2.9,
    /** 3.55 scaled by 0.371 / 0.34, so the larger M4 rear wheel keeps the intended gearing. */
    finalDrive: 3.87,
    efficiency: 0.9,
    idleRpm: 900,
    redline: 7500,
    limiterRpm: 7650,
    launchRpm: 3600,
    inertia: 0.07,
    shiftTime: 0.11,
    shiftCooldown: 0.35,
    engineBrakeBase: 22,
    engineBrakePerRpm: 0.0125,
    topSpeed: 285 / 3.6,
    reverseSpeed: 38 / 3.6,
  },

  aero: { rho: 1.225, cdA: 0.67, clA: 0.12 },
  rollingResistance: 0.013,

  brakes: { maxForce: 17600, frontShare: 0.64, handbrakeForce: 5200 },

  steering: { reach: 0.94, rise: 5.2, riseFast: 4.2, release: 6.4, counter: 9, analogRate: 14 },

  /** Standard assist: yaw damping once the car slides. Raw switches it off. */
  assist: { slipStart: 0.07, yawDamping: 5200, alignment: 9000, maxTorque: 9000 },
} as const;
