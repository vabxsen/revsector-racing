import { describe, expect, it } from 'vitest';
import { Career, HISTORY, RunLog, TOP, addGain, noGain } from '../../src/career';
import type { Entry } from '../../src/career';
import { FAMILIES, LAST_REWARD, REWARDS, amount, dailies, dayKey, goal, levelCost, levelOf, noTally } from '../../src/config/career';
import type { Tally } from '../../src/config/career';
import { CALIPERS, EARNED, FINISHES, PLATE_STYLES, RIMS, SHIFTS, STOCK, WHEELS, validLook } from '../../src/config/looks';
import type { PassAward } from '../../src/sim/scoring';

const disk = (first: Record<string, unknown> = {}) => { const m = new Map<string, string>(Object.entries(first).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])); return { m, io: { read: (k: string) => { try { return (JSON.parse(m.get(k) ?? '{}') ?? {}) as Record<string, unknown>; } catch { return {}; } }, write: (k: string, v: unknown) => { m.set(k, JSON.stringify(v)); } } }; };
let clock = 1; const run = (o: Partial<Entry> = {}): Entry => ({ at: clock++, mode: 'cutup', car: 'm4', tune: 'street', density: 'normal', assist: 'standard', time: 'sunset', score: 1000, passes: 5, chain: 3, secs: 60, metres: 2000, top: 60, contacts: 0, end: 'crash', ...o }), did = (o: Partial<Tally> = {}): Tally => ({ ...noTally(), ...o });
const KEY = 'vesper-run/career', on = (d: string) => () => new Date(`${d}T12:00:00`);

describe('levels and rewards', () => {
  it('turns experience into levels without losing any', () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 600 }); expect(levelOf(599).level).toBe(1); expect(levelOf(600)).toEqual({ level: 2, into: 0, need: 700 });
    let all = 0; for (let l = 1; l < 40; l++) { all += levelCost(l); expect(levelOf(all).level).toBe(l + 1); expect(levelOf(all - 1).level).toBe(l); }
  });
  it('gives exactly one reward per level and never locks what used to be free', () => {
    expect(REWARDS.map((r) => r.level)).toEqual(Array.from({ length: LAST_REWARD - 1 }, (_, i) => i + 2)); expect(new Set(REWARDS.map((r) => `${r.kind}/${r.id}`)).size).toBe(REWARDS.length); expect(REWARDS.length).toBe(Object.values(EARNED).flat().length);
    const c = new Career(disk().io); expect(c.level.level).toBe(1); expect(c.lockedLook(STOCK)).toBe(0);
    for (const f of ['metallic', 'gloss', 'satin', 'matte', 'chrome']) expect(c.locked('finish', f)).toBe(0); for (const w of ['stock', 'five', 'split', 'mesh', 'turbine', 'aero']) expect(c.locked('wheel', w)).toBe(0); for (const p of ['white', 'yellow', 'black']) expect(c.locked('plateStyle', p)).toBe(0);
    expect(RIMS.filter(([v]) => !c.locked('rim', v)).length).toBe(10); expect(CALIPERS.filter(([v]) => !c.locked('caliper', v)).length).toBe(8); expect(FINISHES.length + WHEELS.length + PLATE_STYLES.length).toBe(7 + 10 + 7);
  });
  it('locks a look until its level and accepts it from then on', () => { const d = disk(), c = new Career(d.io), last = REWARDS.at(-1)!, l = { ...STOCK, [last.kind]: last.id }; expect(c.lockedLook(l)).toBe(25); c.xp = 1e6; expect(c.lockedLook(l)).toBe(0); });
  it('keeps a colour-shift paint only if it exists', () => { expect(validLook({ shift: 'tide' }).shift).toBe('tide'); expect(validLook({ shift: 'nope' }).shift).toBe('none'); expect(validLook({ paint: '#112233' }).shift).toBe('none'); expect(SHIFTS.length).toBe(8); });
});

