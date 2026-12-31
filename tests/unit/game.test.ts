import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../../src/sim/game';
import type { RunOptions } from '../../src/sim/game';
import { neutralInput } from '../../src/sim/input';
import { SCORING } from '../../src/config/scoring';
import { DT, FixedLoop } from '../../src/sim/loop';
import { Autopilot } from '../../src/sim/autopilot';
import { EDGE, LENGTH, deltaS, project, sampleRoad } from '../../src/sim/road';
import { RAPIER, RAY_GROUPS, createRoadWorld, initPhysics } from '../../src/sim/world';

beforeAll(initPhysics);
const opts = (o: Partial<RunOptions> = {}): RunOptions => ({ mode: 'sprint', density: 'none', assist: 'standard', seed: 7, ...o });

function autoRun(g: Game, seconds: number, kmh: number, each?: () => void) {
  const pilot = new Autopilot(), input = neutralInput();
  for (let i = 0; i < seconds / DT && g.phase === 'running'; i++) {
    pilot.drive(DT, g.player, g.s, g.d, g.traffic, kmh / 3.6, input); g.tick(input); each?.();
  }
}

describe('route projection', () => {
  it('inverts the sampler around the whole loop', () => {
    const out = { s: 0, d: 0 };
    for (let s = 0; s < LENGTH; s += 71) for (const d of [-9, -1.8, 0, 5.5, 9]) {
      const p = sampleRoad(s, d); project(p.x, p.z, s + 7, out);
      expect(Math.abs(deltaS(out.s, s))).toBeLessThan(0.02); expect(Math.abs(out.d - d)).toBeLessThan(0.02);
    }
  });
});

