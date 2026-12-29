import type { EngineName } from './audio';
import { PRIVATE_CARS } from './carsPrivate';
import { M4, VEHICLE } from './vehicle';

/** Cars that may be passed on with the game, and cars that stay on this computer. */
export type SharedCarId = 'm4' | 'carrera4s' | 'turbo930';
export type PrivateCarId = 'e39' | 'e60' | 'f90' | 'countach' | 'stradale';
export type CarId = SharedCarId | PrivateCarId;
export const CAR_IDS: readonly CarId[] = __ALL_CARS__ ? ['m4', 'e39', 'e60', 'f90', 'carrera4s', 'turbo930', 'countach', 'stradale'] : ['m4', 'carrera4s', 'turbo930'];
type Curve = readonly (readonly [number, number])[];
interface Point { readonly x: number; readonly y: number; readonly z: number; }

/** Measured from the processed model. Same axes and wheel order as M4. */
export interface CarBody {
  readonly wheelbase: number;
  readonly wheels: readonly { readonly name: string; readonly x: number; readonly z: number; readonly radius: number }[];
  readonly noseZ: number; readonly tailZ: number; readonly halfWidth: number; readonly height: number;
  /** Cabin box: half width, front and rear z. */
  readonly cabin: readonly [number, number, number];
}
export interface GearboxMap {
  /** Highest engine speed allowed when a gear is chosen for a rolling start. */
  readonly start: number;
  /** Part-throttle upshift: base and gain with throttle, rpm. */
  readonly up: readonly [number, number];
  /** Downshift points: full throttle, braking, cruise base, cruise gain with throttle. */
  readonly down: readonly [number, number, number, number];
  /** Kickdown never selects a gear above these engine speeds: skipping, single step. */
  readonly limit: readonly [number, number];
}
export interface DriveSpec {
  readonly torqueCurve: Curve; readonly ratios: readonly number[]; readonly reverseRatio: number; readonly finalDrive: number; readonly efficiency: number;
  readonly idleRpm: number; readonly redline: number; readonly limiterRpm: number; readonly launchRpm: number; /** Rotating inertia of the engine, kg m2. */ readonly inertia: number; readonly shiftTime: number; readonly shiftCooldown: number;
  readonly engineBrakeBase: number; readonly engineBrakePerRpm: number; readonly topSpeed: number; readonly reverseSpeed: number;
  readonly map: GearboxMap;
  /** Share of drive sent to the front axle. */
  readonly frontDrive: number;
  /** Large single turbo: torque share without boost, engine speed where it wakes, seconds to build. */
  readonly turbo?: { readonly base: number; readonly from: number; readonly lag: number };
}
export interface CarPhysics {
  readonly mass: number; readonly originHeight: number; readonly com: Point; readonly inertia: Point;
  /** Ride is the bounce frequency in hertz. Bump and rebound are damping ratios. Anti-roll bars are shares of the spring rate. */
  readonly suspension: { readonly restLength: number; readonly travel: number; readonly ride: number; readonly bump: number; readonly rebound: number; readonly antiRollFront: number; readonly antiRollRear: number; readonly bumpStop: number; readonly maxForce: number };
  /** Cornering stiffness is per wheel, N per radian. Peak slip is the slip ratio of most drive and braking force. */
  readonly tyre: { readonly muFront: number; readonly muRear: number; readonly corneringFront: number; readonly corneringRear: number; readonly peakSlip: number };
  readonly drivetrain: DriveSpec;
  readonly aero: { readonly rho: number; readonly cdA: number; /** Downforce area, m2. */ readonly clA: number }; readonly rollingResistance: number;
  readonly brakes: { readonly maxForce: number; readonly frontShare: number; readonly handbrakeForce: number };
  /** Reach is the share of the car's grip that full steering uses. The rest are input rates per second. */
  readonly steering: { readonly reach: number; readonly rise: number; readonly riseFast: number; readonly release: number; readonly counter: number; readonly analogRate: number };
  readonly assist: { readonly slipStart: number; readonly yawDamping: number; readonly alignment: number; readonly maxTorque: number };
}
/** Stock is the car as built. Street adds power, sticky tyres, firmer springs and downforce for weaving through traffic. */
export type Tune = 'stock' | 'street';
export interface CarSpec {
  readonly id: CarId; readonly name: string; readonly short: string;
  /** Asset name in the manifest. */
  readonly model: string; readonly maker: 'BMW' | 'Porsche' | 'Lamborghini' | 'Alfa Romeo';
  /** One line on what it is like. */
  readonly blurb: string;
  /** Engine and where it sits. */
  readonly layout: string;
  /** Seconds from 0 to 100 km/h and top speed in km/h for each tune, measured in this game by tests/unit/cars.test.ts. */
  readonly measured: Record<Tune, { readonly to100: number; readonly top: number }>;
  readonly body: CarBody; readonly physics: CarPhysics;
  /** Eye points in the model's own space. A null cockpit means the model has no usable cabin. */
  readonly bonnet: Point; readonly cockpit: Point | null;
  /** Steering wheel in the model: centre x, y, z, then the height and depth of its axis, then the radius of the rim. */
  readonly helm?: readonly [number, number, number, number, number, number];
  /** Round headlamps lit by the game where the model has none of its own: x, y, z, radius. */
  readonly lamps?: readonly [number, number, number, number];
  /** Tail lamp gain, evening out how dark each model's lamp texture is. */
  readonly tail: number;
  /** Number on its plate until the driver chooses another. */
  readonly plate: string;
  /** Lights the whole tail lens evenly, for models whose lamp texture is too dark a red to glow. */
  readonly evenTail?: boolean;
  /** Brake caliper colour, linear RGB. Yellow when left out. */
  readonly caliper?: readonly [number, number, number];
  /** Bodywork colour, linear RGB. Null keeps the model's own paint. */
  readonly paint: readonly [number, number, number] | null;
  readonly voice: { readonly bright: number; readonly whistle: number; readonly rasp: readonly [number, number]; /** Straight six when left out. */ readonly engine?: EngineName };
}

