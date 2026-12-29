import type { DriveInput } from './input';
import { clamp } from './math';
import type { PlayerCar } from './player';
import { LANE_CENTERS, newPose, sampleRoad } from './road';
import type { Traffic } from './traffic';

const aim = newPose();

/**
 * Drives through the same inputs as a person. Used behind the menu and results, and for
 * scripted runs. It is never active while the player is driving.
 */
export class Autopilot {
  lane = 2;
  /** Seconds spent going nowhere. */
  idle = 0;
  private hold = 0;
  reset(lane = 2): void { this.lane = lane; this.hold = 0; this.idle = 0; }
  /** Nose-in against a barrier or wreck. A person would press R here. */
  get wedged(): boolean { return this.idle > 3; }

  drive(dt: number, car: PlayerCar, s: number, d: number, traffic: Traffic, targetSpeed: number, out: DriveInput, weave = true): void {
    this.hold -= dt; this.idle = car.speed < 2 ? this.idle + dt : 0;
    const room = (lane: number, from: number): number => {
      let best = 400;
      for (const v of traffic.vehicles) {
        if (!v.active || Math.abs(v.d - LANE_CENTERS[lane]!) > 2.9 && v.targetLane !== lane) continue;
        const gap = v.rel - 4.8 - v.spec.length / 2 + 2.4;
        if (v.rel > from) best = Math.min(best, gap);
      }
      return best;
    };
    const ahead = room(this.lane, 0);
    if (weave && this.hold <= 0 && ahead < 30 + car.speed * 1.8) {
      let pick = this.lane, most = ahead + 25;
      for (const lane of [this.lane - 1, this.lane + 1]) {
        if (lane < 0 || lane > 3) continue;
        const r = room(lane, -9);
        if (r > most) { most = r; pick = lane; }
      }
      if (pick !== this.lane) { this.lane = pick; this.hold = 1.4; }
    }
    const look = 12 + car.speed * 0.62;
    sampleRoad(s + look, LANE_CENTERS[this.lane]!, aim);
    const dx = aim.x - car.pose.pos.x, dz = aim.z - car.pose.pos.z;
    const side = dx * car.right.x + dz * car.right.z, along = dx * car.fwd.x + dz * car.fwd.z;
    // Pure pursuit curvature turned back into a share of the available steering angle.
    const curvature = (2 * side) / (side * side + along * along);
    out.steer = clamp(car.steerFor(curvature * 1.02), -1, 1);
    out.analog = true; out.handbrake = false;
    let want = targetSpeed;
    if (ahead < 200) { let lead = 60; for (const v of traffic.vehicles) if (v.active && v.rel > 0 && v.rel < 200 && Math.abs(v.d - d) < 2.6) lead = Math.min(lead, v.v + Math.max(0, v.rel - 14) * 0.35); want = Math.min(want, lead); }
    const err = want - car.speed;
    out.throttle = clamp(0.14 + err * 0.35, 0, 1);
    out.brake = err < -2.5 ? clamp((-err - 2.5) * 0.16, 0, 1) : 0;
  }
}
