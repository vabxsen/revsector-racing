import { CAR_IDS } from './config/cars';
import type { CarId, Tune } from './config/cars';
import { FAMILIES, FAST, PEAKS, REWARDS, STEP_NAMES, STEP_XP, XP, dailies, dayKey, goal, levelOf, noTally, rank } from './config/career';
import type { Daily, GoalId, Reward, RewardKind, Tally } from './config/career';
import type { TimeOfDay } from './config/graphics';
import type { Look } from './config/looks';
import type { Density } from './config/traffic';
import type { Mode } from './sim/game';
import type { Assist } from './sim/player';
import type { PassAward } from './sim/scoring';

export type Ending = 'crash' | 'slow' | 'ended' | 'finished' | 'unfinished';
/** One finished run, as kept in the history and the top lists. `at` is 0 for bests from before runs were kept. */
export interface Entry { at: number; mode: Mode; car: CarId; tune: Tune; density: Density; assist: Assist; time: TimeOfDay; score: number; passes: number; chain: number; secs: number; metres: number; top: number; contacts: number; end: Ending; }
/** A challenge that has just been met. */
export interface Done { name: string; goal: GoalId; n: number; xp: number; step?: string; title?: string; }
export interface Gain { xp: number; done: Done[]; rewards: Reward[]; /** Place among all runs of this mode, 1 to 10. */ place: number | null; }
export const noGain = (): Gain => ({ xp: 0, done: [], rewards: [], place: null });
/** Adds one gain to another, for sessions of several runs. */
export function addGain(to: Gain, g: Gain): void { to.xp += g.xp; to.done.push(...g.done); to.rewards.push(...g.rewards); if (g.place && (!to.place || g.place < to.place)) to.place = g.place; }

export const HISTORY = 60, TOP = 10;
const merge = (a: Tally, b: Tally): Tally => { const o = { ...a }; for (const k of Object.keys(o) as (keyof Tally)[]) o[k] = PEAKS.includes(k) ? Math.max(a[k], b[k]) : a[k] + b[k]; return o; };

/** Counts one run while it is being driven. */
export class RunLog {
  readonly tally = noTally(); private from = 0;
  start(progress = 0): void { Object.assign(this.tally, noTally()); this.from = progress; }
  sample(dt: number, r: { speed: number; progress: number; score: number; cutup: boolean; night: boolean; out: boolean }): void {
    const t = this.tally; if (r.out) { this.from = r.progress; return; }
    t.secs += dt; t.metres = Math.max(t.metres, r.progress - this.from); if (r.night) t.night = t.metres; if (r.speed > FAST) t.fast += dt; t.top = Math.max(t.top, r.speed); t.score = r.score; if (r.cutup) t.runScore = Math.max(t.runScore, r.score);
  }
  pass(a: PassAward, raw: boolean): void { const t = this.tally; t.passes++; if (raw) t.raw++; if (a.name !== 'pass') t.close++; if (a.name === 'hair') t.hair++; if (a.name === 'thread') t.thread++; t.chain = Math.max(t.chain, a.chain); }
}

interface Io { read(key: string): Record<string, unknown>; write(key: string, v: unknown): void; }
const KEY = 'vesper-run/career', num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const MODES: readonly Mode[] = ['cutup', 'sprint', 'free'], ENDS: readonly Ending[] = ['crash', 'slow', 'ended', 'finished', 'unfinished'];
function tally(v: unknown): Tally { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, t = noTally(); for (const k of Object.keys(t) as (keyof Tally)[]) t[k] = num(o[k]); return t; }
function entry(v: unknown): Entry | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, one = <T extends string>(x: unknown, list: readonly T[]): T | null => (list.includes(x as T) ? (x as T) : null);
  const mode = one(o.mode, MODES), car = one(o.car, CAR_IDS), tune = one<Tune>(o.tune, ['stock', 'street']), density = one<Density>(o.density, ['none', 'light', 'normal', 'dense']), assist = one<Assist>(o.assist, ['standard', 'raw']), time = one<TimeOfDay>(o.time, ['sunset', 'night', 'day']), end = one(o.end, ENDS);
  return mode && car && tune && density && assist && time && end ? { at: num(o.at), mode, car, tune, density, assist, time, end, score: num(o.score), passes: num(o.passes), chain: num(o.chain), secs: num(o.secs), metres: num(o.metres), top: num(o.top), contacts: num(o.contacts) } : null;
}
/** Better first. Sprints go by time, everything else by points. */
export const better = (a: Entry, b: Entry): number => (a.mode === 'sprint' ? a.secs - b.secs : b.score - a.score) || a.at - b.at;
const counts = (e: Entry): boolean => (e.mode === 'sprint' ? e.end === 'finished' && e.secs > 0 : e.score > 0);

