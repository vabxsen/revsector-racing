import * as THREE from 'three';
import { CAMERA } from '../config/camera';
import type { CameraMode } from '../config/camera';
import { CARS } from '../config/cars';
import type { CarSpec } from '../config/cars';
import { clamp } from '../sim/math';
import { EDGE, newPose, project, sampleRoad } from '../sim/road';

export interface CameraSettings { fov: number; shake: number; reducedMotion: boolean; /** Share of the widening with speed, 0 to 1. */ speedEffects: number; }
/** Still compositions behind the menus. Angles are around the car from directly behind, positive towards its right. */
export type Shot = 'gate' | 'hero' | 'ring' | 'inspect' | 'place' | 'paint' | 'wheel' | 'glass' | 'plate';
/** Shots the driver can walk round. */
const TURNS: ReadonlySet<Shot> = new Set(['inspect', 'paint', 'wheel', 'glass', 'plate']);
interface Frame { yaw: number; height: number; dist: number; aim: number; fov: number; /** Where the car sits, as a share of the screen from its middle. */ x: number; y: number; /** Looks at a point this far behind the middle of the car, m. */ along: number; }
/** Where the menu ring turns, and the size of the rim in its middle, in units of a 1920 by 1080 screen. The same numbers are in ring.ts and style.css. */
export const RING = { x: 506, y: 134, rim: 296 } as const;
const SHOTS: Record<Exclude<Shot, 'ring'>, Frame> = {
  /** Start screen: square behind the car, which stands above the name of the game. */
  gate: { yaw: 0, height: 0.8, dist: 6.6, aim: 1.05, fov: 46, x: 0, y: -0.1, along: 0 },
  hero: { yaw: -0.56, height: 0.34, dist: 7.1, aim: 0.55, fov: 32, x: 0.15, y: -0.07, along: 0 },
  inspect: { yaw: -2.45, height: 0.8, dist: 7.3, aim: 0.55, fov: 32, x: 0, y: -0.1, along: 0 },
  place: { yaw: -0.2, height: 2.3, dist: 10.5, aim: 1.1, fov: 48, x: 0.24, y: 0.14, along: 0 },
  paint: { yaw: -2.42, height: 1.05, dist: 8.6, aim: 0.6, fov: 32, x: -0.2, y: -0.02, along: 0 },
  wheel: { yaw: -1.86, height: 0.62, dist: 4.4, aim: 0.42, fov: 30, x: -0.2, y: -0.02, along: -1.15 },
  glass: { yaw: -1.2, height: 1.45, dist: 7.4, aim: 0.85, fov: 30, x: -0.2, y: -0.02, along: 0.2 },
  plate: { yaw: -0.3, height: 1.0, dist: 5, aim: 0.75, fov: 30, x: -0.2, y: -0.02, along: 1.6 },
};
const road = newPose(), proj = { s: 0, d: 0 };
const f = new THREE.Vector3(), u = new THREE.Vector3(), target = new THREE.Vector3(), eye = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 0.12, 9000);
  mode: CameraMode = 'chase';
  lookBack = false;
  car: CarSpec = CARS.m4;
  private yaw = 0; private pitch = 0; private widen = 0; private pull = 0; private pullV = 0; private want = 0; private time = 0; private kick = 0; private roll = 0; private surge = 0; private side = 0; private sideV = 0;
  /** Where the driver's head has been pushed to, and how fast it moves. */
  private readonly head = new THREE.Vector3(); private readonly headV = new THREE.Vector3();
  private ready = false;
  private frame: Frame = { ...SHOTS.hero }; private framed = false;
  /** Turning the car over in the inspection view, radians. */
  readonly turn = { yaw: 0, pitch: 0 };
  /** Time since the crash that ended a run, s, and the side it came from. Below zero there is none. */
  private fell = -1; private fellSide = 1; private away = 0;
  crash(side: number): void { this.fell = 0; this.fellSide = side; this.kick = 1; }
  /** 1 when the first picture opens, then down to 0 while the camera swings in to its place. */
  intro = 0;
  snap(): void { this.ready = false; }
  /** The wall of air off a car passed close by: a push away from it. */
  gust(side: number, closing: number, gap: number): void { this.sideV -= side * clamp(closing / 22, 0.2, 1.4) * clamp(1.25 - gap * 0.5, 0.15, 1) * CAMERA.push * 11; }
  impact(intensity: number): void { this.kick = Math.min(1, this.kick + intensity * 0.12); }

  /** Square on the front left wheel through a long lens, so that the ring around it is a true circle for every car. */
  private beside(wide: number): Frame {
    const { body, physics } = this.car, w = body.wheels[0]!, dist = 7.5, near = dist - body.halfWidth, unit = Math.min(wide / (16 / 9), 1) / 1080, height = w.radius + 0.2, sink = 0.5 - physics.originHeight;
    return { yaw: -Math.PI / 2, height: height + sink, dist, aim: height + sink - (0.2 * dist) / near, fov: (Math.atan((w.radius * 0.5) / (RING.rim * unit * near)) * 360) / Math.PI, x: (RING.x * unit) / Math.min(wide, 1.78), y: RING.y * unit, along: w.z };
  }
  /** Glides between the menu compositions. The whole car frame is used, so slopes do not change the picture. */
  still(dt: number, pos: THREE.Vector3, rot: THREE.Quaternion, shot: Shot, calm: boolean): void {
    const cam = this.camera, w = shot === 'ring' ? this.beside(cam.aspect) : SHOTS[shot], c = this.frame, k = !this.framed || calm ? 1 : 1 - Math.exp(-dt * 6.5); this.time += dt; this.framed = true;
    const turn = TURNS.has(shot) ? this.turn : ZERO, wide = cam.aspect, gate = shot === 'gate', narrow = shot === 'ring' ? 1 : gate ? Math.max(1, 1.05 / wide) : Math.max(1, 1.7 / wide);
    c.yaw += wrap(w.yaw + turn.yaw - c.yaw) * k; c.height += (w.height + turn.pitch * 4 - c.height) * k; c.dist += (w.dist * narrow - c.dist) * k;
    for (const n of ['aim', 'fov', 'x', 'y', 'along'] as const) c[n] += (w[n] - c[n]) * k;
    this.intro = calm ? 0 : Math.max(0, this.intro - dt / 2.8); const far = this.intro ** 3, dist = c.dist * (1 + 0.6 * far) * (gate && !calm ? 1 + Math.sin(this.time * 0.22) * 0.025 : 1), rise = c.height + far * (gate ? 0.9 : 1.5);
    const a = c.yaw - (gate ? 0 : far * 1.15) + (calm || gate || shot === 'ring' || TURNS.has(shot) ? 0 : Math.sin(this.time * 0.13) * 0.045), h = Math.sqrt(Math.max(1, dist ** 2 - rise ** 2));
    eye.set(Math.sin(a) * h, rise - 0.5, Math.cos(a) * h + c.along).applyQuaternion(rot).add(pos); target.set(0, c.aim - 0.5, c.along).applyQuaternion(rot).add(pos);
    cam.up.copy(up); cam.position.copy(eye); cam.lookAt(target); cam.fov = c.fov;
    // Sliding the picture keeps the perspective of the car the same wherever it stands on screen.
    cam.setViewOffset(1000 * wide, 1000, -c.x * 1000 * Math.min(wide, 1.78), -c.y * 1000, 1000 * wide, 1000); cam.updateMatrixWorld();
  }
  /** Ends the menu compositions and gives the driving cameras a clean projection. */
  private unframe(): void { this.framed = false; if (this.camera.view?.enabled) this.camera.clearViewOffset(); }
  /** Raises the tracking shot on screen, to leave room for text below. */
  lift = 0;

  /** Low three-quarter shot that drifts slowly, keeping the car right of centre. */
  showcase(dt: number, pos: THREE.Vector3, rot: THREE.Quaternion, s: number, still: boolean): void {
    this.unframe();
    const cam = this.camera; this.time += dt; const t = still ? 0 : this.time;
    f.set(0, 0, -1).applyQuaternion(rot); const yaw = Math.atan2(f.x, -f.z);
    if (!this.ready) { this.yaw = yaw; this.ready = true; } this.yaw += wrap(yaw - this.yaw) * (1 - Math.exp(-dt * 5));
    const a = this.yaw + 0.50 + Math.sin(t * 0.11) * 0.16, R = 7.5 + Math.sin(t * 0.07) * 0.4;
    eye.set(pos.x - Math.sin(a) * R, pos.y + 0.52 + Math.sin(t * 0.09) * 0.12, pos.z + Math.cos(a) * R);
    project(eye.x, eye.z, s, proj); const lim = EDGE - 0.4; sampleRoad(proj.s, clamp(proj.d, -lim, lim), road); if (Math.abs(proj.d) > lim) { eye.x = road.x; eye.z = road.z; }
    eye.y = Math.max(eye.y, road.y + 0.6); const c = Math.cos(a), q = Math.sin(a);
    target.set(pos.x - c * 1.25, pos.y + 0.36, pos.z - q * 1.25);
    cam.up.copy(up); cam.position.copy(eye); cam.lookAt(target); if (cam.fov !== 42) { cam.fov = 42; cam.updateProjectionMatrix(); } if (this.lift) cam.setViewOffset(1000 * cam.aspect, 1000, 0, this.lift * 1000, 1000 * cam.aspect, 1000); cam.updateMatrixWorld();
  }

  update(dt: number, pos: THREE.Vector3, rot: THREE.Quaternion, car: { velocity: { x: number; y: number; z: number }; speed: number; felt: { long: number; lat: number; up: number }; rumble: number; yawRate: number }, s: number, o: CameraSettings): void {
    this.unframe();
    const cam = this.camera, { speed, felt } = car, vel = car.velocity, calm = o.reducedMotion ? 0 : 1, fx = calm * o.speedEffects;
    f.set(0, 0, -1).applyQuaternion(rot); u.set(0, 1, 0).applyQuaternion(rot);
    let yaw = Math.atan2(f.x, -f.z);
    // Look towards where the car is actually travelling, which shows a slide.
    if (speed > 6) { const vy = Math.atan2(vel.x, -vel.z); yaw += clamp(wrap(vy - yaw), -CAMERA.maxLook, CAMERA.maxLook) * 0.6; }
    const pitch = Math.asin(clamp(f.y, -1, 1));
    if (!this.ready) { this.yaw = yaw; this.pitch = pitch; this.widen = this.pull = this.pullV = this.want = this.kick = this.roll = this.surge = this.side = this.sideV = 0; this.head.set(0, 0, 0); this.headV.set(0, 0, 0); this.fell = -1; this.away = 0; this.ready = true; }
    // After a crash the camera lets go of the nose. It keeps to the way the car slides, swings out to the side that was hit and drops, so the spin can be seen.
    if (this.fell >= 0) { this.fell += dt; if (speed > 3) yaw = Math.atan2(vel.x, -vel.z); else yaw = this.yaw; } this.away += ((this.fell >= 0 ? calm : 0) - this.away) * (1 - Math.exp(-dt * 11));
    this.yaw += wrap(yaw - this.yaw) * (1 - Math.exp(-dt * CAMERA.yawRate)); this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 4));
    this.time += dt; this.kick *= Math.exp(-dt * 4.5);
    // The view widens with speed and jumps a little when the car surges.
    this.widen += (clamp((speed - 11) / 74, 0, 1) ** 0.8 * CAMERA.maxWiden * fx - this.widen) * (1 - Math.exp(-dt * 2.4));
    this.surge += (clamp(felt.long * 0.44, -4.2, 5) * fx - this.surge) * (1 - Math.exp(-dt * 5));
    // The arm is a spring: the car runs away from it under power and is caught under braking.
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps, pulls = felt.long > 0 ? CAMERA.out * (1 - Math.exp(-felt.long / CAMERA.outAt)) : Math.max(felt.long * CAMERA.give, -CAMERA.giveMax);
    this.want += (pulls * calm - this.want) * (1 - Math.exp(-dt * (pulls < 0 ? 24 : CAMERA.ease))); const want = this.want;
    for (let i = 0; i < steps; i++) {
      this.pullV += ((want - this.pull) * CAMERA.spring - this.pullV * CAMERA.damping) * h; this.pull += this.pullV * h;
      this.sideV += (-this.side * 120 - this.sideV * 13) * h; this.side += this.sideV * h;
      const [hz, hx, hy] = CAMERA.head; this.headV.x += ((-felt.lat * hx * calm - this.head.x) * 95 - this.headV.x * 13) * h; this.headV.y += ((-felt.up * hy * calm - this.head.y) * 170 - this.headV.y * 15) * h; this.headV.z += ((felt.long * hz * calm - this.head.z) * 90 - this.headV.z * 12) * h; this.head.addScaledVector(this.headV, h);
    }
    this.roll += (felt.lat * CAMERA.lean * calm - this.roll) * (1 - Math.exp(-dt * 6));
    // Road texture, wind buffeting and knocks.
    const shake = calm * o.shake * (this.kick * 0.16 + Math.min(1, speed / 60) * car.rumble * 1.5 + clamp((speed - 50) / 45, 0, 1) ** 1.5 * 0.011), t = this.time;
    const push = this.side * calm * o.shake, sx = Math.sin(t * 47) * Math.sin(t * 31.7) * shake + push, sy = Math.sin(t * 53.3 + 1) * Math.sin(t * 27.1) * shake;
    // The faster, the finer and stronger the trembling: it is what tells the hands and eyes how hard the car is working.
    const buzz = calm * o.shake * clamp((speed - 24) / 60, 0, 1) ** 1.4 * CAMERA.tremble, bx = (Math.sin(t * 71) + Math.sin(t * 113 + 2) * 0.7) * Math.sin(t * 5.3) * buzz, by = (Math.sin(t * 89 + 1) + Math.sin(t * 131) * 0.6) * (0.6 + 0.4 * Math.sin(t * 7.1)) * buzz;

    let fov = o.fov + this.widen + this.surge;
    const mode = this.mode;
    if (mode === 'chase' || mode === 'close') {
      const c = CAMERA[mode], dir = this.lookBack ? this.yaw + Math.PI : this.yaw + this.away * this.fellSide * 0.5, low = clamp(speed / 85, 0, 1) * fx;
      f.set(Math.sin(dir), 0, -Math.cos(dir));
      const slope = (this.lookBack ? -1 : 1) * Math.tan(this.pitch), dist = c.distance + this.car.body.tailZ - CARS.m4.body.tailZ + this.pull - low * CAMERA.closeIn[mode] + this.away * 0.9;
      eye.copy(pos).addScaledVector(f, -dist); eye.y += c.height - low * CAMERA.sink[mode] - this.away * 0.9 + (this.car.body.height - CARS.m4.body.height) * 0.6 - 0.5 - slope * dist + this.head.y * 1.6;
      target.copy(pos).addScaledVector(f, c.ahead * (1 - this.away * 0.86)); target.y += c.aim - 0.5 + slope * c.ahead + 0.12 + Math.min(this.pull, 0) * CAMERA.dip;
      eye.x += Math.cos(dir) * (sx - felt.lat * 0.011 * calm); eye.z += Math.sin(dir) * (sx - felt.lat * 0.011 * calm); eye.y += sy;
      // Stay inside the barriers and above the road.
      project(eye.x, eye.z, s, proj); const lim = EDGE - 0.3;
      sampleRoad(proj.s, clamp(proj.d, -lim, lim), road);
      if (Math.abs(proj.d) > lim) { eye.x = road.x; eye.z = road.z; }
      eye.y = Math.max(eye.y, road.y + 0.6);
      cam.up.set(Math.cos(dir) * Math.sin(this.roll), Math.cos(this.roll), Math.sin(dir) * Math.sin(this.roll));
    } else {
      const inside = mode === 'cockpit' && !!this.car.cockpit, c = (inside && this.car.cockpit) || this.car.bonnet, back = this.lookBack ? 1 : -1, k = inside ? 1 : 0.45, glance = clamp(-car.yawRate * 0.13, -0.1, 0.1) * calm * 12;
      eye.set(c.x + this.head.x * k + sx * 0.35, c.y - 0.5 + this.head.y * k + sy * 0.35, this.lookBack ? this.car.body.tailZ + 0.195 : c.z + this.head.z * k).applyQuaternion(rot).add(pos);
      target.set(c.x * (inside ? 0.7 : 1) + glance + this.head.x * k * 0.4, c.y - 0.5 - 0.42 + (felt.long * 0.012 * calm) * k, back * 12).applyQuaternion(rot).add(pos);
      // Follow part of the body roll: enough to feel it, not enough to lose the horizon.
      cam.up.copy(up).lerp(u, inside ? 0.6 : 0.4).normalize(); fov += inside ? 6 : 2;
    }
    cam.position.copy(eye); cam.lookAt(target); if (buzz) { cam.rotateX(by); cam.rotateY(bx); }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
const ZERO = { yaw: 0, pitch: 0 };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