describe('challenges', () => {
  it('draws three different ones a day, the same all day and others tomorrow', () => {
    for (let i = 0; i < 400; i++) { const d = dayKey(new Date(2026, 0, 1 + i)), a = dailies(d), b = dailies(dayKey(new Date(2026, 0, 2 + i))); expect(a.length).toBe(3); expect(new Set(a.map((x) => x.goal)).size).toBe(3); expect(a).toEqual(dailies(d)); expect(a.map((x) => x.goal + x.n)).not.toEqual(b.map((x) => x.goal + x.n)); for (const x of a) { expect(goal(x.goal).text(x.n, 'kmh').length).toBeGreaterThan(8); expect(x.n).toBeGreaterThan(0); } }
  });
  it('pays once, in the middle of a run, and never again', () => {
    const c = new Career(disk().io, on('2026-03-04')), t = did({ chain: 16 }), g = c.check(t)!; expect(g.done.some((d) => d.name === 'Unbroken' && d.step === 'Bronze')).toBe(true); const xp = c.xp; expect(xp).toBe(g.xp); expect(c.check(t)).toBeNull(); const paid = c.bank(run({ chain: 16 }), t); expect(paid.done.some((d) => d.name === 'Unbroken')).toBe(false);
  });
  it('can pass several steps at once and hands out the title with the last', () => { const c = new Career(disk().io), g = c.check(did({ chain: 80 }))!, mine = g.done.filter((d) => d.name === 'Unbroken'); expect(mine.map((d) => d.step)).toEqual(['Bronze', 'Silver', 'Gold']); expect(c.titles()).toEqual(['Unbroken']); c.wear('Unbroken'); expect(c.name).toBe('Unbroken'); c.wear('Purist'); expect(c.title).toBe(''); });
  it('adds up over runs, but keeps the best chain and score', () => { const c = new Career(disk().io); c.bank(run({ metres: 3000 }), did({ passes: 10, chain: 8, runScore: 900 })); c.bank(run({ metres: 4000 }), did({ passes: 5, chain: 4, runScore: 700 })); expect([c.total.metres, c.total.passes, c.total.chain, c.total.runScore, c.total.runs]).toEqual([7000, 15, 8, 900, 2]); });
  it('starts the day again at midnight and keeps the lasting ones', () => { const d = disk(); let day = '2026-03-04'; const c = new Career(d.io, () => new Date(`${day}T23:59:00`)); c.bank(run(), did({ passes: 30 })); const before = c.total.passes; day = '2026-03-05'; expect(c.today().every((x) => !x.done && x.value === 0)).toBe(true); expect(c.total.passes).toBe(before); });
  it('counts a Sprint as clean only without contact', () => { const c = new Career(disk().io), s = { mode: 'sprint', end: 'finished' } as const; c.bank(run({ ...s, contacts: 1 }), did()); expect([c.total.sprints, c.total.clean]).toEqual([1, 0]); c.bank(run(s), did()); c.bank(run({ mode: 'sprint', end: 'unfinished' }), did()); expect([c.total.sprints, c.total.clean]).toEqual([2, 1]); });
  it('writes amounts plainly', () => { expect(amount(3260, 12000, 'km')).toBe('3.2 of 12 km'); expect(amount(41.9, 60, 'time')).toBe('0:41 of 1:00'); expect(amount(99999, 15000, 'count')).toBe('15,000 of 15,000'); });
  it('has a name, three rising steps and a title for each', () => { for (const f of FAMILIES) { expect(f.steps[0]).toBeLessThan(f.steps[1]); expect(f.steps[1]).toBeLessThan(f.steps[2]); } expect(new Set(FAMILIES.map((f) => f.title)).size).toBe(FAMILIES.length); });
});

