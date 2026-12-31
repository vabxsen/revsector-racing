import type { CameraMode } from './config/camera';
import { CAR_IDS } from './config/cars';
import type { CarId, Tune } from './config/cars';
import type { QualityName, ShadowLevel, TimeOfDay } from './config/graphics';
import { ROUTE_IDS } from './config/routes';
import type { RouteId } from './config/routes';
import type { Density } from './config/traffic';
import { STOCK, isStock, sameLook, validLook } from './config/looks';
import type { Look, Looks } from './config/looks';
import { Career } from './career';
import { DEFAULT_KEYS, validKeys } from './input/bindings';
import type { Bindings } from './input/bindings';
import type { Mode, RunResult } from './sim/game';
import type { Assist } from './sim/player';

/** What a run is made of. Menus edit a copy of this and save it only when asked. */
export interface Setup { car: CarId; route: RouteId; mode: Mode; density: Density; assist: Assist; tune: Tune; time: TimeOfDay; }
export type FrameCap = 'off' | '30' | '60' | '120';
export interface Settings extends Setup {
  camera: CameraMode; motionBlur: number;
  quality: QualityName; resolution: number; dynamic: boolean; cap: FrameCap; shadows: ShadowLevel; reflections: boolean;
  fov: number; shake: number; speedEffects: number; reducedMotion: boolean;
  sensitivity: number; deadZone: number; rumble: boolean;
  master: number; engine: number; /** Road, wind, tyres and impacts. */ effects: number; traffic: number; interface: number; muted: boolean;
  units: 'kmh' | 'mph'; hud: 'full' | 'minimal'; hudScale: number; cues: boolean; /** Shows the nearest challenge of the day while driving. */ goals: boolean; contrast: 'soft' | 'solid';
}
/** Phones and tablets start on a lighter picture. */
export const handheld = (): boolean => matchMedia('(pointer: coarse) and (hover: none)').matches;
export const defaults = (): Settings => ({
  car: 'm4', route: 'saltmere', mode: 'cutup', density: 'normal', assist: 'standard', tune: 'street', camera: 'chase', time: 'sunset', motionBlur: 0.8,
  quality: handheld() ? 'medium' : 'high', resolution: 1, dynamic: true, cap: 'off', shadows: handheld() ? 'low' : 'high', reflections: true,
  fov: 56, shake: 1, speedEffects: 1, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  sensitivity: 1, deadZone: 0.1, rumble: true, master: 0.8, engine: 0.8, effects: 0.8, traffic: 0.8, interface: 0.6, muted: false,
  units: 'kmh', hud: 'full', hudScale: 1, cues: true, goals: true, contrast: 'soft',
});
const CHOICES: { [K in keyof Settings]?: readonly Settings[K][] } = {
  car: CAR_IDS, route: ROUTE_IDS, mode: ['cutup', 'sprint', 'free'], tune: ['stock', 'street'], density: ['none', 'light', 'normal', 'dense'], assist: ['standard', 'raw'], camera: ['chase', 'close', 'bonnet', 'cockpit'], quality: ['low', 'medium', 'high'], shadows: ['off', 'low', 'medium', 'high'],
  time: ['sunset', 'night', 'day'], cap: ['off', '30', '60', '120'], units: ['kmh', 'mph'], hud: ['full', 'minimal'], contrast: ['soft', 'solid'],
};
const RANGES: { [K in keyof Settings]?: readonly [number, number] } = { resolution: [0.5, 1], fov: [45, 75], shake: [0, 1], motionBlur: [0, 1], speedEffects: [0, 1], sensitivity: [0.5, 1.6], deadZone: [0, 0.4], master: [0, 1], engine: [0, 1], effects: [0, 1], traffic: [0, 1], interface: [0, 1], hudScale: [0.8, 1.4] };

export interface Best { time?: number; score?: number; chain?: number; }
export interface Beaten { previous: Best; time: boolean; score: boolean; }
/** Metres between stored split times. */
export const SPLIT = 100;
// The game was first called Vesper Run. The old keys stay so nobody loses their settings or best times.
const KEY = 'vesper-run/settings', BESTS = 'vesper-run/bests', SPLITS = 'vesper-run/splits', BINDS = 'vesper-run/keys', LOOKS = 'vesper-run/looks', PHOTOS = 'vesper-run/photos';

/** Local persistence that keeps working in memory when storage is denied or full. */
export class Store {
  readonly settings: Settings = defaults();
  readonly keys: Bindings;
  readonly career: Career;
  /** False once the browser refuses a write. */
  persistent = true;
  private bests: Record<string, Best> = {};
  private splits: Record<string, number[]> = {};
  private readonly looks: Looks = {};
  /** Pictures of customised cars for the menus, each with the look it shows. */
  private readonly photos: Partial<Record<CarId, { look: Look; url: string }>> = {};

