import { PAINTS, STOCK, cleanPlate, fromHsv, randomPlate, toHsv, validLook } from '../../src/config/looks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_KEYS, rebind, validKeys } from '../../src/input/bindings';
import type { Bindings } from '../../src/input/bindings';
import { ROUTES } from '../../src/config/routes';
import { SPLIT, Store } from '../../src/settings';
import { SplitClock } from '../../src/splits';
import type { RunResult } from '../../src/sim/game';
import { SCORING } from '../../src/config/scoring';
import { LENGTH as ROAD } from '../../src/sim/road';

const LENGTH = SCORING.sprint;

const memory = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } } as unknown as Storage; };
beforeEach(() => { vi.stubGlobal('localStorage', memory()); vi.stubGlobal('matchMedia', () => ({ matches: false })); });
const result = (o: Partial<RunResult> = {}): RunResult => ({ mode: 'sprint', runs: 0, time: 200, rawTime: 200, penalty: 0, score: 0, passes: 0, bestChain: 0, topSpeed: 50, impacts: 0, finished: true, distance: LENGTH, ...o }) as RunResult;
const keys = (): Bindings => structuredClone(DEFAULT_KEYS);

describe('saved results', () => {
  it('keeps bests apart for every setup and leaves results from version 1 alone', () => {
    localStorage.setItem('vesper-run/bests', JSON.stringify({ 'sprint/normal/standard': { time: 191.5 } })); const s = new Store(); s.settings.mode = 'sprint'; expect(s.best().time).toBeUndefined(); s.record(result());
    for (const [k, v] of [['car', 'turbo930'], ['tune', 'stock'], ['assist', 'raw'], ['density', 'dense']] as const) { const was = s.settings[k]; (s.settings as unknown as Record<string, unknown>)[k] = v; expect(s.best().time, k).toBeUndefined(); (s.settings as unknown as Record<string, unknown>)[k] = was; }
    s.settings.time = 'night'; expect(s.best().time).toBe(200); s.save(); expect(new Store().best().time).toBe(200); expect(JSON.parse(localStorage.getItem('vesper-run/bests')!)['sprint/normal/standard'].time).toBe(191.5);
  });
  it('never records a lap that was ended early', () => { const s = new Store(); s.settings.mode = 'sprint'; expect(s.record(result({ time: 20, finished: false, score: 900 })).time).toBe(false); expect(s.best()).toEqual({}); });
  it('drops split times that do not belong to the best', () => {
    const s = new Store(); s.settings.mode = 'sprint'; s.save(); const n = LENGTH / SPLIT, lap = (t: number): number[] => Array.from({ length: n }, (_, i) => (t * (i + 1)) / n);
    s.record(result(), lap(200)); expect(s.bestSplits()).toHaveLength(n); s.record(result({ time: 190 })); expect(s.bestSplits()).toBeNull(); s.record(result({ time: 180 }), lap(180)); expect(new Store().bestSplits()!.at(-1)).toBe(180);
  });
  it('repairs damaged settings and keys', () => {
    localStorage.setItem('vesper-run/settings', JSON.stringify({ fov: 'wide', quality: 'ultra', hudScale: 9, units: 'mph', effects: 0.2 })); localStorage.setItem('vesper-run/keys', JSON.stringify({ throttle: ['KeyW'] })); const s = new Store();
    expect([s.settings.fov, s.settings.quality, s.settings.hudScale, s.settings.units, s.settings.traffic]).toEqual([56, 'high', 1, 'mph', 0.2]); expect(s.keys).toEqual(DEFAULT_KEYS);
  });
  it('works without storage', () => { vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } }); const s = new Store(); s.settings.mode = 'sprint'; expect(s.persistent).toBe(false); s.record(result()); expect(s.best().time).toBe(200); });
});
describe('split clock', () => {
  it('measures the gap to a steady best lap', () => {
    const run = (speed: number): number[] => { const c = new SplitClock(); let t = 0, d = 0; while (d < LENGTH) { t += 1 / 60; d += speed / 60; c.add(Math.min(d, LENGTH), t); } return c.finish(LENGTH, LENGTH / speed)!; };
    const best = run(50); expect(best).toHaveLength(LENGTH / SPLIT); expect(best[9]).toBeCloseTo(1000 / 50, 1); expect(SplitClock.gap(best, 2050, 2050 / 40)).toBeCloseTo(2050 / 40 - 2050 / 50, 1); expect(SplitClock.gap(best, 50, 1)).toBeNull();
  });
  it('refuses a lap with missing splits', () => { const c = new SplitClock(); c.add(5000, 100); expect(c.finish(LENGTH, 200)).toBeNull(); });
});
describe('key bindings', () => {
  const sound = (k: Bindings): void => { expect(validKeys(k as unknown as Record<string, unknown>)).toEqual(k); };
  it('swaps a key that is already used', () => { const k = keys(); expect(rebind(k, 'throttle', 0, 'KeyV')).toBe('lookBack'); expect([k.throttle[0], k.lookBack[0]]).toEqual(['KeyV', 'KeyW']); sound(k); });
  it('never leaves an action without a key', () => {
    const names = Object.keys(DEFAULT_KEYS) as (keyof Bindings)[], codes = [...Object.values(DEFAULT_KEYS).flat(), 'KeyK', 'KeyL', 'F2']; let seed = 7; const rnd = (n: number): number => (seed = (seed * 16807) % 2147483647) % n; const k = keys();
    for (let i = 0; i < 3000; i++) { rebind(k, names[rnd(names.length)]!, rnd(2), codes[rnd(codes.length)]!); sound(k); }
  });
});
it('districts cover the whole route in order', () => { for (const r of Object.values(ROUTES)) { let at = 0; for (const d of r.districts) { expect(d.from).toBe(at); expect(d.view).toBeGreaterThan(d.from); expect(d.view).toBeLessThan(d.to); at = d.to; } expect(at).toBe(r.length); expect(at).toBe(ROAD); } });

