import { beforeAll, describe, expect, it } from 'vitest';
import { PlayerCar } from '../../src/sim/player';
import { neutralInput } from '../../src/sim/input';
import type { DriveInput } from '../../src/sim/input';
import { createStripWorld, initPhysics } from '../../src/sim/world';

const DT = 1 / 120;
beforeAll(initPhysics);

function rig(speedKmh = 0, assist: 'standard' | 'raw' = 'standard') {
  const physics = createStripWorld();
  physics.world.timestep = DT;
  const car = new PlayerCar(physics);
  car.assist = assist;
  car.place(0, 0, 5000, { x: 0, y: 0, z: 0, w: 1 }, speedKmh / 3.6);
  const input = neutralInput();
  let t = 0;
  const step = (n: number, set: Partial<DriveInput> = {}, each?: () => void) => {
    Object.assign(input, set);
    for (let i = 0; i < n; i++) { car.savePrevious(); car.update(DT, input); physics.world.step(physics.events); car.afterStep(DT); t += DT; each?.(); }
  };
  return { car, step, time: () => t };
}
const kmh = (v: number) => v * 3.6;

describe('M4 on the flat dry strip', () => {
  it('has the intended mass and sits level on all four wheels', () => {
    const { car, step } = rig();
    step(360);
    expect(car.body.mass()).toBeCloseTo(1550, 0);
    expect(car.wheelsDown).toBe(4);
    expect(Math.abs(car.pose.pos.y - 0.5)).toBeLessThan(0.015);
    for (const t of car.pose.travel) expect(Math.abs(t)).toBeLessThan(0.015);
    // Rapier reports a mid-substep vertical velocity at rest, so check actual movement.
    const a = { ...car.pose.pos }; step(240);
    expect(Math.hypot(car.pose.pos.x - a.x, car.pose.pos.y - a.y, car.pose.pos.z - a.z)).toBeLessThan(0.001);
  });

  it('accelerates along -Z and turns right for positive steering', () => {
    const { car, step } = rig();
    step(240, { throttle: 0.4 });
    expect(car.fwd.z).toBeLessThan(-0.99); expect(car.velocity.z).toBeLessThan(-1);
    expect(car.pose.spin[2]).toBeGreaterThan(1);
    step(120, { steer: 0.5 });
    expect(car.fwd.x).toBeGreaterThan(0.05); expect(car.pose.steer).toBeLessThan(0);
  });

  it('reaches 100 km/h in 4 to 5.5 s with orderly shifts', () => {
    const { car, step, time } = rig();
    step(120);
    const t0 = time(); let last = 0, hit = 0, hit200 = 0; const gears: number[] = [];
    step(120 * 24, { throttle: 1 }, () => {
      const v = kmh(car.speed);
      if (!hit && v >= 100) hit = time() - DT * ((v - 100) / (v - last)) - t0;
      if (!hit200 && v >= 200) hit200 = time() - DT * ((v - 200) / (v - last)) - t0;
      last = v; if (gears.at(-1) !== car.drivetrain.gear) gears.push(car.drivetrain.gear);
    });
    console.log(`0-100 ${hit.toFixed(2)} s, 0-200 ${hit200.toFixed(2)} s, after 24 s ${last.toFixed(0)} km/h, gears ${gears.join('>')}`);
    expect(hit).toBeGreaterThan(4); expect(hit).toBeLessThan(5.5);
    expect(gears).toEqual([...gears].sort((a, b) => a - b));
    expect(Math.abs(car.pose.pos.x)).toBeLessThan(4); // Hands off the wheel over a kilometre of uneven road.
  });

  it('stops from 100 km/h in 34 to 42 m without veering', () => {
    const { car, step } = rig(112);
    let z100 = 0, vLast = 999, zLast = 0;
    step(120 * 5, { brake: 1 }, () => {
      const v = kmh(car.speed), z = car.pose.pos.z;
      if (!z100 && v <= 100) z100 = zLast + ((z - zLast) * (vLast - 100)) / (vLast - v);
      vLast = v; zLast = z;
    });
    const d = z100 - car.pose.pos.z;
    console.log(`100-0 ${d.toFixed(1)} m`);
    expect(d).toBeGreaterThan(33); expect(d).toBeLessThan(40);
    expect(Math.abs(car.pose.pos.x)).toBeLessThan(0.2); expect(car.speed).toBeLessThan(0.1);
  });

  for (const assist of ['standard', 'raw'] as const) it(`settles after a 180 km/h two-tap lane change (${assist})`, () => {
    const { car, step } = rig(180, assist);
    step(60, { throttle: 0.35 });
    const x0 = car.pose.pos.x; let peakYaw = 0, peakSlip = 0, peakG = 0;
    const watch = () => { peakYaw = Math.max(peakYaw, Math.abs(car.yawRate)); peakSlip = Math.max(peakSlip, Math.abs(Math.atan2(car.lateralSpeed, car.forwardSpeed))); peakG = Math.max(peakG, Math.abs(car.yawRate * car.speed) / 9.81); };
    step(54, { steer: 1 }, watch); step(24, { steer: 0 }, watch); step(54, { steer: -1 }, watch); step(180, { steer: 0 }, watch);
    console.log(`${assist}: moved ${(car.pose.pos.x - x0).toFixed(2)} m, peak slip ${(peakSlip * 57.3).toFixed(1)} deg, peak ${peakG.toFixed(2)} g, final yaw rate ${car.yawRate.toFixed(4)}`);
    expect(car.pose.pos.x - x0).toBeGreaterThan(2.2); expect(car.pose.pos.x - x0).toBeLessThan(8);
    expect(peakSlip).toBeLessThan(assist === 'raw' ? 0.3 : 0.1); expect(Math.abs(car.yawRate)).toBeLessThan(0.02);
    expect(car.wheelsDown).toBe(4);
  });

  it('slows gradually when the throttle is released at 200 km/h', () => {
    const { car, step } = rig(200);
    step(120 * 3, { throttle: 0 });
    const v = kmh(car.speed); console.log(`200 km/h coasts to ${v.toFixed(1)} in 3 s`);
    expect(v).toBeLessThan(194); expect(v).toBeGreaterThan(165);
  });

  it('holds a sustained high-speed corner with mild understeer', () => {
    const { car, step } = rig(140);
    step(120 * 4, { steer: 1, throttle: 0.6 });
    const beta = Math.abs(Math.atan2(car.lateralSpeed, car.forwardSpeed)) * 57.3;
    const latG = Math.abs(car.yawRate * car.speed) / 9.81;
    console.log(`full steer: ${kmh(car.speed).toFixed(0)} km/h, ${latG.toFixed(2)} g, slip ${beta.toFixed(1)} deg`);
    expect(latG).toBeGreaterThan(0.7); expect(latG).toBeLessThan(1.35); expect(beta).toBeLessThan(9);
  });

  it('rotates on the handbrake and can be gathered up again', () => {
    const { car, step } = rig(80);
    let peak = 0;
    step(70, { steer: 1, handbrake: true }, () => { peak = Math.max(peak, Math.abs(car.yawRate)); });
    step(300, { steer: 0, handbrake: false });
    console.log(`handbrake peak yaw ${peak.toFixed(2)} rad/s`);
    expect(peak).toBeGreaterThan(0.5); expect(Math.abs(car.yawRate)).toBeLessThan(0.1);
  });

  it('only reverses after a second, deliberate press', () => {
    const { car, step } = rig(30);
    step(120 * 4, { brake: 1 });
    expect(car.reversing).toBe(false); expect(car.speed).toBeLessThan(0.1);
    step(20, { brake: 0 }); step(180, { brake: 1 });
    expect(car.reversing).toBe(true); expect(car.forwardSpeed).toBeLessThan(-2);
    step(400, { brake: 0, throttle: 1 });
    expect(car.reversing).toBe(false); expect(car.forwardSpeed).toBeGreaterThan(3);
  });

  it('locks and spins its wheels only without help', () => {
    const lock = (assist: 'standard' | 'raw'): number => { const { car, step } = rig(100, assist); step(30); let worst = 0; step(100, { brake: 1 }, () => { if (car.speed > 8) worst = Math.max(worst, car.wheelSlip(0), car.wheelSlip(1)); }); return worst; };
    expect(lock('standard')).toBeLessThan(1.6); expect(lock('raw')).toBeGreaterThan(4);
    const burn = (assist: 'standard' | 'raw'): number => { const { car, step } = rig(0, assist); step(120); let revs = 0; step(60, { throttle: 1 }, () => { revs = Math.max(revs, car.wheelSlip(2)); }); return revs; };
    expect(burn('standard')).toBeLessThan(2.2); expect(burn('raw')).toBeGreaterThan(3);
  });
  it('answers the steering quickly at 200 km/h', () => {
    const { car, step, time } = rig(200); step(60, { throttle: 0.4 }); const t0 = time(); let at = 0; step(120, { steer: 1 }, () => { if (!at && Math.abs(car.felt.lat) > 6.2) at = time() - t0; }); expect(at).toBeGreaterThan(0.1); expect(at).toBeLessThan(0.36);
  });

  it('standard assist gathers up a slide sooner than raw', () => {
    const slide = (assist: 'standard' | 'raw'): number => {
      const { car, step } = rig(120, assist);
      step(70, { steer: 1, handbrake: true });
      let sum = 0; step(180, { steer: 0, handbrake: false }, () => { sum += Math.abs(Math.atan2(car.lateralSpeed, Math.max(1, car.forwardSpeed))) / 120; });
      return sum * 57.3;
    };
    const standard = slide('standard'), raw = slide('raw');
    console.log(`slide after handbrake: standard ${standard.toFixed(2)}, raw ${raw.toFixed(2)} degree-seconds`);
    expect(standard).toBeLessThan(raw * 0.97);
  });
});