  constructor() {
    const saved = this.read(KEY);
    // Traffic used to share one volume with the road.
    if (!('traffic' in saved) && 'effects' in saved) saved.traffic = saved.effects;
    // Shadows used to be on or off. Low quality never drew any.
    if (typeof saved.shadows === 'boolean') saved.shadows = !saved.shadows || saved.quality === 'low' ? 'off' : saved.quality === 'medium' ? 'medium' : 'high';
    for (const k of Object.keys(this.settings) as (keyof Settings)[]) {
      const v = saved[k], choice = CHOICES[k] as readonly unknown[] | undefined, range = RANGES[k];
      if (typeof v !== typeof this.settings[k] || (choice && !choice.includes(v))) continue;
      if (range && !((v as number) >= range[0] && (v as number) <= range[1])) continue;
      (this.settings as unknown as Record<string, unknown>)[k] = v;
    }
    for (const [k, v] of Object.entries(this.read(BESTS))) if (v && typeof v === 'object') this.bests[k] = v as Best;
    for (const [k, v] of Object.entries(this.read(SPLITS))) if (Array.isArray(v) && v.every(Number.isFinite)) this.splits[k] = v as number[];
    const looks = this.read(LOOKS), photos = this.read(PHOTOS);
    for (const id of CAR_IDS) { const l = validLook(looks[id]); if (!isStock(l)) this.looks[id] = l; const p = photos[id] as { look?: unknown; url?: unknown } | undefined; if (p && typeof p.url === 'string' && p.url.startsWith('data:image/')) this.photos[id] = { look: validLook(p.look), url: p.url }; }
    this.keys = validKeys(this.read(BINDS)) ?? structuredClone(DEFAULT_KEYS);
    this.career = new Career({ read: (k) => this.read(k), write: (k, v) => this.write(k, v) }); this.write(KEY, this.settings);
  }
  private read(key: string): Record<string, unknown> {
    try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}'); return v && typeof v === 'object' ? v as Record<string, unknown> : {}; } catch { return {}; }
  }
  private write(key: string, value: unknown): void { try { localStorage.setItem(key, JSON.stringify(value)); this.persistent = true; } catch { this.persistent = false; } }
  save(): void { this.write(KEY, this.settings); }
  saveKeys(): void { this.write(BINDS, this.keys); }

  look(id: CarId): Look { return this.looks[id] ?? STOCK; }
  /** Keeps a car's look. The original look takes no space. */
  setLook(id: CarId, look: Look): void { if (isStock(look)) delete this.looks[id]; else this.looks[id] = { ...look }; this.write(LOOKS, this.looks); }
  setPhoto(id: CarId, url: string): void { if (url && !isStock(this.look(id))) this.photos[id] = { look: { ...this.look(id) }, url }; else delete this.photos[id]; this.write(PHOTOS, this.photos); }
  /** True when a customised car has no picture of its present look yet. */
  needsPhoto(id: CarId): boolean { const p = this.photos[id]; return !isStock(this.look(id)) && !(p && sameLook(p.look, this.look(id))); }
  /** Picture of a car for the menus: its own photograph if it has been customised. */
  picture(id: CarId): string { return isStock(this.look(id)) || this.needsPhoto(id) ? `assets/${id}-thumb.webp` : this.photos[id]!.url; }

  setup(): Setup { const { car, route, mode, density, assist, tune, time } = this.settings; return { car, route, mode, density, assist, tune, time }; }
  /** Bests are kept for every exact setup. The road and the driving changed in version 2, so older results stay stored but are no longer compared. */
  private key(s: Setup): string { return `2/${s.mode}/${s.density}/${s.assist}/${s.car}/${s.tune}/${s.route}`; }
  best(s: Setup = this.settings): Best { return this.bests[this.key(s)] ?? {}; }
  /** Split times of the best lap, or null when it was set before splits were kept. */
  bestSplits(s: Setup = this.settings): number[] | null { const t = this.best(s).time, l = this.splits[this.key(s)]; return t !== undefined && l && Math.abs(l.at(-1)! - t) < 0.02 ? l : null; }
  /** Records a result and reports which bests it beat. A Sprint that was ended early records nothing. */
  record(r: RunResult, splits?: number[]): Beaten {
    const key = this.key(this.settings), previous = { ...this.best() }, next = { ...previous };
    if (r.mode === 'sprint' && !r.finished) return { previous, time: false, score: false };
    const time = r.mode === 'sprint' && (previous.time === undefined || r.time < previous.time), score = r.score > 0 && r.score > (previous.score ?? 0);
    if (time) next.time = r.time; if (score) next.score = r.score; if (r.bestChain > (previous.chain ?? 0)) next.chain = r.bestChain;
    this.bests[key] = next; this.write(BESTS, this.bests);
    if (time) { if (splits) this.splits[key] = splits.map((t) => +t.toFixed(3)); else delete this.splits[key]; this.write(SPLITS, this.splits); }
    return { previous, time, score };
  }
}
