import { tuned } from '../config/cars';
import type { CarId, Tune } from '../config/cars';
import type { Density } from '../config/traffic';
import { SCORING } from '../config/scoring';
import { Autopilot } from './autopilot';
import { neutralInput } from './input';
import type { DriveInput } from './input';
import { DT } from './loop';
import { Rng, basisQuat, clamp } from './math';
import type { Quat } from './math';
import { PlayerCar } from './player';
import type { Assist } from './player';
import { LANE_CENTERS, LENGTH, deltaS, laneOf, newPose, project, projectAnywhere, sampleRoad, wrapS } from './road';
import { PassScorer } from './scoring';
import type { PassAward } from './scoring';
import { Traffic } from './traffic';
import type { TrafficVehicle } from './traffic';
import { createRoadWorld } from './world';
import type { PhysicsWorld } from './world';

/** Cut Up ends a run at the first real crash. Sprint is timed. Free has neither clock nor end. */
export type Mode = 'cutup' | 'sprint' | 'free';
export interface RunOptions { mode: Mode; density: Density; assist: Assist; seed: number; /** Defaults to the M4. */ car?: CarId; /** Defaults to stock. */ tune?: Tune; }
export type Phase = 'attract' | 'running' | 'finished';

export type GameEvent =
  | { type: 'pass'; award: PassAward }
  | { type: 'impact'; intensity: number; with: 'wall' | 'traffic'; side: number; /** Where on the car, m from its middle: to the right and forwards. */ at: { x: number; z: number }; /** Ends the run or stops the car: the big one. */ crash: boolean }
  | { type: 'recover'; penalty: number }
  /** A Cut Up run is over: by a crash, or by driving too slowly. */
  | { type: 'over'; reason: 'crash' | 'slow'; run: Run }
  | { type: 'tap'; lost: number }
  | { type: 'checkpoint'; index: number; time: number }
  | { type: 'lap'; lap: number }
  | { type: 'finish'; result: RunResult };

/** One Cut Up run, from rolling start to crash. */
export interface Run { score: number; passes: number; chain: number; time: number; distance: number; }
export interface RunResult { mode: Mode; /** Finished Cut Up runs and the best of them. */ runs: number; time: number; rawTime: number; penalty: number; score: number; passes: number; bestChain: number; topSpeed: number; impacts: number; /** False when a run was ended early. */ finished: boolean; /** Metres covered since the start. */ distance: number; }

const START_S = 4;
const START_LANE = 2;
const ROLLING = 130 / 3.6;
const pose = newPose();
const quat: Quat = { x: 0, y: 0, z: 0, w: 1 };

/** The whole simulation. No DOM, no rendering. One tick() is one physics step. */
export class Game {
  readonly physics: PhysicsWorld;
  player: PlayerCar;
  traffic: Traffic;
  readonly scorer = new PassScorer();
  readonly autopilot = new Autopilot();
  readonly events: GameEvent[] = [];
  phase: Phase = 'attract';
  /** True while the car stands still behind a menu. Nothing moves until the next start(). */
  parked = false;
  options: RunOptions;
  ticks = 0;
  time = 0; penalty = 0; lap = 0; impacts = 0; topSpeed = 0;
  checkpoint = 0;
  /** Road position and signed unwrapped distance since the start. */
  s = START_S; d = 0; progress = 0;
  roadSpeed = 0;
  scraping = 0;
  /** Which side is being scraped along: -1 left, 1 right. */
  scrapeSide = 0;
  /** Cut Up: seconds left of the crash, before the next run rolls. */
  downed = 0;
  /** Cut Up: seconds spent below the minimum speed. */
  slowFor = 0;
  runs = 0; best: Run | null = null;
  /** Clock and distance of the current Cut Up run. */
  runTime = 0; private runFrom = 0;
  /** Unscaled heading error between the car and the road. */
  wrongWay = false;
  private readonly rng: Rng;
  private readonly auto: DriveInput = neutralInput();
  private readonly proj = { s: 0, d: 0 };
  private impactCooldown = 0;
  private stuck = 0;
  private readonly touching = new Set<number>();
  private result: RunResult | null = null;

  constructor(options: RunOptions) {
    this.options = options;
    this.physics = createRoadWorld();
    this.physics.world.timestep = DT;
    this.rng = new Rng(options.seed);
    this.player = new PlayerCar(this.physics, tuned(options.car ?? 'm4', options.tune));
    this.traffic = new Traffic(this.physics, this.rng);
    this.begin('attract', options);
  }

