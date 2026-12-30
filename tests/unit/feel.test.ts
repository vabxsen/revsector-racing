import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EngineCore, type Throttle } from '../../src/audio/engine';
import { ENGINES, type EngineName } from '../../src/config/audio';
import { CARS } from '../../src/config/cars';
import { CameraRig } from '../../src/render/camera';
import { sampleRoad } from '../../src/sim/road';

const RATE = 48000, BLOCK = 128, names = Object.keys(ENGINES) as EngineName[];
/** Runs an engine for `secs` and returns the left channel. */
function run(core: EngineCore, secs: number, at: (t: number) => Partial<Throttle>): Float32Array {
  const out = new Float32Array(Math.floor((secs * RATE) / BLOCK) * BLOCK), r = new Float32Array(BLOCK);
  for (let i = 0; i < out.length; i += BLOCK) core.process(out.subarray(i, i + BLOCK), r, { rpm: 4000, load: 1, crackle: 0, cut: 0, inside: 0, ...at(i / RATE) });
  return out;
}
const rms = (x: Float32Array): number => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length), peak = (x: Float32Array): number => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
/** Strength of one frequency, by projecting the signal on it. */
const tone = (x: Float32Array, f: number): number => { let c = 0, s = 0; for (let i = 0; i < x.length; i++) { const w = (2 * Math.PI * f * i) / RATE, h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length); c += x[i]! * h * Math.cos(w); s += x[i]! * h * Math.sin(w); } return Math.hypot(c, s) / x.length; };

describe('engine sound', () => {
  it('every car names an engine that exists', () => { for (const c of Object.values(CARS)) expect(names, c.name).toContain(c.voice.engine ?? 'six'); });
  it('every cylinder fires once in two turns of the crank, on both banks', () => {
    for (const n of names) { const c = ENGINES[n].cylinders; expect(new Set(c.map(([d]) => d)).size, n).toBe(c.length); for (const [d] of c) { expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(720); } expect(c.filter(([, b]) => b).length, n).toBe(c.length / 2); }
  });
  it.each(names)('%s stays clean through revs, limiter, gear changes and overrun', (n) => {
    const core = new EngineCore(RATE, ENGINES[n]); let shifted = false;
    const x = run(core, 3, (t) => { if (t > 1.2 && !shifted) { shifted = true; core.shift(1); } return t < 1.2 ? { rpm: 900 + t * 6000 } : t < 2 ? { rpm: 7800, cut: Math.floor(t * 20) % 2 } : { rpm: 7000 - (t - 2) * 3500, load: 0, crackle: 1 }; });
    expect(x.every(Number.isFinite)).toBe(true); expect(peak(x)).toBeLessThanOrEqual(1); expect(rms(x)).toBeGreaterThan(0.02);
    expect(Math.abs(x.reduce((a, v) => a + v, 0) / x.length)).toBeLessThan(0.01);
    // It never drops out, not even right after the throttle closes.
    const core2 = new EngineCore(RATE, ENGINES[n]), y = run(core2, 3, (t) => (t < 1.5 ? { rpm: 6500 } : { rpm: 6000 - (t - 1.5) * 1500, load: 0, crackle: 0.7 })); for (let s = 1; s < 2.9; s += 0.1) expect(rms(y.subarray(s * RATE, (s + 0.1) * RATE)), `${n} at ${s.toFixed(1)} s`).toBeGreaterThan(0.012);
  });
  it.each(names)('%s sounds its own firing note, with overtones', (n) => {
    const rpm = 4200, x = run(new EngineCore(RATE, ENGINES[n]), 1.6, () => ({ rpm })).subarray(0.6 * RATE), turn = rpm / 60, orders = Array.from({ length: 48 }, (_, i) => (i + 1) / 2), level = orders.map((o) => Math.max(...[-2, -1, 0, 1, 2].map((d) => tone(x, o * turn + d)))), top = Math.max(...level);
    const fire = ENGINES[n].cylinders.length / 2; expect(level[fire * 2 - 1]! / top, 'firing note').toBeGreaterThan(0.12); expect(level.filter((v) => v > top * 0.05).length, 'orders heard').toBeGreaterThan(5);
    // Between the orders there is next to nothing: a note, not noise.
    const gaps = orders.slice(0, 24).map((o) => tone(x, (o + 0.25) * turn)); expect(gaps.reduce((a, v) => a + v, 0)).toBeLessThan(level.slice(0, 24).reduce((a, v) => a + v, 0) * 0.25);
  });
  it('is louder and brighter under load than off the throttle', () => {
    const on = run(new EngineCore(RATE, ENGINES.six), 1.5, () => ({ load: 1 })).subarray(RATE), off = run(new EngineCore(RATE, ENGINES.six), 1.5, () => ({ load: 0 })).subarray(RATE); expect(rms(on)).toBeGreaterThan(rms(off) * 1.3);
  });
  it('changes engine while running without a jump', () => { const c = new EngineCore(RATE, ENGINES.six); run(c, 0.5, () => ({})); c.change(ENGINES.v12); const x = run(c, 0.6, () => ({})); expect(x.every(Number.isFinite)).toBe(true); expect(peak(x)).toBeLessThanOrEqual(1); expect(rms(x.subarray(0.4 * RATE))).toBeGreaterThan(0.02); });
});

