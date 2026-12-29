import { KINDS, TRAFFIC } from '../config/traffic';
import type { Density, KindSpec, VehicleKind } from '../config/traffic';
import { basisQuat, clamp, footprintGap, lerp, rotate, smoothstep, yawed } from './math';
import type { Footprint, Quat, Rng, Vec3 } from './math';
import { LANE_CENTERS, LANE_WIDTH, deltaS, laneOf, newPose, project, sampleRoad, wrapS } from './road';
import type { PlayerCar } from './player';
import { G, RAPIER, groups } from './world';
import type { PhysicsWorld } from './world';

const T = TRAFFIC;
export const PAINTS = 24;
export const MAX_TRAFFIC = Math.max(...Object.values(T.count));
const LISTS_EVERY = 4; // 30 Hz

export type TrafficMode = 'ai' | 'shadow' | 'wreck';
export interface TrafficPose { pos: Vec3; rot: Quat; spin: number; }
const newTrafficPose = (): TrafficPose => ({ pos: { x: 0, y: -50, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 }, spin: 0 });

export interface TrafficVehicle {
  readonly slot: number;
  readonly kind: VehicleKind;
  readonly spec: KindSpec;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly prev: TrafficPose;
  readonly pose: TrafficPose;
  readonly footprint: Footprint;
  /** Increments on every spawn, so a reused slot is never mistaken for the old vehicle. */
  gen: number;
  active: boolean;
  mode: TrafficMode;
  paint: number;
  lane: number;
  targetLane: number;
  /** Seconds into the manoeuvre. Negative while only indicating. */
  changeT: number;
  changeTime: number;
  fromD: number;
  signal: -1 | 0 | 1;
  hazard: number;
  s: number; d: number; v: number; a: number; yaw: number;
  /** Position along the road relative to the player. */
  rel: number;
  baseV: number; boost: number; headway: number; politeness: number;
  decision: number; cooldown: number;
  driftD: number;
  wreckT: number;
  braking: boolean;
}

interface Entry { rel: number; half: number; v: number; ref: TrafficVehicle | null; }

const road = newPose();
const qa: Quat = { x: 0, y: 0, z: 0, w: 1 };
const va: Vec3 = { x: 0, y: 0, z: 0 }, vb: Vec3 = { x: 0, y: 0, z: 0 }, vc: Vec3 = { x: 0, y: 0, z: 0 };
const proj = { s: 0, d: 0 };

/** Intelligent Driver Model acceleration. gap is bumper to bumper. */
export function idm(v: number, v0: number, gap: number, closing: number, headway: number): number {
  const { accel, brake, maxBrake, minGap } = T.idm;
  const desired = minGap + Math.max(0, v * headway + (v * closing) / (2 * Math.sqrt(accel * brake)));
  const free = 1 - (v / v0) ** 4;
  return clamp(accel * (free - (desired / Math.max(gap, 0.3)) ** 2), -maxBrake, accel);
}

const TOTAL = Object.values(KINDS).reduce((t, k) => t + k.weight, 0);
/** How much further a vehicle reaches than an ordinary car, front and back, m. */
const extra = (length: number): number => Math.max(0, length / 2 - 2.4);

export class Traffic {
  readonly vehicles: TrafficVehicle[] = [];
  private readonly lanes: Entry[][] = [[], [], [], []];
  private tick = 0;
  private count = 0;
  private quiet = 0;
  private playerS = 0;
  private playerV = 0;
  recycled = 0;