describe('road and sprint', () => {
  it('has no gaps for suspension rays anywhere on the loop', () => {
    const { world } = createRoadWorld(); let miss = 0, off = 0;
    for (let s = 0; s < LENGTH; s += 0.93) for (const d of [-9, -5.4, 0, 0.013, 5.4, 9]) {
      const q = sampleRoad(s, d), h = world.castRay(new RAPIER.Ray({ x: q.x, y: q.y + 0.5, z: q.z }, { x: 0, y: -1, z: 0 }), 1, true, undefined, RAY_GROUPS);
      if (!h) miss++; else if (Math.abs(h.timeOfImpact - 0.5) > 0.004) off++;
    }
    expect([miss, off]).toEqual([0, 0]);
  });

  it('completes a full sprint without ray dropouts, launches or a false finish', () => {
    const g = new Game(opts()); g.start(opts());
    let airborne = 0, worstD = 0, finishAt = 0, minY = 9;
    autoRun(g, 260, 205, () => {
      if (g.player.wheelsDown < 4) airborne++;
      worstD = Math.max(worstD, Math.abs(g.d)); if (g.phase === 'finished') finishAt = g.progress;
      minY = Math.min(minY, g.player.up.y);
    });
    const r = g.summary();
    console.log(`sprint ${r.time.toFixed(2)} s, wheel dropouts ${airborne}, max offset ${worstD.toFixed(2)} m`);
    expect(g.phase).toBe('finished'); expect(finishAt).toBeGreaterThanOrEqual(SCORING.sprint);
    expect(airborne).toBe(0); expect(worstD).toBeLessThan(3.4); expect(minY).toBeGreaterThan(0.985);
    expect(g.events.filter((e) => e.type === 'checkpoint')).toHaveLength(4); expect(r.impacts).toBe(0);
  });

  it('cannot finish by reversing over the line', () => {
    const g = new Game(opts()); g.start(opts());
    const input = neutralInput();
    for (let i = 0; i < 120 * 5; i++) { input.brake = 1; g.tick(input); }
    input.brake = 0; for (let i = 0; i < 30; i++) g.tick(input);
    for (let i = 0; i < 120 * 25; i++) { input.brake = 1; input.steer = 0; g.tick(input); }
    expect(g.progress).toBeLessThan(-20); expect(g.phase).toBe('running'); expect(g.checkpoint).toBe(0);
    input.brake = 0; input.throttle = 1; for (let i = 0; i < 120 * 5; i++) g.tick(input);
    expect(g.phase).toBe('running');
  });

  it('contains a high-speed barrier hit and reports it once', () => {
    for (const steer of [1, -1]) {
      const g = new Game(opts({ mode: 'free' })); g.start(opts({ mode: 'free' }));
      autoRun(g, 14, 240);
      const input = neutralInput(); let maxD = 0;
      for (let i = 0; i < 120 * 3; i++) { input.throttle = 1; input.steer = steer; g.tick(input); maxD = Math.max(maxD, Math.abs(g.d)); }
      const hits = g.events.filter((e) => e.type === 'impact');
      console.log(`barrier at speed: max offset ${maxD.toFixed(2)}, up ${g.player.up.y.toFixed(2)}, impacts ${hits.length}, then ${(g.player.speed * 3.6).toFixed(0)} km/h`);
      expect(maxD).toBeLessThan(EDGE); expect(g.player.up.y).toBeGreaterThan(0.9); expect(hits.length).toBeGreaterThan(0); expect(hits.length).toBeLessThan(5);
      expect(g.events.some((e) => e.type === 'recover')).toBe(false);
    }
  });

  it('straightens up when a keyboard driver lets go, but not in Raw or with a stick', () => {
    const angle = (assist: 'standard' | 'raw', analog: boolean): number => { const o = opts({ mode: 'free', assist, tune: 'street' }), g = new Game(o); g.start(o); autoRun(g, 8, 200); const input = neutralInput(); input.throttle = 0.6; input.analog = analog; for (let i = 0; i < 170; i++) { input.steer = i < 42 ? -0.8 : 0; g.tick(input); } const p = sampleRoad(g.s, 0), v = g.player.velocity; return Math.abs(Math.atan2(v.x * p.rx + v.z * p.rz, v.x * p.fx + v.z * p.fz)); };
    expect(angle('standard', false)).toBeLessThan(0.022); expect(angle('raw', false)).toBeGreaterThan(0.045); expect(angle('standard', true)).toBeGreaterThan(0.045);
  });
  it('ends a Cut Up run at a crash, banks it and rolls again', () => {
    const o = opts({ mode: 'cutup', density: 'normal', tune: 'street' }), g = new Game(o); g.start(o); autoRun(g, 25, 190); const before = g.scorer.score; expect(before).toBeGreaterThan(0);
    const input = neutralInput(); let over = null as null | { score: number }, wait = 0; for (let i = 0; i < 120 * 12; i++) { input.throttle = 1; input.steer = over ? 0 : 1; g.tick(input); for (const e of g.events) if (e.type === 'over' && !over) { over = e.run; wait = i; } g.events.length = 0; if (over && g.downed <= 0 && i > wait + 10) break; }
    expect(over!.score).toBeGreaterThanOrEqual(Math.round(before * 0.7)); expect(g.runs).toBe(1); expect(g.scorer.score).toBe(0); expect(g.phase).toBe('running'); expect(g.player.speed).toBeGreaterThan(20); expect(g.summary().score).toBe(over!.score);
    // Nobody at the wheel: the new run must still have a fair start.
    Object.assign(input, neutralInput()); for (let i = 0; i < 120 * 2; i++) g.tick(input); expect(g.runs).toBe(1);
  });
  it('spins the car out at a crash, upright and away from the wall, and gives the wheel back after it', () => {
    for (const way of [1, -1]) {
      const o = opts({ mode: 'cutup', density: 'none' }), g = new Game(o); g.start(o); g.jump(700, 56); const input = neutralInput(); let turned = 0, up = 1, hit = null as null | { x: number; z: number }, wall = 0;
      for (let i = 0; i < 120 * 8 && !(hit && g.downed <= 0); i++) { input.throttle = 1; input.steer = g.downed > 0 ? 0 : way; g.tick(input); for (const e of g.events) if (e.type === 'impact' && e.crash) { hit ??= e.at; wall = Math.abs(g.d); } g.events.length = 0; if (g.downed > 0) { turned += g.player.yawRate / 120; up = Math.min(up, g.player.up.y); expect(g.wrongWay).toBe(false); } }
      expect(hit!.x * way).toBeGreaterThan(0); expect(hit!.z).toBeGreaterThan(1); expect(Math.abs(turned)).toBeGreaterThan(Math.PI * 0.8); expect(up).toBeGreaterThan(0.9); expect(wall).toBeLessThan(EDGE);
      expect(g.player.lost).toBe(false); expect(g.runs).toBe(1); expect(g.player.speed).toBeGreaterThan(20);
    }
  });
  it('never misses a real crash that follows a light touch', () => {
    const o = opts({ mode: 'cutup', density: 'none' }), g = new Game(o); g.start(o); g.jump(700, 40); const input = neutralInput(), push = (v: number): void => { const p = g.player, r = p.right, f = p.fwd; p.body.setLinvel({ x: f.x * 40 + r.x * v, y: 0, z: f.z * 40 + r.z * v }, true); };
    const kinds: boolean[] = []; let ticks = 0, first = 0; for (let i = 0; i < 120 * 14 && g.runs === 0; i++) { ticks++; input.throttle = 0.4; if (!kinds.length) push(0.6); else if (ticks === first + 12) push(9); g.tick(input); for (const e of g.events) if (e.type === 'impact') { if (!kinds.length) first = ticks; kinds.push(e.crash); } g.events.length = 0; }
    expect(kinds).toEqual([false, true]); expect(g.runs).toBe(1);
  });
  it('ends a Cut Up run that is driven too slowly, but only once there is something to lose', () => {
    const o = opts({ mode: 'cutup', density: 'normal' }), g = new Game(o); g.start(o); const input = neutralInput(); input.brake = 0.4; for (let i = 0; i < 120 * 8; i++) g.tick(input); expect(g.runs).toBe(0);
    g.scorer.score = 500; for (let i = 0; i < 120 * 5; i++) g.tick(input); expect(g.runs).toBe(1); expect(g.best!.score).toBe(500);
  });

  it('recovers to a clear lane without gaining ground, with a penalty only in Sprint', () => {
    for (const mode of ['sprint', 'free'] as const) {
      const o = opts({ mode, density: 'dense' }); const g = new Game(o); g.start(o); autoRun(g, 12, 160);
      const before = g.progress; g.recover();
      expect(g.progress).toBeLessThanOrEqual(before); expect(g.penalty).toBe(mode === 'sprint' ? 5 : 0);
      const input = neutralInput(); for (let i = 0; i < 60; i++) g.tick(input);
      expect(g.player.wheelsDown).toBe(4); expect(g.impacts - g.summary().impacts).toBe(0);
    }
  });
});

describe('determinism', () => {
  it('gives the same result at 30, 60 and 144 Hz rendering', () => {
    const run = (hz: number) => {
      const o = opts({ density: 'normal' }); const g = new Game(o); g.start(o);
      const loop = new FixedLoop(), input = neutralInput();
      while (g.ticks < 120 * 20) loop.advance(1 / hz, () => {
        if (g.ticks >= 120 * 20) return;
        const t = g.ticks / 120;
        input.throttle = t < 8 ? 1 : 0.5; input.brake = t > 15 && t < 16 ? 0.6 : 0;
        input.steer = t > 2 && t < 2.35 ? 1 : t > 2.6 && t < 2.95 ? -1 : 0; g.tick(input);
      });
      const p = g.player.pose.pos;
      return [p.x, p.y, p.z, g.scorer.score, g.traffic.vehicles.reduce((a, v) => a + v.s, 0)];
    };
    const a = run(30); expect(run(60)).toEqual(a); expect(run(144)).toEqual(a);
  });
});
