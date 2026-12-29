import type { Units } from '../ui/dom';
import { inUnits, km, points, unitName } from '../ui/dom';
import { CALIPERS, EARNED, FINISHES, PLATE_STYLES, RIMS, SHIFTS, WHEELS } from './looks';

/** What driving is counted in. The first group adds up over runs, the second keeps its highest value. */
export interface Tally { passes: number; close: number; hair: number; thread: number; metres: number; fast: number; sprints: number; clean: number; night: number; raw: number; score: number; runs: number; secs: number; chain: number; runScore: number; top: number; }
export const PEAKS: readonly (keyof Tally)[] = ['chain', 'runScore', 'top'];
export const noTally = (): Tally => ({ passes: 0, close: 0, hair: 0, thread: 0, metres: 0, fast: 0, sprints: 0, clean: 0, night: 0, raw: 0, score: 0, runs: 0, secs: 0, chain: 0, runScore: 0, top: 0 });
/** Seconds above this count as flat out, m/s. */
export const FAST = 250 / 3.6;

/** Points for driving. Challenges pay on top. */
export const XP = { km: 25, pass: 4, close: 6, score: 1 / 250, sprint: 150, clean: 100 } as const;

/** Every level up to the last reward costs a little more than the one before. After that the price stays. */
export const LAST_REWARD = 25;
export const levelCost = (level: number): number => 600 + 100 * (Math.min(level, LAST_REWARD) - 1);
export function levelOf(xp: number): { level: number; into: number; need: number } { let level = 1, into = Math.max(0, xp); while (into >= levelCost(level)) into -= levelCost(level++); return { level, into, need: levelCost(level) }; }
/** Name shown beside the level until a title of your own is worn. */
export const rank = (level: number): string => (level >= 25 ? 'Legend' : level >= 20 ? 'Phantom' : level >= 15 ? 'Ghost' : level >= 10 ? 'Cutter' : level >= 5 ? 'Regular' : 'Rookie');

const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
type Kind = 'count' | 'km' | 'time';
/** "12 of 40", "3.2 of 12 km" or "0:40 of 1:00". */
export function amount(v: number, goal: number, kind: Kind): string { const x = Math.min(v, goal); return kind === 'km' ? `${(Math.floor(x / 100) / 10).toFixed(1).replace(/\.0$/, '')} of ${km(goal)}` : kind === 'time' ? `${time(x)} of ${time(goal)}` : `${points(Math.floor(x))} of ${points(goal)}`; }
interface Goal { stat: keyof Tally; kind: Kind; text(n: number, u: Units): string; }
const flat = (u: Units): string => `${inUnits(250, u)} ${unitName(u)}`;
const GOALS = {
  passes: { stat: 'passes', kind: 'count', text: (n) => `Make ${points(n)} clean passes` },
  km: { stat: 'metres', kind: 'km', text: (n) => `Drive ${km(n)}` },
  score: { stat: 'score', kind: 'count', text: (n) => `Score ${points(n)} points in total` },
  sprint: { stat: 'sprints', kind: 'count', text: (n) => (n === 1 ? 'Finish a Sprint' : `Finish ${n} Sprints`) },
  chain: { stat: 'chain', kind: 'count', text: (n) => `Make ${n} passes in a row` },
  close: { stat: 'close', kind: 'count', text: (n) => `Make ${points(n)} close passes` },
  night: { stat: 'night', kind: 'km', text: (n) => `Drive ${km(n)} at night` },
  run: { stat: 'runScore', kind: 'count', text: (n) => `Score ${points(n)} in one Cut Up run` },
  fast: { stat: 'fast', kind: 'time', text: (n, u) => `Spend ${n % 60 ? time(n) : n / 60} ${n === 60 ? 'minute' : 'minutes'} above ${flat(u)}` },
  raw: { stat: 'raw', kind: 'count', text: (n) => `Make ${points(n)} clean passes with the Raw assist` },
  thread: { stat: 'thread', kind: 'count', text: (n) => `Pass between two cars ${points(n)} times` },
  clean: { stat: 'clean', kind: 'count', text: (n) => (n === 1 ? 'Finish a Sprint without touching anything' : `Finish ${n} Sprints without touching anything`) },
  hair: { stat: 'hair', kind: 'count', text: (n) => `Make ${points(n)} paint swaps, closer than 40\u00a0cm` },
} satisfies Record<string, Goal>;
export type GoalId = keyof typeof GOALS;
export const goal = (id: GoalId): Goal => GOALS[id];

