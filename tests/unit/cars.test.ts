import { beforeAll, describe, expect, it } from 'vitest';
import { CARS, CAR_IDS, tuned } from '../../src/config/cars';
import type { CarId, Tune } from '../../src/config/cars';
import { Game } from '../../src/sim/game';
import { neutralInput } from '../../src/sim/input';
import type { DriveInput } from '../../src/sim/input';
import { PlayerCar } from '../../src/sim/player';
import type { Assist } from '../../src/sim/player';
import { createStripWorld, initPhysics } from '../../src/sim/world';

const DT = 1 / 120;
beforeAll(initPhysics);

function rig(id: CarId, kmh = 0, assist: Assist = 'standard', tune: Tune = 'stock') {
  const physics = createStripWorld(); physics.world.timestep = DT;
  const car = new PlayerCar(physics, tuned(id, tune)); car.assist = assist; car.place(0, 0, 5000, { x: 0, y: 0, z: 0, w: 1 }, kmh / 3.6);
  const input = neutralInput(); let t = 0;
  return { car, time: () => t, step: (n: number, set: Partial<DriveInput> = {}, each?: () => void) => { Object.assign(input, set); for (let i = 0; i < n; i++) { car.savePrevious(); car.update(DT, input); physics.world.step(physics.events); car.afterStep(DT); t += DT; each?.(); } } };
}
/** Seconds from rest to each speed, interpolated between steps. */
function sprint(id: CarId, tune: Tune): { times: number[]; top: number; gears: number[] } {
  const { car, step, time } = rig(id, 0, 'standard', tune); step(120); const t0 = time(), marks = [100, 200], times: number[] = [], gears: number[] = []; let last = 0;
  step(120 * 45, { throttle: 1 }, () => { const v = car.speed * 3.6, want = marks[times.length]; if (want && v >= want) times.push(time() - DT * ((v - want) / (v - last)) - t0); last = v; if (gears.at(-1) !== car.drivetrain.gear) gears.push(car.drivetrain.gear); });
  return { times, top: last, gears };
}
function stop(id: CarId, tune: Tune): number { const { car, step } = rig(id, 108, 'standard', tune); step(60); let from = 0; step(120 * 6, { brake: 1 }, () => { if (!from && car.speed * 3.6 <= 100) from = car.pose.pos.z; }); return Math.abs(car.pose.pos.z - from); }

/** Stock braking distance from 100 km/h, m. */
const BRAKE: Record<CarId, [number, number]> = { m4: [34, 38], carrera4s: [33, 38], turbo930: [40, 46], e39: [38, 43], e60: [35, 40], f90: [33, 38], countach: [29, 34], stradale: [41, 48] };