const wheels = (front: number, rear: number, half: number, rf: number, rr: number): CarBody['wheels'] => [
  { name: 'FL', x: -front, z: -half, radius: rf }, { name: 'FR', x: front, z: -half, radius: rf }, { name: 'RL', x: -rear, z: half, radius: rr }, { name: 'RR', x: rear, z: half, radius: rr }];

const SHARED: Record<SharedCarId, CarSpec> = {
  m4: {
    id: 'm4', plate: 'REV 0417', name: 'BMW M4 Competition', short: 'BMW M4', model: 'hero', maker: 'BMW', blurb: 'Rear-wheel drive and very planted.', layout: 'Twin-turbo straight six, front', measured: { stock: { to100: 4.82, top: 276 }, street: { to100: 3.78, top: 341 } },
    body: { ...M4, cabin: [0.66, -0.75, 1.85] },
    physics: { ...VEHICLE, drivetrain: { ...VEHICLE.drivetrain, frontDrive: 0, map: { start: 4600, up: [2900, 4300], down: [4300, 3000, 1500, 2000], limit: [6300, 6900] } } },
    bonnet: { x: 0, y: 1.24, z: -0.95 }, cockpit: { x: -0.36, y: 1.1, z: 0.32 }, helm: [-0.3732, 0.9209, -0.2245, 0.359, 0.933, 0.166], tail: 1, paint: null, voice: { bright: 1, whistle: 1, rasp: [1000, 0] },
  },
  carrera4s: {
    id: 'carrera4s', plate: 'REV 0991', name: 'Porsche 911 Carrera 4S', short: '911 Carrera 4S', model: 'carrera4s', maker: 'Porsche', blurb: 'All-wheel drive with the engine behind the back axle.', layout: 'Flat six, rear', measured: { stock: { to100: 4.66, top: 286 }, street: { to100: 3.48, top: 315 } },
    body: { wheelbase: 2.45, wheels: wheels(0.747, 0.754, 1.225, 0.33, 0.33), noseZ: -2.19, tailZ: 2.174, halfWidth: 0.925, height: 1.255, cabin: [0.62, -0.7, 1.45] },
    physics: {
      // Driver included. 40% of the weight sits on the front axle.
      mass: 1540, originHeight: 0.5, com: { x: 0, y: -0.04, z: 0.245 }, inertia: { x: 2050, y: 2300, z: 580 },
      suspension: { ...VEHICLE.suspension, ride: 1.62 },
      tyre: { muFront: 1.13, muRear: 1.2, corneringFront: 68000, corneringRear: 142000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 240], [2500, 340], [4000, 400], [5600, 440], [7400, 379], [7800, 330], [8000, 0]],
        ratios: [3.91, 2.29, 1.65, 1.30, 1.08, 0.88, 0.62], reverseRatio: 3.55, finalDrive: 3.44, efficiency: 0.85,
        idleRpm: 850, redline: 7600, limiterRpm: 7800, launchRpm: 2500, inertia: 0.07, shiftTime: 0.09, shiftCooldown: 0.35, engineBrakeBase: 24, engineBrakePerRpm: 0.0125, topSpeed: 297 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0.3, map: { start: 4700, up: [2900, 4400], down: [3900, 3000, 1500, 2000], limit: [6500, 7100] },
      },
      aero: { rho: 1.225, cdA: 0.6, clA: 0.12 }, rollingResistance: 0.013,
      brakes: { maxForce: 17700, frontShare: 0.57, handbrakeForce: 5200 }, steering: VEHICLE.steering, assist: VEHICLE.assist,
    },
    bonnet: { x: 0, y: 1.07, z: -0.92 }, cockpit: null, tail: 1.25, paint: [0.42, 0.44, 0.47], voice: { bright: 1.15, whistle: 0, rasp: [1700, 3], engine: 'flat6' },
  },
  turbo930: {
    id: 'turbo930', plate: 'REV 1975', name: 'Porsche 911 Turbo (930)', short: '911 Turbo 1975', model: 'turbo930', maker: 'Porsche', blurb: 'Rear-engined, four gears and a turbo that keeps you waiting.', layout: 'Turbo flat six, rear', measured: { stock: { to100: 5.99, top: 242 }, street: { to100: 4.44, top: 276 } },
    body: { wheelbase: 2.272, wheels: wheels(0.757, 0.776, 1.136, 0.3145, 0.3145), noseZ: -2.054, tailZ: 2.238, halfWidth: 0.9, height: 1.25, cabin: [0.58, -0.6, 1.3] },
    physics: {
      mass: 1215, originHeight: 0.5, com: { x: 0, y: -0.01, z: 0.204 }, inertia: { x: 1600, y: 1780, z: 460 },
      suspension: { ...VEHICLE.suspension, ride: 1.41 },
      tyre: { muFront: 0.97, muRear: 1.03, corneringFront: 50000, corneringRear: 100000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 150], [2500, 260], [4000, 343], [5500, 332], [6500, 275], [6900, 0]],
        ratios: [2.25, 1.304, 0.893, 0.656], reverseRatio: 2.43, finalDrive: 4.222, efficiency: 0.88,
        idleRpm: 900, redline: 6600, limiterRpm: 6750, launchRpm: 3600, inertia: 0.07, shiftTime: 0.24, shiftCooldown: 0.5, engineBrakeBase: 20, engineBrakePerRpm: 0.0115, topSpeed: 252 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0, map: { start: 4300, up: [2700, 3700], down: [3100, 2300, 1350, 1300], limit: [5200, 5900] }, turbo: { base: 0.62, from: 2600, lag: 0.75 },
      },
      aero: { rho: 1.225, cdA: 0.69, clA: 0.12 }, rollingResistance: 0.014,
      brakes: { maxForce: 11700, frontShare: 0.57, handbrakeForce: 4000 }, steering: VEHICLE.steering, assist: { slipStart: 0.07, yawDamping: 3900, alignment: 6800, maxTorque: 6800 },
    },
    bonnet: { x: 0, y: 1.04, z: -0.74 }, cockpit: { x: -0.33, y: 0.99, z: 0.3 }, lamps: [0.633, 0.625, -1.70, 0.088], tail: 3.4, paint: [0.25, 0.012, 0.010], voice: { bright: 0.72, whistle: 2.4, rasp: [420, 4], engine: 'flat6' },
  },
};
/** A shareable build holds only the first three. CAR_IDS says which cars exist. */
export const CARS = (__ALL_CARS__ ? { ...SHARED, ...PRIVATE_CARS } : SHARED) as Record<CarId, CarSpec>;
/** Peak power in metric horsepower, worked out from the torque curve the car really uses. */
export const peakPower = (spec: CarSpec): number => {
  const c = spec.physics.drivetrain.torqueCurve; let best = 0;
  for (let i = 1; i < c.length; i++) for (let k = 0; k <= 8; k++) { const [r0, t0] = c[i - 1]!, [r1, t1] = c[i]!, f = k / 8, rpm = r0 + (r1 - r0) * f; if (rpm <= spec.physics.drivetrain.limiterRpm) best = Math.max(best, rpm * (t0 + (t1 - t0) * f)); }
  return best * Math.PI / 30 / 735.5;
};
export const driveName = (spec: CarSpec): string => (spec.physics.drivetrain.frontDrive > 0 ? 'All-wheel drive' : 'Rear-wheel drive');
/** The model name without its maker. */
export const modelName = (spec: CarSpec): string => spec.name.replace(`${spec.maker} `, '');