  start(options: RunOptions): void { this.begin('running', options); }
  attract(car?: CarId): void { this.begin('attract', car ? { ...this.options, car } : this.options); }

  /** Stands a car on the road with its brakes on, for the menus. */
  park(car: CarId, s: number, d: number): void {
    this.begin('attract', { ...this.options, car }); this.traffic.reset('none', s, 0); this.putOnRoad(s, d, 0);
    const hold: DriveInput = { ...neutralInput(), brake: 1 };
    for (let i = 0; i < 96; i++) { this.player.savePrevious(); this.player.update(DT, hold); this.physics.world.step(this.physics.events); this.player.afterStep(DT); }
    this.player.savePrevious(); this.physics.events.drainCollisionEvents(() => undefined); this.parked = true;
  }

  private begin(phase: Phase, options: RunOptions): void {
    this.options = options; this.phase = phase; this.parked = false; this.rng.reseed(options.seed);
    const spec = tuned(options.car ?? 'm4', options.tune);
    if (this.player.spec !== spec) { this.player.dispose(); this.player = new PlayerCar(this.physics, spec); }
    this.player.assist = options.assist;
    this.ticks = 0; this.time = this.penalty = this.lap = this.impacts = this.topSpeed = this.checkpoint = 0;
    this.progress = 0; this.stuck = 0; this.impactCooldown = 0; this.touching.clear(); this.result = null; this.events.length = 0; this.scraping = 0; this.downed = this.slowFor = this.runs = this.runTime = this.runFrom = 0; this.best = null;
    this.scorer.reset(); this.autopilot.reset(START_LANE);
    this.putOnRoad(START_S, LANE_CENTERS[START_LANE]!, ROLLING);
    this.traffic.reset(options.density, this.s, ROLLING);
    this.physics.events.drainCollisionEvents(() => undefined);
  }

  private putOnRoad(s: number, d: number, speed: number): void {
    sampleRoad(s, d, pose);
    basisQuat(pose.rx, pose.ry, pose.rz, pose.ux, pose.uy, pose.uz, pose.fx, pose.fy, pose.fz, quat);
    this.player.place(pose.x, pose.y, pose.z, quat, speed);
    this.s = wrapS(s); this.d = d; this.roadSpeed = speed;
  }

  /** Moves the car to a route distance with fresh traffic. Used by the benchmark only. */
  jump(s: number, speed: number): void {
    this.putOnRoad(s, LANE_CENTERS[START_LANE]!, speed); this.traffic.reset(this.options.density, this.s, speed);
    this.scorer.cancelPending(); this.touching.clear(); this.stuck = 0;
  }

  /** Puts the car back in a clear lane at the same distance. It never gains ground. */
  recover(): void {
    const { player } = this;
    projectAnywhere(player.pose.pos.x, player.pose.pos.z, this.proj);
    // Ignore a projection that jumped across the map after leaving the road.
    const s = Math.abs(deltaS(this.s, this.proj.s)) < 60 ? this.proj.s : this.s;
    const lane = this.traffic.safeLane(laneOf(this.proj.d));
    this.progress += Math.min(0, deltaS(this.s, s));
    this.putOnRoad(Math.abs(deltaS(this.s, s)) > 0 && deltaS(this.s, s) > 0 ? this.s : s, LANE_CENTERS[lane]!, (this.options.mode === 'cutup' ? 110 : 80) / 3.6);
    this.scorer.cancelPending(); this.touching.clear(); this.stuck = 0; player.lost = false;
    const penalty = this.phase === 'running' && this.options.mode === 'sprint' ? SCORING.recoveryPenalty : 0;
    this.penalty += penalty;
    if (this.phase === 'running') this.events.push({ type: 'recover', penalty });
  }

  /** The current Cut Up run. */
  private run(): Run { return { score: this.scorer.score, passes: this.scorer.passes, chain: this.scorer.bestChain, time: this.runTime, distance: Math.max(0, this.progress - this.runFrom) }; }
  /** Banks the run and clears the board. */
  private over(reason: 'crash' | 'slow'): void {
    const run = this.run(); this.runs++; if (!this.best || run.score > this.best.score) this.best = run;
    this.scorer.reset(); this.slowFor = 0; this.runTime = 0; this.runFrom = this.progress; if (reason === 'crash') this.downed = SCORING.down;
    this.events.push({ type: 'over', reason, run });
  }