describe('sense of speed', () => {
  const settle = (speed: number, o: { reducedMotion?: boolean; speedEffects?: number; shake?: number } = {}): { fov: number; behind: number; jitter: number } => {
    const rig = new CameraRig(), pos = new THREE.Vector3(5, 0.5, 0), rot = new THREE.Quaternion(), car = { velocity: { x: 0, y: 0, z: -speed }, speed, felt: { long: 0, lat: 0, up: 0 }, rumble: 0, yawRate: 0 }; let jitter = 0, last = new THREE.Quaternion();
    for (let i = 0; i < 900; i++) { rig.update(1 / 120, pos, rot, car, 100, { fov: 56, shake: 1, reducedMotion: false, speedEffects: 1, ...o }); if (i > 600) jitter = Math.max(jitter, last.angleTo(rig.camera.quaternion)); last = rig.camera.quaternion.clone(); }
    return { fov: rig.camera.fov, behind: rig.camera.position.distanceTo(pos), jitter };
  };
  it('the view widens and trembles more the faster the car goes', () => { const a = settle(10), b = settle(40), c = settle(75); expect(b.fov).toBeGreaterThan(a.fov + 6); expect(c.fov).toBeGreaterThan(b.fov + 6); expect(c.jitter).toBeGreaterThan(a.jitter); });
  it('the camera falls back under power and closes in under braking, in every chase view and at speed', () => {
    const at = (mode: 'chase' | 'close', long: number, reducedMotion = false): number => {
      const rig = new CameraRig(), r = sampleRoad(1000, 1.825), pos = new THREE.Vector3(r.x, r.y + 0.5, r.z), rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -r.heading), car = { velocity: { x: Math.sin(r.heading) * 40, y: 0, z: -Math.cos(r.heading) * 40 }, speed: 40, felt: { long: 0, lat: 0, up: 0 }, rumble: 0, yawRate: 0 }; rig.mode = mode;
      for (let i = 0; i < 700; i++) { if (i === 500) car.felt.long = long; rig.update(1 / 120, pos, rot, car, 1000, { fov: 56, shake: 0, reducedMotion, speedEffects: 1 }); } const c = rig.camera; return 1 / (c.position.distanceTo(pos) * Math.tan((c.fov * Math.PI) / 360));
    };
    for (const mode of ['chase', 'close'] as const) { const still = at(mode, 0); expect(at(mode, 3) / still).toBeLessThan(0.92); expect(at(mode, 6) / still).toBeLessThan(at(mode, 3) / still); expect(at(mode, 6) / still).toBeGreaterThan(0.78); expect(at(mode, -10) / still).toBeGreaterThan(1.12); expect(at(mode, -10) / still).toBeLessThan(1.35); expect(at(mode, 6, true)).toBeCloseTo(at(mode, 0, true), 3); }
  });
  it('the settings switch it off', () => { const calm = settle(75, { reducedMotion: true }), none = settle(75, { speedEffects: 0 }), slow = settle(5); expect(calm.fov).toBeCloseTo(slow.fov, 0); expect(none.fov).toBeCloseTo(slow.fov, 0); expect(calm.jitter).toBeLessThan(1e-4); });
});
