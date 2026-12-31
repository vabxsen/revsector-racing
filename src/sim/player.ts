import { CARS } from '../config/cars';
import type { CarSpec } from '../config/cars';
import { Drivetrain } from './drivetrain';
import { curveOf, grip, slipFor } from './tyre';
import type { TyreSpec } from './tyre';
import type { DriveInput } from './input';
import { approach, clamp, rotate } from './math';
import type { Footprint, Quat, Vec3 } from './math';
import { G, RAPIER, RAY_GROUPS, groups } from './world';
import { bump } from './road';
import type { PhysicsWorld } from './world';

const g = 9.81;
const DEG = Math.PI / 180;
/** Wheel spin is stiff at low speed, so it is solved in finer steps than the body. */
const SUBSTEPS = 4;
/** Below this speed slip is measured against this speed. */
const MIN_ROLL = 3;
const LOCK = Math.tan(33 * DEG);
interface Wheel {
  x: number; z: number; mountY: number; radius: number; front: boolean; side: number; tyre: TyreSpec;
  /** Static load, spring rate and damping, per wheel. */
  load: number; spring: number; bumpDamp: number; reboundDamp: number; inertia: number;
  omega: number; squeeze: number; force: number; down: boolean;
  /** Normalised slips: 1 is the peak of the tyre. */
  long: number; lat: number;
}

export type Assist = 'standard' | 'raw';

/** Everything presentation needs about the car, sampled after a physics step. */
export interface CarPose {
  pos: Vec3; rot: Quat;
  /** Road wheel angle in radians, positive to the left (about +Y). */
  steer: number;
  /** Hub travel from the resting position, positive in compression. */
  travel: [number, number, number, number];
  /** Accumulated forward rotation in radians. */
  spin: [number, number, number, number];
}
export const newCarPose = (): CarPose => ({
  pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 }, steer: 0, travel: [0, 0, 0, 0], spin: [0, 0, 0, 0],
});
export function copyCarPose(a: CarPose, b: CarPose): void {
  b.pos.x = a.pos.x; b.pos.y = a.pos.y; b.pos.z = a.pos.z;
  b.rot.x = a.rot.x; b.rot.y = a.rot.y; b.rot.z = a.rot.z; b.rot.w = a.rot.w;
  b.steer = a.steer;
  for (let i = 0; i < 4; i++) { b.travel[i] = a.travel[i]!; b.spin[i] = a.spin[i]!; }
}

export class PlayerCar {
  readonly body: RAPIER.RigidBody;
  readonly colliders: RAPIER.Collider[];
  readonly drivetrain: Drivetrain;
  readonly prev = newCarPose();
  readonly pose = newCarPose();

  assist: Assist = 'standard';
  /** After a crash nobody drives: the wheels are locked, point straight on and slide the same way in every direction. */
  lost = false;
  /** Signed speed along the nose and to the right, m/s. */
  forwardSpeed = 0;
  lateralSpeed = 0;
  /** Actual ground speed, m/s. */
  speed = 0;
  yawRate = 0;
  accel = 0;
  steerInput = 0;
  wheelsDown = 0;
  braking = false;
  reversing = false;
  handbrake = false;
  /** Hardest-working tyre: 1 is the limit of grip, more is sliding. */
  slip = 0;
  /** Angle between the car's path and the road, radians, positive when heading right. The game sets it while a keyboard driver's hands are off the keys, otherwise null. */
  drift: number | null = null;
  /** Smoothed acceleration felt in the car, m/s2: forwards, to the right and upwards. */
  readonly felt = { long: 0, lat: 0, up: 0 };
  /** Rises when a wheel crosses a joint or patch, for sound and camera. */
  rumble = 0;
  readonly fwd: Vec3 = { x: 0, y: 0, z: -1 };
  readonly right: Vec3 = { x: 1, y: 0, z: 0 };
  readonly up: Vec3 = { x: 0, y: 1, z: 0 };
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  readonly footprint: Footprint;