describe('car looks', () => {
  it('cleans plates, colours and anything read from storage', () => {
    expect(cleanPlate('ab  c-12$é3456789')).toBe('AB C-123'); for (let i = 0; i < 50; i++) expect(cleanPlate(randomPlate())).toMatch(/^[A-Z]{3} \d{4}$/);
    expect(validLook(null)).toEqual(STOCK); expect(validLook({ paint: 'red', rim: '#ABCDEF', caliper: '#d0141c', wheel: 'mesh', tint: 5, plate: 7 })).toEqual({ ...STOCK, caliper: '#d0141c', wheel: 'mesh' });
  });
  it('turns colours into hue, strength and brightness and back', () => { for (const [hex] of PAINTS) { const back = fromHsv(...toHsv(hex)); for (let i = 1; i < 7; i += 2) expect(Math.abs(parseInt(hex.slice(i, i + 2), 16) - parseInt(back.slice(i, i + 2), 16)), hex).toBeLessThan(6); } });
  it('keeps one look per car, and pictures only while they match', () => {
    const s = new Store(), pink = { ...STOCK, paint: '#f3127f' }; expect(s.look('m4')).toEqual(STOCK); s.setLook('m4', pink); expect(s.needsPhoto('m4')).toBe(true); expect(s.picture('m4')).toBe('assets/m4-thumb.webp'); s.setPhoto('m4', 'data:image/webp;base64,AA'); expect(s.picture('m4')).toBe('data:image/webp;base64,AA');
    const again = new Store(); expect(again.look('m4')).toEqual(pink); expect(again.look('carrera4s')).toEqual(STOCK); expect(again.picture('m4')).toBe('data:image/webp;base64,AA'); again.setLook('m4', { ...pink, wheel: 'five' }); expect(again.picture('m4')).toBe('assets/m4-thumb.webp'); again.setLook('m4', STOCK); expect(new Store().look('m4')).toEqual(STOCK); expect(JSON.parse(localStorage.getItem('vesper-run/looks')!)).toEqual({});
  });
});