  constructor(physics: PhysicsWorld, private readonly rng: Rng) {
    // A readable opening with one of everything. The Porsches and M5s appear in every density, the two rarities from Normal up.
    const opening: (VehicleKind | undefined)[] = ['sedan', 'van', 'suv', 'hatch', 'taxi', 'semi', 'coupe', 'pickup', 'wagon', 'truck', 'classic', 'm4', 'bus', 'sedan'];
    if (__ALL_CARS__) { opening[14] = 'f90'; opening[15] = 'e60'; opening[16] = 'e39'; opening[22] = 'countach'; opening[27] = 'stradale'; }
    for (let slot = 0; slot < MAX_TRAFFIC; slot++) {
      const kind = opening[slot] ?? this.pickKind();
      const spec = KINDS[kind];
      const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50 - slot * 5, 0).setCcdEnabled(true).setCanSleep(false)
        .setAdditionalMassProperties(spec.mass, { x: 0, y: 0.5, z: 0 }, spec.heavy ? { x: (spec.mass * spec.length ** 2) / 12, y: (spec.mass * spec.length ** 2) / 12, z: spec.mass * 1.6 } : { x: spec.mass * 1.9, y: spec.mass * 1.9, z: spec.mass * 0.75 }, { x: 0, y: 0, z: 0, w: 1 }));
      const r = 0.14, top = spec.height * 0.96, bottom = 0.05;
      const collider = physics.world.createCollider(RAPIER.ColliderDesc.roundCuboid(spec.width / 2 - r, (top - bottom) / 2 - r, spec.length / 2 - r, r)
        .setTranslation(0, (top + bottom) / 2, 0).setDensity(0).setFriction(0.08).setRestitution(0.1)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(groups(G.traffic, G.road | G.wall | G.player | G.traffic))
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
      body.setEnabled(false);
      this.vehicles.push({
        slot, kind, spec, body, collider, prev: newTrafficPose(), pose: newTrafficPose(),
        footprint: { x: 0, z: 0, fx: 0, fz: -1, front: spec.length / 2, back: spec.length / 2, half: spec.width / 2 },
        gen: 0, active: false, mode: 'ai', paint: 0, lane: 0, targetLane: 0, changeT: 0, changeTime: 3, fromD: 0, signal: 0, hazard: 0,
        s: 0, d: 0, v: 0, a: 0, yaw: 0, rel: 0, baseV: 25, boost: 0, headway: 1.4, politeness: T.laneChange.politeness,
        decision: 0, cooldown: 0, driftD: 0, wreckT: 0, braking: false,
      });
    }
  }

  private pickKind(): VehicleKind {
    let r = this.rng.next() * TOTAL;
    for (const k of Object.keys(KINDS) as VehicleKind[]) { r -= KINDS[k].weight; if (r <= 0) return k; }
    return 'sedan';
  }

  /** Repopulates around the player with a readable opening. */
  reset(density: Density, playerS: number, playerV: number): void {
    this.count = T.count[density]; this.quiet = 7; this.tick = 0;
    this.playerS = playerS; this.playerV = playerV;
    for (const v of this.vehicles) this.deactivate(v);
    for (const l of this.lanes) l.length = 0;
    if (!this.count) return;
    // First slower car sits in the player's lane. Neighbours are staggered, leaving lanes 1 and 3 open beside it.
    // Who is met first changes from run to run. Lorries only take the two slower lanes.
    const opening: [rel: number, lane: number, kmh: number][] = [[86, 2, 78], [58, 0, 92], [132, 3, 80], [176, 1, 96]], order = this.vehicles.slice(0, this.count);
    for (let i = order.length - 1; i > 0; i--) { const j = this.rng.int(i + 1), t = order[i]!; order[i] = order[j]!; order[j] = t; }
    opening.forEach(([rel, lane, kmh], i) => {
      const j = order.findIndex((q, k) => k >= i && (lane > 1 || !q.spec.heavy)); if (j < 0) return;
      const v = order[j]!; order[j] = order[i]!; order[i] = v; this.activate(v, rel + extra(v.spec.length), lane, kmh / 3.6);
    });
    const rest = this.count - opening.length, behind = Math.floor(rest * 0.16);
    for (let i = 0; i < rest; i++) {
      const v = order[opening.length + i]!;
      for (let tries = 0; tries < 24; tries++) {
        const rel = i < behind ? -50 - this.rng.next() * 190 : 215 + ((i - behind + this.rng.next()) / (rest - behind)) * (T.ahead - 240);
        const lane = this.pickLane(v);
        const speed = this.cruise(lane, v);
        if (i < behind ? this.clear(rel, lane, v, speed) && speed <= playerV + 6 : this.clear(rel, lane, v, speed)) { this.activate(v, rel, lane, speed); break; }
      }
    }
    this.buildLists(null);
  }

  private pickLane(v: TrafficVehicle): number { return v.spec.heavy ? (this.rng.next() < 0.75 ? 3 : 2) : this.rng.int(4); }
  private cruise(lane: number, v: TrafficVehicle): number {
    return clamp((v.spec.heavy ? T.heavySpeed : T.laneSpeed[lane]!) + this.rng.range(-1, 1) * T.speedSpread * (v.spec.heavy ? 0.5 : 1), T.minSpeed, T.maxSpeed) / 3.6;
  }

  private clear(rel: number, lane: number, self: TrafficVehicle, speed: number): boolean {
    // Never more than two abreast, so there is always a way through.
    let abreast = 0; for (const o of this.vehicles) if (o.active && o !== self && o.lane !== lane && Math.abs(o.rel - rel) - (o.spec.length + self.spec.length) / 2 < T.abreast) abreast++; if (abreast > 1) return false;
    // Two lorries side by side would close half the road for minutes.
    if (self.spec.heavy) for (const o of this.vehicles) if (o.active && o !== self && o.spec.heavy && o.lane !== lane && Math.abs(o.rel - rel) < T.heavyGap) return false;
    for (const o of this.vehicles) {
      if (!o.active || o === self || (o.lane !== lane && o.targetLane !== lane)) continue;
      const gap = Math.abs(o.rel - rel) - (o.spec.length + self.spec.length) / 2;
      const closing = o.rel > rel ? speed - o.v : o.v - speed;
      if (gap < T.spawnGap || (closing > 0 && gap / closing < 6)) return false;
    }
    return true;
  }

  private activate(v: TrafficVehicle, rel: number, lane: number, speed: number): void {
    v.gen++; v.active = true; v.mode = 'ai';
    v.lane = v.targetLane = lane; v.changeT = 0; v.signal = 0; v.hazard = 0;
    v.rel = rel; v.s = wrapS(this.playerS + rel); v.d = LANE_CENTERS[lane]!; v.v = v.baseV = speed; v.a = 0; v.yaw = 0;
    v.boost = 0; v.driftD = 0; v.wreckT = 0; v.braking = false;
    v.headway = this.rng.range(...T.idm.headway);
    v.politeness = this.rng.range(0.15, 0.55);
    v.cooldown = this.rng.range(2, 9); v.decision = this.rng.next() * T.laneChange.decisionPeriod;
    v.paint = this.rng.int(PAINTS);
    v.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    v.body.setEnabled(true);
    this.writePose(v);
    v.body.setTranslation(v.pose.pos, true); v.body.setRotation(v.pose.rot, true);
    copyPose(v.pose, v.prev);
  }

  private deactivate(v: TrafficVehicle): void {
    v.active = false; v.mode = 'ai'; v.pose.pos.y = -50; copyPose(v.pose, v.prev);
    v.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, false);
    v.body.setTranslation({ x: 0, y: -50 - v.slot * 5, z: 0 }, false);
    v.body.setEnabled(false);
  }

  private writePose(v: TrafficVehicle): void {
    sampleRoad(v.s, v.d, road);
    basisQuat(road.rx, road.ry, road.rz, road.ux, road.uy, road.uz, road.fx, road.fy, road.fz, qa);
    yawed(qa, v.yaw, v.pose.rot);
    v.pose.pos.x = road.x; v.pose.pos.y = road.y; v.pose.pos.z = road.z;
    this.writeFootprint(v);
  }

  private writeFootprint(v: TrafficVehicle): void {
    rotate(v.pose.rot, FWD, va);
    const n = 1 / (Math.hypot(va.x, va.z) || 1), f = v.footprint;
    f.x = v.pose.pos.x; f.z = v.pose.pos.z; f.fx = va.x * n; f.fz = va.z * n;
  }

  /** Lane membership, sorted from back to front. A changing vehicle occupies both lanes. */
  private buildLists(player: { d: number; v: number } | null): void {
    for (const l of this.lanes) l.length = 0;
    const add = (d: number, half: number, e: Entry): void => {
      for (let i = 0; i < 4; i++) if (Math.abs(d - LANE_CENTERS[i]!) < LANE_WIDTH / 2 + half - 0.3) this.lanes[i]!.push(e);
    };
    for (const v of this.vehicles) {
      if (!v.active) continue;
      const e: Entry = { rel: v.rel, half: v.spec.length / 2, v: v.v, ref: v };
      if (v.mode === 'wreck') add(v.d, v.spec.width / 2, e);
      else { this.lanes[v.lane]!.push(e); if (v.targetLane !== v.lane) this.lanes[v.targetLane]!.push(e); }
    }
    if (player) add(player.d, 0.944, { rel: 0, half: 2.45, v: player.v, ref: null });
    for (const l of this.lanes) l.sort((a, b) => a.rel - b.rel);
  }

  private neighbour(lane: number, rel: number, self: TrafficVehicle, dir: 1 | -1): Entry | null {
    const l = this.lanes[lane]!;
    if (dir > 0) { for (const e of l) if (e.ref !== self && e.rel > rel) return e; } else for (let i = l.length - 1; i >= 0; i--) { const e = l[i]!; if (e.ref !== self && e.rel <= rel) return e; }
    return null;
  }

  private accelIn(lane: number, v: TrafficVehicle, lead: Entry | null): number {
    const v0 = Math.min((T.maxSpeed + 12) / 3.6, v.baseV + v.boost + (T.laneSpeed[lane]! - T.laneSpeed[v.lane]!) / 7);
    if (!lead) return idm(v.v, v0, 1000, 0, v.headway);
    return idm(v.v, v0, lead.rel - v.rel - lead.half - v.spec.length / 2, v.v - lead.v, v.headway);
  }

  /** Called before the physics step. Moves AI vehicles and keeps the window populated. */
  update(dt: number, player: PlayerCar, playerS: number, playerD: number): void {
    if (!this.count) return;
    sampleRoad(playerS, 0, road);
    this.playerS = playerS;
    this.playerV = player.velocity.x * road.fx + player.velocity.y * road.fy + player.velocity.z * road.fz;
    this.quiet = Math.max(0, this.quiet - dt);
    for (const v of this.vehicles) if (v.active) v.rel = deltaS(playerS, v.s);

    if (this.tick % LISTS_EVERY === 0) {
      this.buildLists({ d: playerD, v: this.playerV });
      const h = dt * LISTS_EVERY;
      for (const v of this.vehicles) if (v.active && v.mode !== 'wreck') this.think(v, h);
    }
    if (this.tick % 60 === 0) this.breakBlockades();
    if (this.tick % 12 === 0) this.recycle();
    this.tick++;

    for (const v of this.vehicles) {
      if (!v.active) continue;
      if (v.mode === 'wreck') { this.driveWreck(v, dt); continue; }
      v.v = Math.max(0, v.v + v.a * dt);
      v.s = wrapS(v.s + v.v * dt);
      v.hazard = Math.max(0, v.hazard - dt);
      let rate = 0;
      if (v.targetLane !== v.lane) {
        v.changeT += dt;
        if (v.changeT > 0) {
          const from = v.fromD, to = LANE_CENTERS[v.targetLane]!, k = v.changeT / v.changeTime;
          const before = v.d - v.driftD;
          const base = lerp(from, to, smoothstep(k));
          rate = (base - before) / dt;
          v.d = base + v.driftD;
          if (k >= 1) { v.lane = v.targetLane; v.signal = 0; v.cooldown = this.rng.range(...T.laneChange.cooldown); }
        }
      }
      if (v.driftD !== 0) {
        const next = Math.abs(v.driftD) < 0.004 ? 0 : v.driftD * Math.exp(-dt * 1.1);
        rate += (next - v.driftD) / dt; v.d += next - v.driftD; v.driftD = next;
      }
      const wantYaw = -Math.atan2(rate, Math.max(6, v.v));
      v.yaw += (wantYaw - v.yaw) * Math.min(1, dt * 7);
      this.writePose(v);
      v.pose.spin += (v.v * dt) / v.spec.wheelRadius;

      // A vehicle about to be touched becomes dynamic first, so the impact exchanges real momentum.
      const near = Math.abs(v.rel) < 14 + extra(v.spec.length);
      const closing = Math.hypot(player.velocity.x - road.fx * v.v, player.velocity.z - road.fz * v.v);
      const wantShadow = near && footprintGap(v.footprint, player.footprint) < 0.35 + closing * dt * 4;
      if (wantShadow !== (v.mode === 'shadow')) {
        v.mode = wantShadow ? 'shadow' : 'ai';
        v.body.setBodyType(wantShadow ? RAPIER.RigidBodyType.Dynamic : RAPIER.RigidBodyType.KinematicPositionBased, true);
        v.body.setGravityScale(0, true);
      }
      if (v.mode === 'shadow') {
        const t = v.body.translation();
        vb.x = (v.pose.pos.x - t.x) / dt; vb.y = (v.pose.pos.y - t.y) / dt; vb.z = (v.pose.pos.z - t.z) / dt;
        v.body.setRotation(v.pose.rot, true); v.body.setAngvel(ZERO, true); v.body.setLinvel(vb, true);
      } else { v.body.setNextKinematicTranslation(v.pose.pos); v.body.setNextKinematicRotation(v.pose.rot); }
    }
  }

  private think(v: TrafficVehicle, h: number): void {
    v.boost = v.boost > 0 ? Math.max(0, v.boost - (T.blockade.boost / T.blockade.time) * h * 0.6) : Math.min(0, v.boost + (T.blockade.boost / T.blockade.time) * h * 0.4);
    let a = this.accelIn(v.lane, v, this.neighbour(v.lane, v.rel, v, 1));
    if (v.targetLane !== v.lane) a = Math.min(a, this.accelIn(v.targetLane, v, this.neighbour(v.targetLane, v.rel, v, 1)));
    v.a += (a - v.a) * Math.min(1, h * 6);
    v.braking = v.a < -0.9 || (v.braking && v.a < -0.35);
    v.cooldown -= h; v.decision -= h;
    if (v.decision > 0) return;
    v.decision += T.laneChange.decisionPeriod * this.rng.range(0.8, 1.2);
    if (v.targetLane !== v.lane) {
      // Still only indicating: give up if the space has gone.
      if (v.changeT < 0 && !this.safe(v, v.targetLane)) { v.targetLane = v.lane; v.signal = 0; v.cooldown = 2; }
      return;
    }
    if (v.cooldown > 0 || this.quiet > 0 || v.driftD !== 0 || v.v < 8) return;
    this.considerChange(v, a);
  }

  private considerChange(v: TrafficVehicle, current: number): void {
    const L = T.laneChange;
    let best = 0, gain = L.threshold as number;
    const oldBack = this.neighbour(v.lane, v.rel, v, -1);
    for (const dir of [-1, 1] as const) {
      const lane = v.lane + dir;
      if (lane < 0 || lane > 3 || (v.spec.heavy && dir < 0) || !this.safe(v, lane)) continue; // Lorries only ever move over to the right.
      const own = this.accelIn(lane, v, this.neighbour(lane, v.rel, v, 1)) - current;
      const back = this.neighbour(lane, v.rel, v, -1);
      const cost = back ? Math.max(0, -this.followerAccel(back, v)) : 0;
      const relief = oldBack && oldBack.v > v.v ? 0.1 : 0;
      const score = own - v.politeness * cost + relief + (dir > 0 ? 0.08 : 0) + this.rng.range(-0.05, 0.05);
      if (score > gain) { gain = score; best = dir; }
    }
    if (!best) return;
    v.targetLane = v.lane + best; v.signal = best as -1 | 1; v.fromD = v.d;
    v.changeT = -L.signalTime; v.changeTime = this.rng.range(...L.duration);
    // Reserve the space at once, so a neighbour deciding in the same tick sees it.
    this.lanes[v.targetLane]!.push({ rel: v.rel, half: v.spec.length / 2, v: v.v, ref: v });
    this.lanes[v.targetLane]!.sort((p, q) => p.rel - q.rel);
  }

  private followerAccel(back: Entry, v: TrafficVehicle): number {
    return idm(back.v, Math.max(back.v, back.ref?.baseV ?? back.v) + 0.1, v.rel - back.rel - back.half - v.spec.length / 2, back.v - v.v, back.ref?.headway ?? 1);
  }

  /** Current and predicted gaps, follower braking and the no-four-wide rule. */
  private safe(v: TrafficVehicle, lane: number): boolean {
    const L = T.laneChange, half = v.spec.length / 2;
    const lead = this.neighbour(lane, v.rel, v, 1), back = this.neighbour(lane, v.rel, v, -1);
    if (lead) {
      const gap = lead.rel - v.rel - lead.half - half, closing = v.v - lead.v;
      if (gap < L.minGapAhead || (closing > 0 && gap / closing < L.minTtc)) return false;
    }
    if (back) {
      const gap = v.rel - back.rel - back.half - half, closing = back.v - v.v;
      if (gap < L.minGapBehind || (closing > 0 && gap / closing < L.minTtc + L.signalTime)) return false;
      if (this.followerAccel(back, v) < -L.safeBrake) return false;
      // Never move across a player who is arriving quickly.
      if (!back.ref && closing > 0 && gap < 25 + closing * 4.5) return false;
    }
    let covered = 0;
    for (let i = 0; i < 4; i++) if (i === lane || this.lanes[i]!.some((e) => e.ref !== v && e.ref && Math.abs(e.rel - v.rel) < T.blockade.window / 2 + 4 + extra(e.half * 2) + extra(v.spec.length))) covered++;
    return covered < 3;
  }

  /** Rolling walls of three or four are opened by letting the car with the most room pull ahead. */
  private breakBlockades(): void {
    for (const list of this.lanes) for (const anchor of list) {
      if (!anchor.ref || anchor.rel < 10 || anchor.rel > 520) continue;
      const row: Entry[] = [];
      for (const other of this.lanes) { const e = other.find((q) => q.ref && Math.abs(q.rel - anchor.rel) < T.blockade.window / 2 + extra(q.half * 2) + extra(anchor.half * 2)); if (e && !row.includes(e)) row.push(e); }
      if (row.length < 3 || row.some((e) => (e.ref?.boost ?? 0) !== 0)) continue;
      // The car with the most room pulls ahead. If nobody has room, the last one eases off.
      let pick: TrafficVehicle | null = null, room = 38;
      for (const e of row) { const v = e.ref!; if (v.mode !== 'ai' || v.spec.heavy) continue; const lead = this.neighbour(v.lane, v.rel, v, 1), gap = lead ? lead.rel - v.rel : 300; if (gap > room) { room = gap; pick = v; } }
      if (pick) pick.boost = T.blockade.boost; else { const slow = row.reduce((a, b) => (b.rel < a.rel ? b : a)).ref!; if (slow.mode === 'ai') slow.boost = -T.blockade.boost * 0.45; }
    }
  }

  private recycle(): void {
    let active = 0;
    for (const v of this.vehicles) {
      if (!v.active) continue;
      const gone = v.rel < -T.behind - 20 || v.rel > T.ahead + 40 || (v.mode === 'wreck' && (v.rel < -T.wreck.clearBehind || (v.wreckT > T.wreck.removeAfter && Math.abs(v.rel) > 200)));
      if (gone) { this.deactivate(v); this.recycled++; } else active++;
    }
    if (active >= this.count) return;
    const v = this.vehicles.find((q) => !q.active && q.slot < this.count);
    if (!v) return;
    const lane = this.pickLane(v), speed = this.cruise(lane, v);
    // Fill in ahead normally. A slow player is approached from behind instead.
    const ahead = this.playerV > 22 || this.rng.next() < 0.4;
    const rel = ahead ? this.rng.range(T.ahead - 170, T.ahead) : this.rng.range(-T.behind, -T.behind + 35);
    if (!ahead && speed < this.playerV + 3) return;
    if (this.clear(rel, lane, v, speed)) this.activate(v, rel, lane, speed);
  }

  private driveWreck(v: TrafficVehicle, dt: number): void {
    const W = T.wreck;
    v.wreckT += dt; v.hazard = 5; v.braking = true;
    const lv = v.body.linvel();
    rotate(v.pose.rot, FWD, va); rotate(v.pose.rot, RIGHT, vb);
    const long = lv.x * va.x + lv.y * va.y + lv.z * va.z, lat = lv.x * vb.x + lv.y * vb.y + lv.z * vb.z;
    const jl = clamp(-long, -W.brake * dt, W.brake * dt) * v.spec.mass, js = clamp(-lat, -W.grip * dt, W.grip * dt) * v.spec.mass;
    vc.x = va.x * jl + vb.x * js; vc.y = va.y * jl + vb.y * js; vc.z = va.z * jl + vb.z * js;
    v.body.applyImpulse(vc, true);
    v.pose.spin += (long * dt) / v.spec.wheelRadius;
    v.v = Math.max(0, long); v.a = 0;
    if (v.wreckT < W.rejoinAfter || long < 9) return;
    // A light knock: gather it up and carry on.
    sampleRoad(v.s, 0, road);
    const align = va.x * road.fx + va.z * road.fz;
    if (align > 0.985 && Math.abs(lat) < 0.8 && Math.abs(v.d) < 6.9 && Math.abs(v.rel) > 7 + extra(v.spec.length)) {
      v.mode = 'ai'; v.lane = v.targetLane = laneOf(v.d); v.driftD = v.d - LANE_CENTERS[v.lane]!; v.signal = 0; v.cooldown = 6;
      v.yaw = Math.asin(clamp(va.x * -road.rx + va.z * -road.rz, -1, 1));
      v.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    }
  }

  /** Switches a struck vehicle to free motion, keeping whatever velocity the solver gave it. */
  strike(v: TrafficVehicle): void {
    if (v.mode === 'wreck' || !v.active) return;
    if (v.mode === 'ai') {
      sampleRoad(v.s, v.d, road);
      v.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      v.body.setLinvel({ x: road.fx * v.v, y: road.fy * v.v, z: road.fz * v.v }, true);
    }
    v.mode = 'wreck'; v.wreckT = 0; v.targetLane = v.lane; v.signal = 0; v.body.setGravityScale(1, true);
  }

  savePrevious(): void { for (const v of this.vehicles) if (v.active) copyPose(v.pose, v.prev); }

  /** Reads physics back for vehicles in free motion. */
  afterStep(): void {
    for (const v of this.vehicles) {
      if (!v.active || v.mode !== 'wreck') continue;
      const t = v.body.translation(), r = v.body.rotation();
      v.pose.pos.x = t.x; v.pose.pos.y = t.y; v.pose.pos.z = t.z;
      v.pose.rot.x = r.x; v.pose.rot.y = r.y; v.pose.rot.z = r.z; v.pose.rot.w = r.w;
      project(t.x, t.z, v.s, proj); v.s = proj.s; v.d = proj.d;
      this.writeFootprint(v);
    }
  }

  byCollider(handle: number): TrafficVehicle | undefined { return this.vehicles.find((v) => v.active && v.collider.handle === handle); }
  get activeCount(): number { let n = 0; for (const v of this.vehicles) if (v.active) n++; return n; }

  /** Empties the road around the player, for the hard cut to a new run. */
  clearAround(behind: number, ahead: number): void { for (const v of this.vehicles) if (v.active && v.rel > -behind - extra(v.spec.length) && v.rel < ahead + extra(v.spec.length)) this.deactivate(v); }

  /** The lane with the most open road ahead and nobody alongside or close behind, for recovery. Staying in lane counts for a little. */
  safeLane(preferred: number): number {
    let best = preferred, most = -1;
    for (let lane = 0; lane < 4; lane++) {
      let room = 200;
      for (const v of this.vehicles) if (v.active && (v.lane === lane || v.targetLane === lane || (v.mode === 'wreck' && Math.abs(v.d - LANE_CENTERS[lane]!) < 3)) && v.rel > -35 - extra(v.spec.length) && v.rel - extra(v.spec.length) < room) room = v.rel - extra(v.spec.length) < 30 ? 0 : v.rel - extra(v.spec.length);
      const score = room + (lane === preferred && room > 0 ? 25 : 0); if (score > most) { most = score; best = lane; }
    }
    return best;
  }
}

const FWD: Vec3 = { x: 0, y: 0, z: -1 }, RIGHT: Vec3 = { x: 1, y: 0, z: 0 }, ZERO: Vec3 = { x: 0, y: 0, z: 0 };
function copyPose(a: TrafficPose, b: TrafficPose): void {
  b.pos.x = a.pos.x; b.pos.y = a.pos.y; b.pos.z = a.pos.z;
  b.rot.x = a.rot.x; b.rot.y = a.rot.y; b.rot.z = a.rot.z; b.rot.w = a.rot.w; b.spin = a.spin;
}