/** Level, challenges, rewards, history and top lists. Kept in this browser only. */
export class Career {
  xp = 0; /** Title worn, or empty for the rank that comes with the level. */ title = '';
  total = noTally(); history: Entry[] = [];
  /** Steps met of every lasting challenge. */
  readonly steps: Record<string, number> = {};
  private day = { date: '', tally: noTally(), done: [] as string[] }; private tops: Entry[] = [];

  constructor(private readonly io: Io, private readonly now: () => Date = () => new Date()) {
    const o = io.read(KEY); this.xp = num(o.xp); this.total = tally(o.total);
    const steps = (o.steps && typeof o.steps === 'object' ? o.steps : {}) as Record<string, unknown>; for (const f of FAMILIES) this.steps[f.id] = Math.min(3, Math.floor(num(steps[f.id])));
    const list = (v: unknown): Entry[] => (Array.isArray(v) ? v.map(entry).filter((e) => e !== null) : []); this.history = list(o.history).slice(0, HISTORY); this.tops = this.trim(list(o.tops));
    const day = (o.day && typeof o.day === 'object' ? o.day : {}) as Record<string, unknown>; if (typeof day.date === 'string') this.day = { date: day.date, tally: tally(day.tally), done: Array.isArray(day.done) ? day.done.filter((x) => typeof x === 'string') : [] };
    if (typeof o.title === 'string' && this.titles().includes(o.title)) this.title = o.title; this.roll();
    if (!('xp' in o)) this.adopt();
  }
  /** Brings in the bests set before careers existed, so nobody starts from nothing. */
  private adopt(): void {
    const old: Entry[] = [];
    for (const [k, v] of Object.entries(this.io.read('vesper-run/bests'))) {
      const [version, mode, density, assist, car, tune] = k.split('/'), b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; if (version !== '2') continue;
      const e = entry({ at: 0, mode, density, assist, car, tune, time: 'sunset', score: b.score, chain: b.chain, secs: mode === 'sprint' ? b.time : 0, end: mode === 'sprint' ? 'finished' : 'ended' }); if (!e || !counts(e)) continue;
      old.push(e); this.total.chain = Math.max(this.total.chain, e.chain); if (mode === 'cutup') this.total.runScore = Math.max(this.total.runScore, e.score);
    }
    this.tops = this.trim(old); this.settle(noTally()); this.save();
  }
  save(): void { this.io.write(KEY, { xp: Math.round(this.xp), title: this.title, total: this.total, steps: this.steps, day: this.day, history: this.history, tops: this.tops }); }
  /** A new date brings new challenges. */
  private roll(): void { const d = dayKey(this.now()); if (this.day.date !== d) this.day = { date: d, tally: noTally(), done: [] }; }