describe('history and top lists', () => {
  it('keeps the newest runs and the ten best per mode', () => {
    const c = new Career(disk().io); for (let i = 1; i <= 80; i++) c.bank(run({ score: i * 10 }), did()); expect(c.history.length).toBe(HISTORY); expect(c.history[0]!.score).toBe(800); expect(c.top('cutup').map((e) => e.score)).toEqual(Array.from({ length: TOP }, (_, i) => 800 - i * 10)); expect(c.top('sprint')).toEqual([]);
    expect(c.bank(run({ score: 795 }), did()).place).toBe(2); expect(c.bank(run({ score: 5 }), did()).place).toBeNull(); expect(c.bank(run({ score: 5, car: 'carrera4s' }), did()).place).toBeNull(); expect(c.top('cutup', 'carrera4s').length).toBe(1);
  });
  it('ranks Sprints by time and leaves out unfinished ones', () => { const c = new Career(disk().io), s = { mode: 'sprint', end: 'finished' } as const; c.bank(run({ ...s, secs: 150 }), did()); expect(c.bank(run({ ...s, secs: 140 }), did()).place).toBe(1); expect(c.bank(run({ ...s, end: 'unfinished', secs: 20 }), did()).place).toBeNull(); expect(c.top('sprint').map((e) => e.secs)).toEqual([140, 150]); expect(c.history.length).toBe(3); });
  it('is all there after a reload', () => { const d = disk(), a = new Career(d.io, on('2026-03-04')); a.bank(run({ score: 20000, chain: 70 }), did({ chain: 70, passes: 90, runScore: 20000 })); a.wear('Unbroken'); const b = new Career(d.io, on('2026-03-04')); expect([b.xp, b.title, b.steps, b.total, b.history, b.top('cutup'), b.today()]).toEqual([a.xp, a.title, a.steps, a.total, a.history, a.top('cutup'), a.today()]); });
  it('brings in bests from before, once', () => {
    const d = disk({ 'vesper-run/bests': { '2/cutup/normal/standard/m4/street/saltmere': { score: 21000, chain: 31 }, '2/sprint/light/raw/m4/stock/saltmere': { time: 151.2, score: 900 }, '2/cutup/dense/standard/ghost/street/saltmere': { score: 99999 }, 'cutup/normal': { score: 5 } } }), c = new Career(d.io);
    expect(c.top('cutup').map((e) => [e.score, e.at])).toEqual([[21000, 0]]); expect(c.top('sprint')[0]!.secs).toBe(151.2); expect([c.steps.chain, c.steps.run]).toEqual([2, 1]); expect(c.xp).toBeGreaterThan(0); expect(new Career(d.io).xp).toBe(c.xp);
  });
  it('survives a damaged save', () => { for (const bad of ['{"xp":"lots","total":7,"steps":[],"day":3,"history":[null,{"mode":"x"},5],"tops":"no","title":"King"}', '[3', 'null', '{"xp":-5,"steps":{"chain":99}}']) { const c = new Career(disk({ [KEY]: bad }).io); expect(c.xp).toBe(0); expect(c.history).toEqual([]); expect(c.title).toMatch(/^(|Unbroken)$/); expect(c.steps.chain).toBeLessThanOrEqual(3); c.bank(run(), did()); expect(c.history.length).toBe(1); } });
});

describe('counting a run', () => {
  const award = (name: PassAward['name'], chain: number): PassAward => ({ name, chain, points: 1, gap: 1, multiplier: 1, speed: 50, side: 1, closing: 10 }), at = { speed: 80, progress: 0, score: 0, cutup: true, night: true, out: false };
  it('counts distance, speed and kinds of pass from where the run began', () => {
    const l = new RunLog(); l.start(500); l.sample(0.5, { ...at, progress: 520 }); l.sample(0.5, { ...at, speed: 30, progress: 560, score: 700 }); l.pass(award('pass', 1), true); l.pass(award('hair', 2), false); l.pass(award('thread', 3), false);
    expect(l.tally).toMatchObject({ metres: 60, night: 60, fast: 0.5, secs: 1, top: 80, runScore: 700, passes: 3, close: 2, hair: 1, thread: 1, raw: 1, chain: 3 });
  });
  it('does not count the car sliding to a stop after a crash', () => { const l = new RunLog(); l.start(0); l.sample(1, { ...at, progress: 90, out: true }); expect(l.tally.metres).toBe(0); l.sample(1, { ...at, progress: 100 }); expect(l.tally.metres).toBe(10); });
  it('joins the gains of several runs', () => { const s = noGain(); addGain(s, { xp: 10, done: [], rewards: [REWARDS[0]!], place: 4 }); addGain(s, { xp: 5, done: [], rewards: [], place: 2 }); addGain(s, { xp: 1, done: [], rewards: [], place: null }); expect([s.xp, s.rewards.length, s.place]).toEqual([16, 1, 2]); });
});
