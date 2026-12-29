import { describe, expect, it } from 'vitest';
import { PassScorer } from '../../src/sim/scoring';
import type { PassAward, PassPlayer, PassSubject } from '../../src/sim/scoring';
import { footprintGap } from '../../src/sim/math';
import { LENGTH, sampleRoad, wrapS } from '../../src/sim/road';

const DT = 1 / 120;
const at = (s: number, d: number, front: number, back: number, half: number) => {
  const p = sampleRoad(s, d), n = Math.hypot(p.fx, p.fz);
  return { x: p.x, z: p.z, fx: p.fx / n, fz: p.fz / n, front, back, half };
};
interface Sim { score: PassScorer; awards: PassAward[]; run: (sec: number, o?: { pv?: number; ov?: number; hit?: number }) => void; me: { s: number; d: number }; it: { s: number; d: number; gen: number; active: boolean; mode: string }; }
function sim(start: number, ahead: number, dMe = 1.825, dIt = 5.475): Sim {
  const score = new PassScorer(), awards: PassAward[] = [];
  const me = { s: start, d: dMe }, it = { s: wrapS(start + ahead), d: dIt, gen: 1, active: true, mode: 'ai' };
  const player = (v: number): PassPlayer => ({ s: me.s, d: me.d, v, footprint: at(me.s, me.d, 2.29, 2.505, 0.944) });
  const other = (v: number): PassSubject => ({ slot: 0, ...it, v, footprint: at(it.s, it.d, 2.38, 2.38, 0.92) });
  const run: Sim['run'] = (sec, { pv = 50, ov = 27, hit } = {}) => {
    const n = Math.round(sec / DT);
    for (let i = 0; i < n; i++) {
      me.s = wrapS(me.s + pv * DT); it.s = wrapS(it.s + ov * DT);
      if (hit !== undefined && i === Math.round(hit / DT)) score.contact(other(ov));
      score.update(DT, player(pv), [other(ov)], (a) => awards.push(a));
    }
  };
  return { score, awards, run, me, it };
}

describe('clean pass rules', () => {
  it('awards one pass for a clean overtake', () => {
    const t = sim(1000, 40); t.run(4);
    expect(t.awards).toHaveLength(1);
    const a = t.awards[0]!;
    expect(a.gap).toBeCloseTo(3.65 - 0.944 - 0.92, 1);
    expect(a.points).toBe(Math.round(100 * (1 + (180 - 100) / 100) * 1.1 * (1 + 2 * Math.max(0, 1 - a.gap / 1.7)))); expect(a.name).toBe('pass'); expect(a.side).toBe(1);
  });
  it('pays more for a small clear gap', () => {
    const t = sim(1000, 40, 3.25); t.run(4);
    expect(t.awards[0]!.gap).toBeLessThan(0.45); expect(t.awards[0]!.points).toBeGreaterThan(400); expect(['hair', 'near']).toContain(t.awards[0]!.name);
  });
  it('rejects a pass with contact alongside, and during confirmation', () => {
    const a = sim(1000, 40); a.run(4, { hit: 1.7 }); expect(a.awards).toHaveLength(0);
    const b = sim(1000, 40); b.run(4, { hit: 1.98 }); expect(b.awards).toHaveLength(0);
  });
  it('never pays twice for the same vehicle', () => {
    const t = sim(1000, 40); t.run(4); t.run(5, { pv: 10 }); t.run(5); t.run(5, { pv: 5 }); t.run(5);
    expect(t.awards).toHaveLength(1);
  });
  it('treats a reused slot as a new vehicle and ignores despawns', () => {
    const t = sim(1000, 40); t.run(4);
    t.it.gen++; t.it.s = wrapS(t.me.s + 40); t.run(4); expect(t.awards).toHaveLength(2);
    // Teleporting a pooled vehicle from ahead to behind is not a pass.
    t.it.gen++; t.it.s = wrapS(t.me.s + 40); t.run(0.2); t.it.active = false; t.run(0.1); t.it.active = true; t.it.gen++; t.it.s = wrapS(t.me.s - 60); t.run(2);
    expect(t.awards).toHaveLength(2);
  });
  it('ignores reverse crossings and being overtaken', () => {
    const r = sim(1000, 40); r.run(4, { pv: -20 }); expect(r.awards).toHaveLength(0);
    const o = sim(1000, -40); o.run(4, { pv: 20, ov: 40 }); expect(o.awards).toHaveLength(0);
    const back = sim(1000, -40); back.run(5, { pv: -20, ov: 0 }); expect(back.awards).toHaveLength(0);
  });
  it('needs more than 10 km/h of closing speed', () => {
    const t = sim(1000, 8); t.run(9, { pv: 29, ov: 27 }); expect(t.awards).toHaveLength(0);
  });
  it('rejects the shoulder', () => {
    const t = sim(1000, 40, -8.2, -5.475); t.run(4); expect(t.awards).toHaveLength(0);
  });
  it('works across the lap seam', () => {
    const t = sim(LENGTH - 60, 40); t.run(4); expect(t.awards).toHaveLength(1);
  });
  it('drops a pending pass on recovery', () => {
    const t = sim(1000, 40); t.run(1.75); t.score.cancelPending(); t.run(2); expect(t.awards).toHaveLength(0);
  });
  it('builds the combo by a tenth per pass and lets it lapse', () => {
    const t = sim(1000, 40);
    for (let i = 0; i < 6; i++) { t.run(2.4); t.it.gen++; t.it.s = wrapS(t.me.s + 40); }
    expect(t.awards.map((a) => a.chain)).toEqual([1, 2, 3, 4, 5, 6]); expect(t.score.combo).toBeCloseTo(1.6); t.it.active = false; t.run(4.7); expect(t.score.combo).toBe(1);
  });
  it('multiplies speed, proximity and combo', () => {
    const slow = sim(1000, 40, 3.25), fast = sim(1000, 60, 3.25); slow.run(6, { pv: 40 }); fast.run(4, { pv: 83.4 }); expect(fast.score.speed).toBeCloseTo(3, 1); expect(fast.awards[0]!.points).toBeGreaterThan(slow.awards[0]!.points * 1.5);
    expect(fast.awards[0]!.multiplier).toBeCloseTo(fast.awards[0]!.points / 100, 1);
  });
  it('takes a tenth and the combo for a light touch', () => { const t = sim(1000, 40); t.run(4); const had = t.score.score; expect(t.score.tap(0.1)).toBe(Math.round(had * 0.1)); expect(t.score.score).toBe(had - Math.round(had * 0.1)); expect(t.score.combo).toBe(1); });
  it('measures gaps between rotated footprints', () => {
    const a = { x: 0, z: 0, fx: 0, fz: -1, front: 2, back: 2, half: 1 };
    expect(footprintGap(a, { ...a, x: 3 })).toBeCloseTo(1); expect(footprintGap(a, { ...a, x: 1.5 })).toBe(0);
    expect(footprintGap(a, { ...a, x: 4, fx: Math.SQRT1_2, fz: -Math.SQRT1_2 })).toBeCloseTo(4 - 1 - 3 * Math.SQRT1_2, 5);
  });
});
