import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../../src/sim/game';
import type { RunOptions } from '../../src/sim/game';
import { neutralInput } from '../../src/sim/input';
import { DT } from '../../src/sim/loop';
import { Autopilot } from '../../src/sim/autopilot';
import { EDGE, LANE_CENTERS, sampleRoad } from '../../src/sim/road';
import { initPhysics } from '../../src/sim/world';

beforeAll(initPhysics);
const opts = (o: Partial<RunOptions> = {}): RunOptions => ({ mode: 'sprint', density: 'none', assist: 'standard', seed: 7, ...o });

function autoRun(g: Game, seconds: number, kmh: number, each?: () => void) {
  const pilot = new Autopilot(), input = neutralInput();
  for (let i = 0; i < seconds / DT && g.phase === 'running'; i++) {
    pilot.drive(DT, g.player, g.s, g.d, g.traffic, kmh / 3.6, input); g.tick(input); each?.();
  }
}

describe('traffic', () => {
  it('opens with a slower car 70 to 100 m ahead and a free lane beside it', () => {
    const o = opts({ density: 'normal' }); const g = new Game(o); g.start(o);
    const near = g.traffic.vehicles.filter((v) => v.active && v.rel > 0 && v.rel < 120);
    const lead = near.filter((v) => v.lane === 2).sort((a, b) => a.rel - b.rel)[0]!;
    expect(lead.rel).toBeGreaterThan(70); expect(lead.rel).toBeLessThan(100); expect(lead.v).toBeLessThan(25);
    expect(near.some((v) => v.lane === 1)).toBe(false);
  });

  it('lets a keyboard driver make a clean first pass', () => {
    const o = opts({ density: 'normal' }); const g = new Game(o); g.start(o); const input = neutralInput();
    for (let i = 0; i < 120 * 5.5; i++) {
      const t = i / 120; input.throttle = 1;
      input.steer = t > 1.2 && t < 1.62 ? -1 : t > 1.9 && t < 2.3 ? 1 : 0;
      // Then small taps to follow the road, as a person would.
      if (t > 2.6) { const p = sampleRoad(g.s, 0); const head = g.player.fwd.x * p.rx + g.player.fwd.z * p.rz; const e = (LANE_CENTERS[1]! - g.d) * 0.03 - head; input.steer = Math.abs(e) > 0.012 ? Math.sign(e) : 0; }
      g.tick(input);
    }
    console.log(`first 5.5 s: ${g.scorer.passes} passes, ${g.scorer.score} points, impacts ${g.impacts}`);
    expect(g.scorer.passes).toBeGreaterThan(0); expect(g.impacts).toBe(0);
  });

  it('keeps lorries and coaches in the slower lanes, and never lets anything overlap them', () => {
    const o = opts({ mode: 'free', density: 'dense', seed: 9 }); const g = new Game(o); g.start(o); let seen = 0, wrong = 0, close = 0, fast = 0;
    autoRun(g, 90, 190, () => {
      if (g.ticks % 24) return; const a = g.traffic.vehicles.filter((v) => v.active && v.mode === 'ai');
      for (const v of a) { if (!v.spec.heavy) continue; seen++; if (v.lane < 2 || v.targetLane < 2) wrong++; if (v.v > 105 / 3.6) fast++; for (const q of a) if (q !== v && q.lane === v.lane && q.targetLane === v.targetLane && Math.abs(q.rel - v.rel) < (q.spec.length + v.spec.length) / 2) close++; }
    });
    expect(seen).toBeGreaterThan(500); expect([wrong, close, fast]).toEqual([0, 0, 0]);
  });

  for (const density of ['light', 'normal', 'dense'] as const) it(`keeps ${density} traffic on the road, apart and passable`, () => {
    const o = opts({ mode: 'free', density, seed: 21 }); const g = new Game(o); g.start(o);
    let overlaps = 0, off = 0, changes = 0, maxDecel = 0, wall = 0, worstWall = 0, slow = 0, n = 0; const target = new Map<number, number>();
    autoRun(g, 100, 170, () => {
      if (g.ticks % 12) return;
      const a = g.traffic.vehicles.filter((v) => v.active && v.mode !== 'wreck');
      for (const v of a) {
        n++; if (v.v < 12) slow++;
        if (Math.abs(v.d) > 7.3) off++; maxDecel = Math.max(maxDecel, -v.a);
        if (v.targetLane !== v.lane && target.get(v.slot) !== v.targetLane) changes++;
        target.set(v.slot, v.targetLane !== v.lane ? v.targetLane : -1);
        for (const w of a) if (w.slot > v.slot && Math.abs(w.rel - v.rel) < (w.spec.length + v.spec.length) / 2 && Math.abs(w.d - v.d) < (w.spec.width + v.spec.width) / 2) overlaps++;
      }
      const blocked = a.some((q) => q.rel > 8 && q.rel < 300 && [0, 1, 2, 3].every((l) => a.some((w) => w.lane === l && Math.abs(w.rel - q.rel) < 7)));
      wall = blocked ? wall + 0.1 : 0; worstWall = Math.max(worstWall, wall);
    });
    console.log(`${density}: active ${g.traffic.activeCount}, passes ${g.scorer.passes}, lane changes ${changes}, max decel ${maxDecel.toFixed(1)}, overlaps ${overlaps}, longest wall ${worstWall.toFixed(1)} s, impacts ${g.impacts}, recycled ${g.traffic.recycled}`);
    expect(overlaps).toBe(0); expect(off).toBe(0); expect(changes).toBeGreaterThan(0); expect(worstWall).toBeLessThan(9);
    expect(g.traffic.activeCount).toBeGreaterThan({ light: 10, normal: 20, dense: 30 }[density]); expect(slow / n).toBeLessThan(0.05);
  });

  it('exchanges momentum on impact, then frees the player', () => {
    const o = opts({ mode: 'free', density: 'normal' }); const g = new Game(o); g.start(o);
    const pilot = new Autopilot(), input = neutralInput(); let hit = 0, vBefore = 0, vAfter = 0, struck = -1;
    for (let i = 0; i < 120 * 14; i++) {
      pilot.drive(DT, g.player, g.s, g.d, g.traffic, 45, input, false); input.throttle = 1; input.brake = 0;
      const v0 = g.player.speed; g.tick(input);
      if (!hit && g.impacts) { hit = i; vBefore = v0; vAfter = g.player.speed; struck = g.traffic.vehicles.find((v) => v.mode === 'wreck')?.slot ?? -1; }
      if (hit && i > hit + 240) break;
    }
    const v = g.traffic.vehicles[struck]!;
    console.log(`rear-ended slot ${struck}: player ${(vBefore * 3.6).toFixed(0)} > ${(vAfter * 3.6).toFixed(0)} km/h, impacts ${g.impacts}, up ${g.player.up.y.toFixed(2)}`);
    expect(struck).toBeGreaterThanOrEqual(0); expect(vAfter).toBeLessThan(vBefore); expect(vAfter).toBeGreaterThan(8);
    expect(g.scorer.passes).toBe(0); expect(v.body.numColliders()).toBe(1); expect(g.player.up.y).toBeGreaterThan(0.9);
  });

  it('keeps body and collider counts constant over restarts', () => {
    const o = opts({ density: 'dense' }); const g = new Game(o); const count = () => [g.physics.world.bodies.len(), g.physics.world.colliders.len()];
    const first = count(); for (let i = 0; i < 6; i++) { g.start(o); autoRun(g, 5, 200); } expect(count()).toEqual(first);
  });

  it('survives wrong-way driving', () => {
    const o = opts({ mode: 'free', density: 'normal' }); const g = new Game(o); g.start(o); const input = neutralInput();
    for (let i = 0; i < 120 * 3; i++) { input.brake = 1; g.tick(input); }
    for (let i = 0; i < 120 * 25; i++) { const t = i / 120; input.brake = 0; input.throttle = t < 6 ? 0.35 : 0.5; input.steer = !g.wrongWay && t < 12 ? 1 : 0; g.tick(input); }
    expect(g.scorer.passes).toBe(0); expect(Number.isFinite(g.player.pose.pos.x)).toBe(true); expect(Math.abs(g.d)).toBeLessThan(EDGE);
  });
});