  private readonly wheels: Wheel[];
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly antiRoll: [number, number];
  private brakeArmed = false;
  private readonly tmp: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private readonly physics: PhysicsWorld, readonly spec: CarSpec = CARS.m4) {
    const V = spec.physics, B = spec.body;
    this.drivetrain = new Drivetrain(V.drivetrain);
    this.footprint = { x: 0, z: 0, fx: 0, fz: -1, front: -B.noseZ, back: B.tailZ, half: B.halfWidth };
    const { world } = physics;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, V.originHeight, 0).setCcdEnabled(true).setCanSleep(false)
      .setAdditionalMassProperties(V.mass, V.com, V.inertia, { x: 0, y: 0, z: 0, w: 1 }));

    // Zero-density compound hull. All mass comes from the explicit properties above.
    const H = V.originHeight;
    const hull = (halfX: number, y0: number, y1: number, z0: number, z1: number, r: number): RAPIER.Collider =>
      world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfX - r, (y1 - y0) / 2 - r, (z1 - z0) / 2 - r, r)
        .setTranslation(0, (y0 + y1) / 2 - H, (z0 + z1) / 2).setDensity(0).setFriction(0.2).setRestitution(0.08)
        .setCollisionGroups(groups(G.player, G.road | G.wall | G.traffic))
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), this.body);
    this.colliders = [
      hull(B.halfWidth, 0.2, 0.92, B.noseZ, B.tailZ, 0.12),
      hull(B.cabin[0], 0.8, B.height, B.cabin[1], B.cabin[2], 0.15),
    ];

    // Springs come from a ride frequency, dampers from a damping ratio, as they do on a real car.
    const S = V.suspension, T = V.tyre, a = V.com.z - B.wheels[0]!.z, b = B.wheels[2]!.z - V.com.z, frontShare = b / (a + b);
    const rate = (corner: number, hz: number): number => corner * (2 * Math.PI * hz) ** 2;
    this.wheels = B.wheels.map((w, i) => {
      const front = i < 2, corner = V.mass * (front ? frontShare : 1 - frontShare) / 2, load = corner * g, spring = rate(corner, S.ride * (front ? 1 : 1.1)), critical = 2 * Math.sqrt(spring * corner);
      const mu = front ? T.muFront : T.muRear, stiffness = front ? T.corneringFront : T.corneringRear;
      return { x: w.x, z: w.z, mountY: w.radius + S.restLength - H, radius: w.radius, front, side: i % 2 ? 1 : -1, tyre: { mu, load, peakX: T.peakSlip, peakY: (2 * mu * load) / stiffness }, load, spring, bumpDamp: critical * S.bump, reboundDamp: critical * S.rebound, inertia: 0.5 * 24 * w.radius ** 2 + 0.35, omega: 0, squeeze: 0, force: load, down: true, long: 0, lat: 0 };
    });
    this.antiRoll = [this.wheels[0]!.spring * S.antiRollFront, this.wheels[2]!.spring * S.antiRollRear];
    this.sync();
    copyCarPose(this.pose, this.prev);
  }

  /** Places the car on its wheels. y is the ground height. */
  place(x: number, y: number, z: number, rot: Quat, speed: number): void {
    speed ||= 0.01; // From an exact standstill the physics engine returns NaN wheel angles, and the wheels vanish.
    rotate(rot, { x: 0, y: 0, z: -1 }, this.fwd);
    rotate(rot, { x: 0, y: 1, z: 0 }, this.up);
    const h = this.spec.physics.originHeight;
    this.body.setTranslation({ x: x + this.up.x * h, y: y + this.up.y * h, z: z + this.up.z * h }, true);
    this.body.setRotation(rot, true);
    this.body.setLinvel({ x: this.fwd.x * speed, y: this.fwd.y * speed, z: this.fwd.z * speed }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.resetForces(true); this.body.resetTorques(true);
    this.steerInput = 0; this.reversing = false; this.brakeArmed = false; this.accel = 0;
    this.drivetrain.reset(speed, this.spec.body.wheels[2]!.radius);
    this.wheels.forEach((w, i) => { this.pose.travel[i] = 0; w.omega = speed / w.radius; w.squeeze = 0; w.force = w.load; w.long = w.lat = 0; }); this.felt.long = this.felt.lat = this.felt.up = 0;
    this.pose.steer = 0;
    this.sync();
    copyCarPose(this.pose, this.prev);
  }

  savePrevious(): void { copyCarPose(this.pose, this.prev); }
  /** Turns the car about its own height axis, rad/s, positive to the left. */
  twist(rate: number): void { const w = this.body.angvel(), u = this.up; this.body.setAngvel({ x: w.x + u.x * rate, y: w.y + u.y * rate, z: w.z + u.z * rate }, true); }

  /** Applies controls and tyre forces. Must run before world.step with the same dt. */
  update(dt: number, input: DriveInput): void {
    const { drivetrain } = this, V = this.spec.physics;
    const v = this.forwardSpeed, abs = Math.abs(v);

    // Reverse needs a fresh press after the car has come to rest.
    let throttle = clamp(input.throttle, 0, 1), brake = clamp(input.brake, 0, 1);
    if (brake < 0.05 && abs < 0.8) this.brakeArmed = true;
    if (abs > 2.5) this.brakeArmed = false;
    if (!this.reversing && this.brakeArmed && brake > 0.3 && throttle < 0.05 && abs < 0.8) { this.reversing = true; drivetrain.setReverse(true); }
    if (this.reversing && throttle > 0.05 && v > -0.6) { this.reversing = false; this.brakeArmed = false; drivetrain.setReverse(false); }
    if (this.reversing) [throttle, brake] = [brake, throttle];
    if (brake > 0.02) throttle = 0;
    this.braking = brake > 0.02; this.handbrake = input.handbrake;

    // Keys are turned into a hand movement: quick to turn in, quicker to let go, quickest to counter.
    const target = clamp(input.steer, -1, 1), S = V.steering;
    let rate: number = S.analogRate;
    if (!input.analog) {
      const opposite = target !== 0 && Math.sign(target) !== Math.sign(this.steerInput) && this.steerInput !== 0;
      rate = opposite ? S.counter : target === 0 ? S.release : abs > 40 ? S.riseFast : S.rise;
    }
    this.steerInput = approach(this.steerInput, target, rate * dt);
    const angle = this.lost ? 0 : this.steerAngle(v, input.handbrake); this.pose.steer = -angle;

    this.springs(dt);
    const driven = V.drivetrain.frontDrive, W = this.wheels, help = this.assist === 'standard';
    // The engine turns at the speed of the driven wheels, so it flares when they spin and dies when they lock.
    let axle = 0; for (const w of W) axle += w.omega * w.radius * (w.front ? driven : 1 - driven) / 2;
    const drive = drivetrain.update(dt, axle, throttle, this.braking, this.spec.body.wheels[2]!.radius);
    const ratio = drivetrain.shiftTimer > 0 ? 0 : drivetrain.ratio(), rotor = V.drivetrain.inertia * ratio * ratio;
    const com = this.body.worldCom(), lin = this.body.linvel(), ang = this.body.angvel();
    let worst = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i]!;
      const share = (w.front ? driven : 1 - driven) / 2, other = W[i ^ 1]!, J = w.inertia + rotor * share;
      let torque = drive.force * w.radius * share, engineDrag = drive.drag * w.radius * share;
      const wanted = V.brakes.maxForce * (w.front ? V.brakes.frontShare : 1 - V.brakes.frontShare) * brake * 0.5 * w.radius;
      if (!w.down) { w.omega = this.spin(w.omega, torque / J, (wanted + engineDrag) / J, dt); w.force = w.long = w.lat = 0; continue; }
      // Contact patch: where it is, how fast it moves over the road and which way the wheel points.
      const p = this.contact[i]!, n = this.normal[i]!, sn = w.front ? Math.sin(angle) : 0, cs = w.front ? Math.cos(angle) : 1;
      let fx = this.fwd.x * cs + this.right.x * sn, fy = this.fwd.y * cs + this.right.y * sn, fz = this.fwd.z * cs + this.right.z * sn;
      const dn = fx * n.x + fy * n.y + fz * n.z; fx -= n.x * dn; fy -= n.y * dn; fz -= n.z * dn; const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
      const rx = fy * n.z - fz * n.y, ry = fz * n.x - fx * n.z, rz = fx * n.y - fy * n.x;
      const ax = p.x - com.x, ay = p.y - com.y, az = p.z - com.z;
      const ux = lin.x + ang.y * az - ang.z * ay, uy = lin.y + ang.z * ax - ang.x * az, uz = lin.z + ang.x * ay - ang.y * ax;
      const vx = ux * fx + uy * fy + uz * fz, vy = ux * rx + uy * ry + uz * rz;
      const peak = grip(w.tyre, w.force) * w.force * (this.lost ? 0.72 : 1), roll = Math.max(Math.abs(vx), MIN_ROLL), latSlip = -vy / roll / w.tyre.peakY;
      // What the tyre has left for driving and braking once cornering has taken its part.
      const left = Math.sqrt(Math.max(0.12, 1 - curveOf(Math.min(1, Math.abs(latSlip))) ** 2 * 0.9)) * peak * w.radius;
      let stop = wanted;
      if (help && !input.handbrake) { // Anti-lock and traction control: hold the tyre at its peak, and back off hard if it goes past.
        if (abs > 1.5) stop = Math.min(stop, left * (w.long < -1.05 ? 0.55 : 0.985)); torque = clamp(torque, -left, left * (w.long > 1.1 ? 0.5 : 0.985) + Math.max(0, J * this.accel / w.radius)); }
      if (input.handbrake && !w.front) { torque = 0; stop = Math.max(stop, V.brakes.handbrakeForce * w.radius); }
      if (this.lost) { torque = 0; stop = 1e5; }
      if (throttle === 0 && brake === 0 && abs < 0.4) stop = Math.max(stop, 900);
      let sumX = 0, sumY = 0; const h = dt / SUBSTEPS, stiff = (2 * peak * w.radius * w.radius) / (w.tyre.peakX * roll);
      for (let k = 0; k < SUBSTEPS; k++) {
        const long = (w.omega * w.radius - vx) / roll / w.tyre.peakX, all = Math.hypot(long, latSlip) || 1e-6, f = (peak * curveOf(all)) / all;
        const Fx = f * long; sumX += Fx; sumY += f * latSlip; w.long = long; w.lat = latSlip;
        // Limited-slip coupling between the two wheels of a driven axle.
        const lock = share > 0 ? clamp((other.omega - w.omega) * 90, -700, 700) : 0, slope = all < 1 ? stiff : 0;
        w.omega += (h * (torque + lock - Fx * w.radius)) / (J + h * slope);
        w.omega = this.spin(w.omega, 0, (stop + engineDrag) / (J + h * slope), h);
      }
      const jx = (sumX / SUBSTEPS) * dt, jy = (sumY / SUBSTEPS) * dt, jn = w.force * dt;
      this.tmp.x = fx * jx + rx * jy + n.x * jn; this.tmp.y = fy * jx + ry * jy + n.y * jn; this.tmp.z = fz * jx + rz * jy + n.z * jn;
      this.body.applyImpulseAtPoint(this.tmp, p, true);
      worst = Math.max(worst, abs > 1.5 ? Math.hypot(w.long * 0.9, w.lat) : 0);
    }
    this.slip += (worst - this.slip) * Math.min(1, dt * 14);

    // Air drag and rolling loss oppose velocity. Downforce presses the body on to its springs.
    const vel = this.velocity;
    if (this.speed > 0.05) {
      const q = 0.5 * V.aero.rho * this.speed * this.speed, loss = q * V.aero.cdA + V.rollingResistance * V.mass * g * Math.min(1, this.speed);
      const j = -Math.min(loss * dt, V.mass * this.speed) / this.speed, press = -q * V.aero.clA * dt;
      this.tmp.x = vel.x * j + this.up.x * press; this.tmp.y = vel.y * j + this.up.y * press; this.tmp.z = vel.z * j + this.up.z * press;
      this.body.applyImpulse(this.tmp, true);
    }
    // Standard assist adds a little yaw damping once the car is really sliding.
    if (help && !this.lost && !input.handbrake && v > 8 && this.wheelsDown > 2) {
      const beta = Math.atan2(this.lateralSpeed, v), excess = Math.abs(beta) - V.assist.slipStart;
      if (excess > 0) { const t = clamp(-V.assist.yawDamping * this.yawRate - Math.sign(beta) * excess * V.assist.alignment * 3, -V.assist.maxTorque, V.assist.maxTorque) * dt; this.tmp.x = this.up.x * t; this.tmp.y = this.up.y * t; this.tmp.z = this.up.z * t; this.body.applyTorqueImpulse(this.tmp, true); }
    }
  }

  private readonly contact: Vec3[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0 }));
  private readonly normal: Vec3[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 1, z: 0 }));

  /** Adds torque, then lets friction slow the wheel without ever reversing it. */
  private spin(omega: number, push: number, drag: number, dt: number): number { const o = omega + push * dt, d = drag * dt; return Math.abs(o) <= d ? 0 : o - Math.sign(o) * d; }

  /** Tightest curve full steering asks for at this speed, 1/m. */
  private tightest(speed: number): number { const T = this.spec.physics.tyre, v = Math.max(1, Math.abs(speed)); return Math.min(LOCK / this.spec.body.wheelbase, (this.spec.physics.steering.reach * Math.min(T.muFront, T.muRear) * g) / (v * v)); }
  /** Steering input that follows a curve of this curvature, positive to the right. */
  steerFor(curvature: number): number { return clamp(curvature / this.tightest(this.speed), -1, 1); }

  /**
   * Turns the steering input into a front wheel angle, positive to the right. The input asks for a
   * cornering force. The front wheels are pointed so that their tyres deliver it, measured from the
   * way the front axle is really moving. That is what a good driver's hands do, slides included.
   */
  private steerAngle(v: number, sliding: boolean): number {
    const V = this.spec.physics, L = this.spec.body.wheelbase, raw = this.assist === 'raw', curve = this.steerInput * this.tightest(v);
    if (v < 4) return Math.atan(this.steerInput * LOCK);
    const f = this.wheels[0]!, reachF = V.com.z - f.z, limit = f.tyre.mu * g, yaw = -this.yawRate;
    let want = curve * v * v; want += (want - yaw * v) * (raw ? 0.12 : sliding ? 0.1 : 0.5); // Leads the turn, then settles it.
    if (this.drift !== null && !raw && !sliding) want -= clamp(this.drift * v * 1.7, -5.5, 5.5); // Hands off: ease back parallel to the road.
    const slip = slipFor(want / limit) * Math.sign(want) * f.tyre.peakY * (raw ? 1.08 : 1), travel = (this.lateralSpeed + yaw * reachF) / Math.max(4, v);
    const smart = Math.atan(slip) + Math.atan(travel), plain = Math.atan(curve * L) + Math.atan(slip) * 0.45, low = clamp((v - 4) / 7, 0, 1);
    return clamp(plain + (smart - plain) * low, -33 * DEG, 33 * DEG);
  }

  /** Finds the road under each wheel and works out how hard it pushes back. */
  private springs(dt: number): void {
    const S = this.spec.physics.suspension, p = this.body.translation(), lin = this.body.linvel(), ang = this.body.angvel(), com = this.body.worldCom(), W = this.wheels, last = this.rumble; let shock = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i]!, o = this.ray.origin, d = this.ray.dir, u = this.up, r = this.right, f = this.fwd, c = this.contact[i]!, n = this.normal[i]!;
      o.x = p.x + r.x * w.x + u.x * w.mountY - f.x * w.z; o.y = p.y + r.y * w.x + u.y * w.mountY - f.y * w.z; o.z = p.z + r.z * w.x + u.z * w.mountY - f.z * w.z;
      d.x = -u.x; d.y = -u.y; d.z = -u.z;
      const reach = S.restLength + S.travel + w.radius, hit = this.physics.world.castRayAndGetNormal(this.ray, reach, true, undefined, RAY_GROUPS);
      if (!hit) { w.down = false; w.squeeze = -S.travel; w.force = 0; continue; }
      const t = hit.timeOfImpact; c.x = o.x + d.x * t; c.y = o.y + d.y * t; c.z = o.z + d.z * t; n.x = hit.normal.x; n.y = hit.normal.y; n.z = hit.normal.z; if (n.y < 0) { n.x = -n.x; n.y = -n.y; n.z = -n.z; }
      const rough = bump(c.x, c.z), squeeze = S.restLength + w.radius - t + rough, ax = c.x - com.x, ay = c.y - com.y, az = c.z - com.z;
      const vy = (lin.x + ang.y * az - ang.z * ay) * u.x + (lin.y + ang.z * ax - ang.x * az) * u.y + (lin.z + ang.x * ay - ang.y * ax) * u.z;
      // The measured change in length also feels the road rising and falling, so bumps reach the dampers.
      const closing = -vy + clamp((squeeze - w.squeeze) / dt + vy, -0.35, 0.35) * 0.6;
      w.down = true; w.squeeze = squeeze;
      const stop = Math.max(0, squeeze - S.bumpStop) * w.spring * 7;
      w.force = w.load + w.spring * squeeze + stop + closing * (closing > 0 ? w.bumpDamp : w.reboundDamp); shock = Math.max(shock, Math.abs(rough));
    }
    for (const [a, b, k] of [[0, 1, this.antiRoll[0]], [2, 3, this.antiRoll[1]]] as const) { const x = (W[a]!.squeeze - W[b]!.squeeze) * k; W[a]!.force += x; W[b]!.force -= x; }
    for (const w of W) w.force = w.down ? clamp(w.force, 0, S.maxForce) : 0;
    this.rumble = Math.max(shock, last - dt * 0.03);
  }

  /** Reads back state after world.step. */
  afterStep(dt: number): void {
    const x = this.velocity.x, y = this.velocity.y, z = this.velocity.z, before = this.forwardSpeed;
    this.sync();
    const dx = (this.velocity.x - x) / dt, dy = (this.velocity.y - y) / dt, dz = (this.velocity.z - z) / dt, k = Math.min(1, dt * 16), F = this.felt;
    F.long += (clamp(dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z, -30, 30) - F.long) * k; F.lat += (clamp(dx * this.right.x + dy * this.right.y + dz * this.right.z, -30, 30) - F.lat) * k; F.up += (clamp(dy, -30, 30) - F.up) * k;
    this.accel += ((this.forwardSpeed - before) / dt - this.accel) * Math.min(1, dt * 12);
    let down = 0;
    this.wheels.forEach((w, i) => { if (w.down) down++; this.pose.travel[i] = clamp(w.squeeze, -this.spec.physics.suspension.travel, 0.11); this.pose.spin[i]! += w.omega * dt; });
    this.wheelsDown = down;
  }

  private sync(): void {
    const t = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel();
    const p = this.pose;
    p.pos.x = t.x; p.pos.y = t.y; p.pos.z = t.z;
    p.rot.x = r.x; p.rot.y = r.y; p.rot.z = r.z; p.rot.w = r.w;
    rotate(p.rot, FORWARD, this.fwd); rotate(p.rot, RIGHT, this.right); rotate(p.rot, UP, this.up);
    this.velocity.x = v.x; this.velocity.y = v.y; this.velocity.z = v.z;
    this.forwardSpeed = v.x * this.fwd.x + v.y * this.fwd.y + v.z * this.fwd.z;
    this.lateralSpeed = v.x * this.right.x + v.y * this.right.y + v.z * this.right.z;
    this.speed = Math.hypot(v.x, v.y, v.z);
    this.yawRate = w.x * this.up.x + w.y * this.up.y + w.z * this.up.z;
    const f = this.footprint, n = 1 / (Math.hypot(this.fwd.x, this.fwd.z) || 1);
    f.x = t.x; f.z = t.z; f.fx = this.fwd.x * n; f.fz = this.fwd.z * n;
  }

  wheelContact(i: number): boolean { return this.wheels[i]!.down; }
  /** Normalised slip of one tyre: 1 is the limit. */
  wheelSlip(i: number): number { const w = this.wheels[i]!; return w.down ? Math.hypot(w.long, w.lat) : 0; }
  wheelLoad(i: number): number { return this.wheels[i]!.force; }
  dispose(): void { this.physics.world.removeRigidBody(this.body); }
}
const FORWARD: Vec3 = { x: 0, y: 0, z: -1 }, RIGHT: Vec3 = { x: 1, y: 0, z: 0 }, UP: Vec3 = { x: 0, y: 1, z: 0 };
