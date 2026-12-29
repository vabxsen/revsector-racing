import { CARS } from '../config/cars';
import type { DriveSpec } from '../config/cars';
import { approach, clamp, curve } from './math';

const RPM = 60 / (2 * Math.PI);

export interface DriveOutput { /** Signed axle force in newtons, before traction limits. */ force: number; /** Retarding force from a closed throttle. */ drag: number; }

/** Automatic gearbox with launch slip, torque cut, hysteresis and kickdown. */
export class Drivetrain {
  gear = 1; // -1 reverse, 1 up forward
  rpm: number;
  /** Turbo pressure from 0 to 1. Always 1 without a laggy turbo. */
  boost = 1;
  /** Above zero while torque is cut. */
  shiftTimer = 0;
  shifts = 0;
  load = 0;
  limiting = false;
  private cooldown = 0;
  private readonly out: DriveOutput = { force: 0, drag: 0 };

  constructor(readonly spec: DriveSpec = CARS.m4.physics.drivetrain) { this.rpm = spec.idleRpm; }

  ratio(gear = this.gear): number { const D = this.spec; return (gear < 0 ? D.reverseRatio : D.ratios[gear - 1]!) * D.finalDrive; }
  wheelRpm(speed: number, radius: number, gear = this.gear): number { return (Math.abs(speed) / radius) * this.ratio(gear) * RPM; }

  reset(speed: number, radius: number): void {
    const D = this.spec; this.boost = D.turbo ? 0 : 1;
    this.gear = 1; this.shiftTimer = 0; this.cooldown = 0; this.load = 0; this.limiting = false;
    while (this.gear < D.ratios.length && this.wheelRpm(speed, radius) > D.map.start) this.gear++;
    this.rpm = Math.max(D.idleRpm, this.wheelRpm(speed, radius));
  }

  setReverse(on: boolean): void {
    if (on === this.gear < 0) return;
    this.gear = on ? -1 : 1; this.shiftTimer = this.spec.shiftTime; this.shifts++;
  }

  private shift(to: number): void {
    this.gear = to; this.shiftTimer = this.spec.shiftTime; this.cooldown = this.spec.shiftCooldown; this.shifts++;
  }

  update(dt: number, speed: number, throttle: number, braking: boolean, radius: number): DriveOutput {
    const D = this.spec;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const coupled = this.wheelRpm(speed, radius);

    if (this.gear > 0 && this.shiftTimer === 0 && this.cooldown === 0) {
      const top = D.ratios.length;
      const up = throttle > 0.85 ? D.redline - 80 : D.map.up[0] + throttle * D.map.up[1];
      if (this.gear < top && coupled > up && !(braking && coupled < D.redline - 80)) {
        // Hold the gear when the next one would immediately ask for a downshift.
        if (this.wheelRpm(speed, radius, this.gear + 1) > this.downPoint(throttle, braking) + 250) this.shift(this.gear + 1);
      } else if (this.gear > 1 && coupled < this.downPoint(throttle, braking)) {
        let target = this.gear - 1;
        // Kickdown may skip gears, but never past a safe engine speed.
        while (throttle > 0.9 && target > 1 && this.wheelRpm(speed, radius, target - 1) < D.map.limit[0]) target--;
        if (this.wheelRpm(speed, radius, target) < D.map.limit[1]) this.shift(target);
      }
    }

    const wheel = this.wheelRpm(speed, radius);
    const slip = Math.abs(this.gear) === 1 ? D.idleRpm + (D.launchRpm - D.idleRpm) * throttle : D.idleRpm;
    const target = clamp(Math.max(wheel, slip), D.idleRpm, D.limiterRpm + 100);
    this.rpm = approach(this.rpm, target, (this.shiftTimer > 0 ? 16000 : 26000) * dt);

    this.limiting = wheel > D.limiterRpm;
    const cut = this.shiftTimer > 0 || this.limiting;
    const cap = this.gear < 0 ? D.reverseSpeed : D.topSpeed;
    const governor = clamp((cap - Math.abs(speed)) / 2.5, 0, 1);
    const drive = cut ? 0 : throttle * governor;
    this.load = approach(this.load, drive, dt * 9);

    if (D.turbo) {
      // Pressure builds with load and engine speed, and falls away faster than it came.
      const want = throttle * clamp((this.rpm - D.turbo.from) / 1200 + 0.15, 0, 1);
      this.boost += (want - this.boost) * (1 - Math.exp(-dt / (want > this.boost ? D.turbo.lag : 0.3)));
    }
    const torque = curve(D.torqueCurve, Math.max(this.rpm, D.idleRpm)) * (D.turbo ? D.turbo.base + (1 - D.turbo.base) * this.boost : 1);
    this.out.force = (Math.sign(this.gear) * torque * drive * this.ratio() * D.efficiency) / radius;
    const closed = (1 - throttle) * (this.shiftTimer > 0 ? 0.3 : 1);
    this.out.drag = wheel > 1000 ? (closed * (D.engineBrakeBase + D.engineBrakePerRpm * wheel) * this.ratio()) / radius : 0;
    return this.out;
  }

  private downPoint(throttle: number, braking: boolean): number {
    const [full, brake, base, gain] = this.spec.map.down;
    if (throttle > 0.9) return full;
    if (braking) return brake;
    return base + throttle * gain;
  }
}