  get level(): { level: number; into: number; need: number } { return levelOf(this.xp); }
  get name(): string { return this.title || rank(this.level.level); }
  /** Titles earned so far. */
  titles(): string[] { return FAMILIES.filter((f) => this.steps[f.id]! >= 3).map((f) => f.title); }
  wear(title: string): void { this.title = this.titles().includes(title) ? title : ''; this.save(); }
  /** Level that brings an item, or 0 when you may already use it. */
  locked(kind: RewardKind, id: string): number { const r = REWARDS.find((x) => x.kind === kind && x.id === id); return r && r.level > this.level.level ? r.level : 0; }
  /** Highest level any part of a look still waits for, or 0. */
  lockedLook(l: Look): number { return Math.max(...(['shift', 'finish', 'wheel', 'rim', 'caliper', 'plateStyle'] as const).map((k) => this.locked(k, l[k]))); }
  get next(): Reward | null { return REWARDS.find((r) => r.level > this.level.level) ?? null; }

  /** Today's three, with the run in progress counted in. */
  today(live: Tally = noTally()): (Daily & { value: number; done: boolean })[] { this.roll(); const t = merge(this.day.tally, live); return dailies(this.day.date).map((d) => ({ ...d, value: this.day.done.includes(d.id) ? d.n : t[goal(d.goal).stat], done: this.day.done.includes(d.id) })); }
  /** Pays for every challenge that is met, the run in progress included. */
  private settle(live: Tally): Done[] {
    const out: Done[] = [], all = merge(this.total, live); this.roll();
    for (const d of this.today(live)) if (!d.done && d.value >= d.n) { this.day.done.push(d.id); out.push({ name: 'Challenge of the day', goal: d.goal, n: d.n, xp: d.xp }); }
    for (const f of FAMILIES) for (let k = this.steps[f.id]!; k < 3 && all[goal(f.goal).stat] >= f.steps[k]!; k++) { this.steps[f.id] = k + 1; out.push({ name: f.name, goal: f.goal, n: f.steps[k]!, xp: STEP_XP[k]!, step: STEP_NAMES[k]!, ...(k === 2 ? { title: f.title } : {}) }); }
    for (const d of out) this.xp += d.xp; return out;
  }
  private since(level: number): Reward[] { const now = this.level.level; return REWARDS.filter((r) => r.level > level && r.level <= now); }
  /** Checks the challenges in the middle of a run. A challenge met now stays met, whatever happens next. */
  check(live: Tally): Gain | null { const before = this.level.level, done = this.settle(live); if (!done.length) return null; this.save(); return { xp: done.reduce((n, d) => n + d.xp, 0), done, rewards: this.since(before), place: null }; }
  /** Books a run: experience, totals, history and top lists. */
  bank(e: Entry, t: Tally): Gain {
    const before = this.level.level, sprint = e.end === 'finished' && e.mode === 'sprint', run = { ...t, metres: e.metres, secs: t.secs || e.secs, runs: 1, sprints: sprint ? 1 : 0, clean: sprint && !e.contacts ? 1 : 0, score: e.score };
    const xp = Math.round((e.metres / 1000) * XP.km + e.passes * XP.pass + t.close * XP.close + e.score * XP.score + (sprint ? XP.sprint : 0) + run.clean * XP.clean);
    this.roll(); this.total = merge(this.total, run); this.day.tally = merge(this.day.tally, run); this.xp += xp;
    const done = this.settle(noTally()); this.history.unshift(e); this.history.length = Math.min(this.history.length, HISTORY);
    let place: number | null = null; if (counts(e)) { this.tops = this.trim([...this.tops, e]); const i = this.top(e.mode).indexOf(e); place = i < 0 ? null : i + 1; }
    this.save(); return { xp: xp + done.reduce((n, d) => n + d.xp, 0), done, rewards: this.since(before), place };
  }

  /** Ten best runs of a mode, for one car or for all of them. */
  top(mode: Mode, car?: CarId): Entry[] { return this.tops.filter((e) => e.mode === mode && (!car || e.car === car)).sort(better).slice(0, TOP); }
  /** Keeps ten per mode and car, which always holds the ten best overall too. */
  private trim(list: Entry[]): Entry[] { const seen = new Map<string, number>(); return list.filter(counts).sort(better).filter((e) => { const k = `${e.mode}/${e.car}`, n = seen.get(k) ?? 0; seen.set(k, n + 1); return n < TOP; }); }
}