  tick(input: DriveInput): void {
    if (this.parked) return;
    const { player, traffic, physics } = this;
    player.savePrevious(); traffic.savePrevious();
    let drive = input;
    if (this.downed > 0) { // The car is a passenger until the next run rolls.
      this.downed -= DT; drive = this.auto; Object.assign(this.auto, neutralInput(), { brake: 0.3 });
      if (player.lost && this.downed > 0.7 && player.yawRate * this.whirl < this.whirl * this.whirl) player.twist(Math.sign(this.whirl) * 11 * DT);
      if (this.downed <= 0) { traffic.clearAround(70, 130); this.recover(); this.events.pop(); this.runFrom = this.progress; this.runTime = 0; drive = input; }
    }
    if (this.phase !== 'running') {
      this.autopilot.drive(DT, player, this.s, this.d, traffic, this.phase === 'attract' ? 92 / 3.6 : 110 / 3.6, this.auto);
      drive = this.auto;
      if (this.autopilot.wedged) { this.recover(); this.autopilot.reset(laneOf(this.d)); }
    }
    traffic.update(DT, player, this.s, this.d);
    // On a keyboard, letting go straightens the car up. A stick or wheel is left alone.
    sampleRoad(this.s, 0, pose); const vel = player.velocity, along = vel.x * pose.fx + vel.z * pose.fz; player.drift = !drive.analog && drive.steer === 0 && along > 12 ? Math.atan2(vel.x * pose.rx + vel.z * pose.rz, along) : null;
    player.update(DT, drive);
    const vx = player.velocity.x, vy = player.velocity.y, vz = player.velocity.z;
    physics.world.step(physics.events);
    player.afterStep(DT); traffic.afterStep();
    this.collisions(Math.hypot(player.velocity.x - vx, (player.velocity.y - vy) * 0.3, player.velocity.z - vz), player.velocity.x - vx, player.velocity.z - vz);
    this.advance();
    this.ticks++;
  }

  private collisions(dv: number, dx: number, dz: number): void {
    const { player, traffic, physics } = this; let hit: { v: TrafficVehicle | undefined } | null = null;
    this.impactCooldown = Math.max(0, this.impactCooldown - DT);
    physics.events.drainCollisionEvents((a, b, started) => {
      const mine = player.colliders.some((c) => c.handle === a) ? b : player.colliders.some((c) => c.handle === b) ? a : -1;
      if (mine < 0) {
        if (!started) return;
        const p = traffic.byCollider(a), q = traffic.byCollider(b);
        if (p && q) { traffic.strike(p); traffic.strike(q); }
        return;
      }
      if (mine === physics.road.handle) return;
      if (!started) { this.touching.delete(mine); return; }
      this.touching.add(mine);
      const v = traffic.byCollider(mine);
      if (v) traffic.strike(v);
      if (this.phase !== 'running') return;
      if (this.options.mode !== 'cutup') this.scorer.contact(v); else if (v) this.scorer.contact(v); else this.scorer.breakChain();
      if (!hit?.v) hit = { v }; this.lastHit = v;
    });
    // Cars that lean on each other can turn into a real crash without letting go first.
    if (!hit && this.touching.size > 0 && dv >= SCORING.crash && this.phase === 'running') hit = { v: this.lastHit?.active ? this.lastHit : undefined };
    if (hit) this.struck(dv, dx, dz, (hit as { v: TrafficVehicle | undefined }).v);
    this.scraping = this.touching.size > 0 ? player.speed : 0;
  }
  private lastHit: TrafficVehicle | undefined;