describe.each(CAR_IDS)('%s', (id) => {
  it('stands level on four wheels with its own mass', () => {
    const { car, step } = rig(id); step(360);
    expect(car.body.mass()).toBeCloseTo(CARS[id].physics.mass, 0); expect(car.wheelsDown).toBe(4); expect(Math.abs(car.pose.pos.y - 0.5)).toBeLessThan(0.02);
    for (const t of car.pose.travel) expect(Math.abs(t)).toBeLessThan(0.02);
  });
  it.each(['stock', 'street'] as const)('matches the figures on its card, %s', (tune) => {
    const run = sprint(id, tune), m = stop(id, tune), card = CARS[id].measured[tune]; expect(Math.abs(card.to100 - run.times[0]!)).toBeLessThan(0.06); expect(Math.abs(card.top - run.top)).toBeLessThan(2);
    expect(run.gears).toEqual([...run.gears].sort((a, b) => a - b)); if (tune === 'stock') { expect(m).toBeGreaterThan(BRAKE[id][0]); expect(m).toBeLessThan(BRAKE[id][1]); } else expect(m).toBeLessThan(BRAKE[id][0] * 0.95);
  });
  it('leans, dives and squats like a car', () => {
    const { car, step } = rig(id, 140); const deg = (x: number): number => Math.asin(x) * 57.3; let roll = 0, dive = 0, squat = 0;
    step(60); step(150, { steer: 1 }, () => { roll = Math.max(roll, Math.abs(deg(car.right.y))); }); expect(roll).toBeGreaterThan(1.3); expect(roll).toBeLessThan(4);
    const b = rig(id, 150); b.step(40); b.step(90, { brake: 1 }, () => { dive = Math.min(dive, deg(b.car.fwd.y)); }); expect(dive).toBeLessThan(-1); expect(dive).toBeGreaterThan(-3.2);
    const a = rig(id); a.step(120); a.step(120, { throttle: 1 }, () => { squat = Math.max(squat, deg(a.car.fwd.y)); }); expect(squat).toBeGreaterThan(0.7); expect(squat).toBeLessThan(3);
  });
  it('settles into a gear at part throttle without hunting', () => {
    for (const throttle of [0.25, 0.5, 0.75]) { const { car, step } = rig(id, 80); step(120 * 12, { throttle }); const before = car.drivetrain.shifts; step(120 * 8); expect(car.drivetrain.shifts - before, `throttle ${throttle}`).toBeLessThanOrEqual(1); }
  });
  it('changes lanes at 180 km/h without spinning, with and without the assist', () => {
    for (const assist of ['standard', 'raw'] as const) {
      const { car, step } = rig(id, 180, assist); let slip = 0; const watch = (): void => { slip = Math.max(slip, Math.abs(Math.atan2(car.lateralSpeed, car.forwardSpeed))); };
      step(60, { throttle: 0.5 }); step(72, { steer: 0.7 }, watch); step(72, { steer: -0.7 }, watch); step(300, { steer: 0 }, watch);
      const yaw = Math.atan2(car.fwd.x, -car.fwd.z); console.log(`${id} ${assist}: slip ${((slip * 180) / Math.PI).toFixed(1)} deg, moved ${car.pose.pos.x.toFixed(1)} m, final yaw ${((yaw * 180) / Math.PI).toFixed(1)} deg`);
      expect(car.wheelsDown).toBe(4); expect(slip).toBeLessThan(assist === 'raw' ? 0.3 : 0.12); expect(Math.abs(yaw)).toBeLessThan(0.3); expect(car.up.y).toBeGreaterThan(0.99);
    }
  });
  it('fits its collision box around its wheels', () => {
    const b = CARS[id].body; for (const w of b.wheels) { expect(w.z - w.radius).toBeGreaterThan(b.noseZ); expect(w.z + w.radius).toBeLessThan(b.tailZ); expect(Math.abs(w.x)).toBeLessThan(b.halfWidth); }
  });
});

describe('changing cars', () => {
  it('rebuilds the player once and leaves nothing behind', () => {
    const base = { mode: 'free', density: 'normal', assist: 'standard', seed: 5 } as const, g = new Game(base), count = (): number[] => [g.physics.world.bodies.len(), g.physics.world.colliders.len()], before = count();
    for (const car of [...CAR_IDS, ...CAR_IDS]) { g.start({ ...base, car }); expect(g.player.spec.id).toBe(car); for (let i = 0; i < 30; i++) g.tick(neutralInput()); expect(count()).toEqual(before); }
    g.attract('turbo930'); expect(g.player.spec.id).toBe('turbo930'); expect(g.phase).toBe('attract');
    g.start(base); expect(g.player.spec.id).toBe('m4');
  });
  it('gives only the 930 turbo lag', () => {
    const { car, step } = rig('turbo930', 90); step(12, { throttle: 1 }); const early = car.drivetrain.boost; step(240); expect(early).toBeLessThan(0.3); expect(car.drivetrain.boost).toBeGreaterThan(0.85);
    const m4 = rig('m4', 90); m4.step(12, { throttle: 1 }); expect(m4.car.drivetrain.boost).toBe(1);
  });
});

it('keeps its wheels when placed at a standstill', () => {
  for (const id of CAR_IDS) { const { car, step } = rig(id); step(120, { brake: 1 }); expect(car.pose.spin.every(Number.isFinite), id).toBe(true); }
});
