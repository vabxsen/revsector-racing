import type { CarBody, CarSpec, PrivateCarId } from './cars';
import { VEHICLE } from './vehicle';

/**
 * Cars whose model licences allow private, non-commercial use only, or whose origin is unclear.
 * `npm run build:share` leaves this file, its models and its credits out. See ASSETS.md.
 */
const wheels = (front: number, rear: number, half: number, rf: number, rr: number): CarBody['wheels'] => [
  { name: 'FL', x: -front, z: -half, radius: rf }, { name: 'FR', x: front, z: -half, radius: rf }, { name: 'RL', x: -rear, z: half, radius: rr }, { name: 'RR', x: rear, z: half, radius: rr }];

export const PRIVATE_CARS: Record<PrivateCarId, CarSpec> = {
  e39: {
    id: 'e39', plate: 'REV 0039', name: 'BMW M5 (E39)', short: 'M5 E39', model: 'e39', maker: 'BMW', blurb: 'A heavy saloon with a big V8 and six long gears.', layout: 'V8, front', measured: { stock: { to100: 5.75, top: 245 }, street: { to100: 4.40, top: 303 } },
    body: { wheelbase: 2.83, wheels: wheels(0.774, 0.767, 1.415, 0.325, 0.325), noseZ: -2.264, tailZ: 2.506, halfWidth: 0.9, height: 1.378, cabin: [0.64, -0.7, 1.75] },
    physics: {
      // Masses here include the driver.
      mass: 1870, originHeight: 0.5, com: { x: 0, y: 0, z: -0.055 }, inertia: { x: 2900, y: 3200, z: 760 },
      suspension: { ...VEHICLE.suspension, ride: 1.41 },
      tyre: { muFront: 0.99, muRear: 1.08, corneringFront: 82000, corneringRear: 126000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 270], [2000, 400], [3800, 500], [5200, 480], [6600, 425], [7000, 390], [7300, 0]],
        ratios: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83], reverseRatio: 3.75, finalDrive: 3.15, efficiency: 0.88,
        idleRpm: 750, redline: 7000, limiterRpm: 7100, launchRpm: 3000, inertia: 0.07, shiftTime: 0.2, shiftCooldown: 0.45, engineBrakeBase: 26, engineBrakePerRpm: 0.0135, topSpeed: 253 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0, map: { start: 4300, up: [2600, 3900], down: [3650, 2700, 1350, 1700], limit: [5800, 6400] },
      },
      aero: { rho: 1.225, cdA: 0.68, clA: 0.12 }, rollingResistance: 0.014,
      brakes: { maxForce: 18700, frontShare: 0.64, handbrakeForce: 5600 }, steering: VEHICLE.steering, assist: { slipStart: 0.07, yawDamping: 6200, alignment: 10500, maxTorque: 10500 },
    },
    bonnet: { x: 0, y: 1.2, z: -0.92 }, cockpit: { x: -0.38, y: 1.1, z: 0.26 }, helm: [-0.382, 0.8622, -0.2662, 0.394, 0.919, 0.16], tail: 0.8, evenTail: true, caliper: [0.2, 0.2, 0.21], paint: [0.008, 0.028, 0.15], voice: { bright: 0.9, whistle: 0, rasp: [300, 4], engine: 'v8' },
  },
  e60: {
    id: 'e60', plate: 'REV 0060', name: 'BMW M5 (E60)', short: 'M5 E60', model: 'e60', maker: 'BMW', blurb: 'A saloon with a V10 that only wakes up near the top of the rev counter.', layout: 'V10, front', measured: { stock: { to100: 5.06, top: 293 }, street: { to100: 3.93, top: 337 } },
    body: { wheelbase: 2.889, wheels: wheels(0.779, 0.779, 1.4445, 0.342, 0.342), noseZ: -2.29, tailZ: 2.536, halfWidth: 0.923, height: 1.462, cabin: [0.66, -0.7, 1.75] },
    physics: {
      mass: 1905, originHeight: 0.5, com: { x: 0, y: 0, z: -0.055 }, inertia: { x: 3000, y: 3300, z: 790 },
      suspension: { ...VEHICLE.suspension, ride: 1.48 },
      tyre: { muFront: 1.05, muRear: 1.15, corneringFront: 88000, corneringRear: 136000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 240], [2500, 385], [4500, 480], [6100, 520], [7750, 459], [8250, 415], [8500, 0]],
        ratios: [3.99, 2.65, 1.81, 1.39, 1.16, 1.0, 0.83], reverseRatio: 3.99, finalDrive: 3.62, efficiency: 0.88,
        idleRpm: 850, redline: 8250, limiterRpm: 8350, launchRpm: 3600, inertia: 0.07, shiftTime: 0.12, shiftCooldown: 0.38, engineBrakeBase: 24, engineBrakePerRpm: 0.0125, topSpeed: 305 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0, map: { start: 5000, up: [3100, 4700], down: [4700, 3300, 1650, 2200], limit: [6800, 7500] },
      },
      aero: { rho: 1.225, cdA: 0.7, clA: 0.12 }, rollingResistance: 0.014,
      brakes: { maxForce: 20300, frontShare: 0.64, handbrakeForce: 5800 }, steering: VEHICLE.steering, assist: { slipStart: 0.07, yawDamping: 6400, alignment: 11000, maxTorque: 11000 },
    },
    bonnet: { x: 0, y: 1.28, z: -0.92 }, cockpit: { x: -0.39, y: 1.17, z: 0.26 }, helm: [-0.3975, 0.9318, -0.2802, 0.365, 0.931, 0.175], tail: 5, caliper: [0.2, 0.2, 0.21], paint: [0.3, 0.315, 0.34], voice: { bright: 1.25, whistle: 0, rasp: [1500, 4], engine: 'v10' },
  },
  f90: {
    id: 'f90', plate: 'REV 0090', name: 'BMW M5 (F90)', short: 'M5 F90', model: 'f90', maker: 'BMW', blurb: 'Two turbos, 600 horsepower and all four wheels driven.', layout: 'Twin-turbo V8, front', measured: { stock: { to100: 3.63, top: 296 }, street: { to100: 2.80, top: 344 } },
    body: { wheelbase: 2.982, wheels: wheels(0.81, 0.778, 1.491, 0.3425, 0.3425), noseZ: -2.37, tailZ: 2.609, halfWidth: 0.951, height: 1.45, cabin: [0.68, -0.72, 1.85] },
    physics: {
      mass: 1930, originHeight: 0.5, com: { x: 0, y: -0.01, z: -0.12 }, inertia: { x: 3150, y: 3450, z: 810 },
      suspension: { ...VEHICLE.suspension, ride: 1.55 },
      tyre: { muFront: 1.09, muRear: 1.17, corneringFront: 94000, corneringRear: 150000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 330], [1800, 750], [5600, 750], [6700, 629], [7200, 540], [7400, 0]],
        ratios: [5.0, 3.2, 2.14, 1.72, 1.31, 1.0, 0.82, 0.64], reverseRatio: 3.46, finalDrive: 3.15, efficiency: 0.8,
        idleRpm: 750, redline: 7000, limiterRpm: 7150, launchRpm: 2600, inertia: 0.07, shiftTime: 0.1, shiftCooldown: 0.35, engineBrakeBase: 26, engineBrakePerRpm: 0.013, topSpeed: 305 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0.38, map: { start: 4300, up: [2600, 3900], down: [3900, 2800, 1400, 1700], limit: [5800, 6500] },
      },
      aero: { rho: 1.225, cdA: 0.74, clA: 0.12 }, rollingResistance: 0.013,
      brakes: { maxForce: 21700, frontShare: 0.64, handbrakeForce: 5900 }, steering: VEHICLE.steering, assist: { slipStart: 0.07, yawDamping: 6500, alignment: 11200, maxTorque: 11200 },
    },
    bonnet: { x: 0, y: 1.25, z: -0.98 }, cockpit: { x: -0.4, y: 1.13, z: 0.24 }, helm: [-0.3972, 0.8999, -0.2664, 0.376, 0.927, 0.166], tail: 1.2, paint: [0.012, 0.062, 0.036], voice: { bright: 0.95, whistle: 1.5, rasp: [240, 4], engine: 'v8t' },
  },
  countach: {
    id: 'countach', plate: 'REV 2021', name: 'Lamborghini Countach LPI 800-4', short: 'Countach', model: 'countach', maker: 'Lamborghini', blurb: 'A V12 behind your head and all-wheel drive, the fastest car here.', layout: 'V12, behind the driver', measured: { stock: { to100: 3.10, top: 340 }, street: { to100: 2.42, top: 392 } },
    body: { wheelbase: 2.7, wheels: wheels(0.862, 0.855, 1.35, 0.323, 0.354), noseZ: -2.485, tailZ: 2.186, halfWidth: 1.035, height: 1.084, cabin: [0.62, -1.0, 0.8] },
    physics: {
      // 57% of the weight sits on the rear axle.
      mass: 1770, originHeight: 0.5, com: { x: 0, y: -0.09, z: 0.19 }, inertia: { x: 2300, y: 2600, z: 640 },
      suspension: { ...VEHICLE.suspension, ride: 1.71 },
      tyre: { muFront: 1.22, muRear: 1.34, corneringFront: 88000, corneringRear: 182000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 380], [2500, 560], [4500, 660], [6750, 720], [8500, 645], [8800, 600], [9000, 0]],
        ratios: [3.91, 2.44, 1.81, 1.46, 1.19, 0.97, 0.84], reverseRatio: 2.93, finalDrive: 3.54, efficiency: 0.86,
        idleRpm: 950, redline: 8700, limiterRpm: 8800, launchRpm: 3800, inertia: 0.07, shiftTime: 0.07, shiftCooldown: 0.32, engineBrakeBase: 28, engineBrakePerRpm: 0.0125, topSpeed: 350 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0.34, map: { start: 5200, up: [3000, 4900], down: [4800, 3400, 1600, 2300], limit: [7100, 7800] },
      },
      aero: { rho: 1.225, cdA: 0.7, clA: 0.12 }, rollingResistance: 0.013,
      brakes: { maxForce: 22300, frontShare: 0.56, handbrakeForce: 5600 }, steering: VEHICLE.steering, assist: VEHICLE.assist,
    },
    bonnet: { x: 0, y: 0.97, z: -1.2 }, cockpit: null, tail: 1.2, caliper: [0.5, 0.012, 0.01], paint: [0.62, 0.63, 0.64], voice: { bright: 1.35, whistle: 0, rasp: [1900, 5], engine: 'v12' },
  },
  stradale: {
    id: 'stradale', plate: 'REV 1967', name: 'Alfa Romeo 33 Stradale', short: '33 Stradale', model: 'stradale', maker: 'Alfa Romeo', blurb: 'A road-going racer from 1967: small V8, 9000 rpm, almost no weight.', layout: 'V8, behind the driver', measured: { stock: { to100: 6.08, top: 248 }, street: { to100: 4.52, top: 269 } },
    body: { wheelbase: 2.35, wheels: wheels(0.6685, 0.709, 1.175, 0.3143, 0.3233), noseZ: -2.025, tailZ: 1.909, halfWidth: 0.846, height: 1.037, cabin: [0.5, -0.75, 1.1] },
    physics: {
      mass: 850, originHeight: 0.5, com: { x: 0, y: -0.1, z: 0.16 }, inertia: { x: 980, y: 1100, z: 330 },
      suspension: { ...VEHICLE.suspension, ride: 1.48 },
      tyre: { muFront: 0.92, muRear: 0.98, corneringFront: 34000, corneringRear: 64000, peakSlip: 0.09 },
      drivetrain: {
        torqueCurve: [[900, 90], [3000, 150], [5000, 185], [7000, 206], [8800, 183], [9200, 170], [9500, 0]],
        ratios: [2.6, 1.78, 1.36, 1.11, 0.96, 0.84], reverseRatio: 2.6, finalDrive: 4.9, efficiency: 0.8,
        idleRpm: 1100, redline: 9000, limiterRpm: 9200, launchRpm: 3600, inertia: 0.07, shiftTime: 0.2, shiftCooldown: 0.45, engineBrakeBase: 9, engineBrakePerRpm: 0.0045, topSpeed: 260 / 3.6, reverseSpeed: 38 / 3.6,
        frontDrive: 0, map: { start: 5600, up: [3800, 4500], down: [5300, 3800, 2200, 2400], limit: [7500, 8200] },
      },
      aero: { rho: 1.225, cdA: 0.52, clA: 0.12 }, rollingResistance: 0.015,
      brakes: { maxForce: 7900, frontShare: 0.56, handbrakeForce: 2600 }, steering: VEHICLE.steering, assist: { slipStart: 0.07, yawDamping: 2500, alignment: 4300, maxTorque: 4300 },
    },
    bonnet: { x: 0, y: 0.92, z: -0.85 }, cockpit: { x: -0.3, y: 0.85, z: 0.2 }, helm: [-0.2771, 0.6535, -0.3483, 0.19, 0.982, 0.144], tail: 1.6, paint: [0.36, 0.008, 0.006], voice: { bright: 1.15, whistle: 0, rasp: [1300, 5], engine: 'flat8' },
  },
};