  private struck(dv: number, dx: number, dz: number, v: TrafficVehicle | undefined): void {
    const { player } = this, { right, fwd } = player, b = player.spec.body, crash = dv >= SCORING.crash;
    // Straight after a light touch only a real crash counts. The pause must never swallow one.
    if (this.downed > 0 || (this.impactCooldown > 0 && !(crash && !this.bang))) return;
    this.impactCooldown = SCORING.impactCooldown; this.impacts++; this.bang = crash;
    // The point of the car that touched: towards the other car, or the corner that is nearest to the wall.
    const px = v ? v.pose.pos.x - player.pose.pos.x : 0, pz = v ? v.pose.pos.z - player.pose.pos.z : 0, out = Math.sign(this.d) || 1, nose = fwd.x * pose.rx + fwd.z * pose.rz;
    const x = v ? clamp(px * right.x + pz * right.z, -b.halfWidth, b.halfWidth) : out * b.halfWidth, z = v ? clamp(px * fwd.x + pz * fwd.z, -b.tailZ, -b.noseZ) : nose * out > -0.02 ? -b.noseZ : -b.tailZ, side = Math.sign(x) || 1;
    this.scrapeSide = side; this.events.push({ type: 'impact', intensity: dv, with: v ? 'traffic' : 'wall', side, at: { x, z }, crash });
    if (this.options.mode !== 'cutup') return;
    if (!crash) { this.events.push({ type: 'tap', lost: this.scorer.tap(SCORING.tapCost) }); return; }
    // A run that is over is over: the blow turns the car round the way it pushed, and it slides out on locked wheels.
    const r = dx * right.x + dz * right.z, f = dx * fwd.x + dz * fwd.z, turn = ((z * r - x * f) * player.spec.physics.mass) / player.spec.physics.inertia.y, way = Math.sign(turn) || -side;
    player.lost = true; if (!v) { const k = -out * clamp(dv * 1.1, 4, 6), w = player.body.linvel(); player.body.setLinvel({ x: w.x + pose.rx * k, y: w.y + 0.9, z: w.z + pose.rz * k }, true); } this.whirl = -way * clamp(Math.abs(turn) * 0.8, 1.7, 2.6); player.twist(this.whirl); this.over('crash');
  }
  private bang = false;
  /** How fast the crashed car wants to turn, rad/s. The wall it leans on may not stop the spin at once. */
  private whirl = 0;

  private advance(): void {
    const { player } = this, p = player.pose.pos;
    project(p.x, p.z, this.s, this.proj);
    const ds = deltaS(this.s, this.proj.s);
    if (Math.abs(ds) < 5) { this.progress += ds; this.s = this.proj.s; this.d = this.proj.d; }
    sampleRoad(this.s, 0, pose);
    this.roadSpeed = player.velocity.x * pose.fx + player.velocity.y * pose.fy + player.velocity.z * pose.fz;
    this.wrongWay = this.downed <= 0 && player.fwd.x * pose.fx + player.fwd.z * pose.fz < -0.3;

    const lost = p.y < pose.y - 4 || Math.abs(this.d) > 14, rolled = player.up.y < 0.35;
    this.stuck = rolled ? this.stuck + DT : 0;
    if (lost || this.stuck > 2) { this.recover(); return; }
    if (this.phase === 'attract' || this.phase === 'finished') return;

    this.time += DT;
    if (this.options.mode === 'cutup') {
      if (this.downed > 0) return;
      this.runTime += DT; this.slowFor = player.speed < SCORING.slow && this.scorer.score > 0 ? this.slowFor + DT : 0;
      if (this.slowFor > SCORING.slowTime) { this.over('slow'); return; }
    }
    this.topSpeed = Math.max(this.topSpeed, player.speed);
    this.scorer.update(DT, { s: this.s, d: this.d, v: this.roadSpeed, footprint: player.footprint }, this.traffic.vehicles, (award) => this.events.push({ type: 'pass', award }));

    if (this.options.mode !== 'sprint') { if (this.progress >= (this.lap + 1) * LENGTH) { this.lap++; this.events.push({ type: 'lap', lap: this.lap }); } return; }
    const span = SCORING.sprint / SCORING.checkpoints;
    const next = this.checkpoint + 1;
    if (this.progress < next * span) return;
    this.checkpoint++;
    if (this.checkpoint < SCORING.checkpoints) { this.events.push({ type: 'checkpoint', index: this.checkpoint, time: this.time }); return; }
    this.phase = 'finished'; this.autopilot.reset(laneOf(this.d));
    // Interpolate the crossing inside the tick.
    const over = (this.progress - SCORING.sprint) / Math.max(1, this.roadSpeed);
    const raw = this.time - Math.min(DT, Math.max(0, over));
    this.result = { ...this.summary(), rawTime: raw, time: raw + this.penalty, finished: true, distance: SCORING.sprint };
    this.events.push({ type: 'finish', result: this.result });
  }

  summary(): RunResult {
    // In Cut Up the best run of the session counts, the one still going included.
    const now = this.run(), top = this.options.mode === 'cutup' && this.best && this.best.score > now.score ? this.best : now;
    return this.result ?? {
      mode: this.options.mode, runs: this.runs, time: this.time + this.penalty, rawTime: this.time, penalty: this.penalty,
      score: top.score, passes: top.passes, bestChain: top.chain, topSpeed: this.topSpeed, impacts: this.impacts, finished: false, distance: Math.max(0, this.progress),
    };
  }
}