const street = new Map<CarId, CarSpec>();
/** The car as it will be driven. Tuned versions are worked out once and shared. */
export function tuned(id: CarId, tune: Tune = 'stock'): CarSpec {
  const base = CARS[id]; if (tune === 'stock') return base;
  let spec = street.get(id);
  if (!spec) {
    const P = base.physics, D = P.drivetrain, T = P.tyre, S = P.suspension, B = P.brakes;
    street.set(id, (spec = { ...base, physics: { ...P,
      suspension: { ...S, ride: S.ride * 1.16, antiRollFront: S.antiRollFront * 1.15, antiRollRear: S.antiRollRear * 1.25 },
      tyre: { ...T, muFront: T.muFront * 1.2, muRear: T.muRear * 1.22, corneringFront: T.corneringFront * 1.32, corneringRear: T.corneringRear * 1.34 },
      drivetrain: { ...D, torqueCurve: D.torqueCurve.map(([rpm, t]) => [rpm, t * 1.36] as const), shiftTime: D.shiftTime * 0.6, topSpeed: D.topSpeed * 1.24 },
      aero: { ...P.aero, clA: 0.62 }, brakes: { ...B, maxForce: B.maxForce * 1.3 },
    } }));
  }
  return spec;
}
/** Five ratings out of ten and a class number, all from the figures the physics uses. */
export function rating(spec: CarSpec, tune: Tune): { speed: number; launch: number; grip: number; braking: number; agility: number; index: number; letter: string } {
  const m = spec.measured[tune], T = spec.physics.tyre, unit = (v: number, from: number, to: number): number => Math.min(10, Math.max(0.5, ((v - from) / (to - from)) * 10));
  const speed = unit(m.top, 170, 410), launch = unit(-m.to100, -8, -1.8), grip = unit((T.muFront + T.muRear) / 2, 0.55, 1.65), braking = unit(Math.min((T.muFront + T.muRear) / 2, spec.physics.brakes.maxForce / spec.physics.mass / 9.81), 0.55, 1.65), agility = unit(-spec.physics.mass / (T.corneringFront + T.corneringRear) * 100, -1.15, -0.35);
  const index = Math.round(100 + 90 * (speed * 0.3 + launch * 0.25 + grip * 0.25 + braking * 0.1 + agility * 0.1));
  return { speed, launch, grip, braking, agility, index, letter: index > 800 ? 'X' : index > 700 ? 'S2' : index > 600 ? 'S1' : index > 500 ? 'A' : index > 400 ? 'B' : 'C' };
}