/** Lasting challenges: three steps each. The third one earns the title. */
export interface Family { id: string; name: string; goal: GoalId; steps: readonly [number, number, number]; title: string; }
export const STEP_XP = [300, 900, 2500] as const, STEP_NAMES = ['Bronze', 'Silver', 'Gold'] as const;
export const FAMILIES: readonly Family[] = [
  { id: 'close', name: 'Close Calls', goal: 'close', steps: [50, 500, 2500], title: 'Close Caller' },
  { id: 'hair', name: 'Paint Swaps', goal: 'hair', steps: [10, 75, 300], title: 'Paint Swapper' },
  { id: 'thread', name: 'Needle', goal: 'thread', steps: [10, 75, 300], title: 'Needle Threader' },
  { id: 'chain', name: 'Unbroken', goal: 'chain', steps: [15, 30, 60], title: 'Unbroken' },
  { id: 'run', name: 'Big Run', goal: 'run', steps: [15000, 50000, 150000], title: 'High Roller' },
  { id: 'miles', name: 'Long Haul', goal: 'km', steps: [50000, 250000, 1000000], title: 'Long Hauler' },
  { id: 'fast', name: 'Flat Out', goal: 'fast', steps: [180, 1200, 5400], title: 'Flat Out' },
  { id: 'clean', name: 'Clean Sheet', goal: 'clean', steps: [1, 5, 20], title: 'Spotless' },
  { id: 'night', name: 'Night Shift', goal: 'night', steps: [20000, 100000, 400000], title: 'Night Owl' },
  { id: 'raw', name: 'No Help', goal: 'raw', steps: [50, 400, 1500], title: 'Purist' },
];

/** One easy, one medium and one hard challenge a day, the same for everybody on that date. */
export interface Daily { id: string; goal: GoalId; n: number; xp: number; }
const POOLS: readonly { xp: number; list: readonly (readonly [GoalId, number])[] }[] = [
  { xp: 250, list: [['passes', 40], ['km', 12000], ['score', 15000], ['sprint', 1], ['chain', 10]] },
  { xp: 400, list: [['close', 20], ['night', 8000], ['chain', 20], ['run', 12000], ['fast', 60], ['raw', 25], ['sprint', 3]] },
  { xp: 600, list: [['thread', 5], ['clean', 1], ['run', 30000], ['chain', 35], ['hair', 6], ['passes', 200]] },
];
export const dayKey = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function dailies(day: string): Daily[] {
  const [y, m, d] = day.split('-').map(Number), n = Math.floor(Date.UTC(y!, m! - 1, d!) / 864e5), used = new Set<GoalId>();
  return POOLS.map((p, i) => { let k = (n * (i + 1) + i * 2) % p.list.length; while (used.has(p.list[k]![0])) k = (k + 1) % p.list.length; const [g, amt] = p.list[k]!; used.add(g); return { id: `${day}/${i}`, goal: g, n: amt, xp: p.xp }; });
}

/** Extras for reaching a level. Everything that was in the game before levels stays free. */
export type RewardKind = 'shift' | 'finish' | 'wheel' | 'rim' | 'caliper' | 'plateStyle';
export interface Reward { level: number; kind: RewardKind; id: string; name: string; what: string; }
const LISTS: Record<RewardKind, readonly (readonly [string, string, ...string[]])[]> = { shift: SHIFTS, finish: FINISHES, wheel: WHEELS, rim: RIMS, caliper: CALIPERS, plateStyle: PLATE_STYLES };
const WHAT: Record<RewardKind, string> = { shift: 'Colour-shift paint', finish: 'Paint finish', wheel: 'Wheels', rim: 'Wheel colour', caliper: 'Caliper colour', plateStyle: 'Number plate' };
const ORDER: readonly (readonly [RewardKind, number])[] = [['shift', 0], ['rim', 0], ['wheel', 0], ['plateStyle', 0], ['shift', 1], ['finish', 0], ['caliper', 0], ['wheel', 1], ['shift', 2], ['rim', 1], ['plateStyle', 1], ['shift', 3], ['wheel', 2], ['finish', 1], ['rim', 2], ['shift', 4], ['plateStyle', 2], ['caliper', 1], ['shift', 5], ['rim', 3], ['wheel', 3], ['shift', 6], ['plateStyle', 3], ['shift', 7]];
export const REWARDS: readonly Reward[] = ORDER.map(([kind, i], n) => { const id = EARNED[kind][i]!; return { level: n + 2, kind, id, name: LISTS[kind].find(([k]) => k === id)![1], what: WHAT[kind] }; });
