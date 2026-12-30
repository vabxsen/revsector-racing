import type { Beaten, Setup, Store } from '../../settings';
import type { CarId } from '../../config/cars';
import type { Controls } from '../../input/controls';
import type { TimeOfDay } from '../../config/graphics';
import type { Look } from '../../config/looks';
import type { Shot } from '../../render/camera';
import type { Gain } from '../../career';
import type { RunResult } from '../../sim/game';

export type ScreenName = 'title' | 'menu' | 'car' | 'look' | 'custom' | 'career' | 'map' | 'setup' | 'pause' | 'results' | 'settings' | 'credits' | 'none';
export type Group = 'graphics' | 'audio' | 'controls' | 'camera' | 'display';
export interface Stage { car: CarId; s?: number; d?: number; shot: Shot; }
export interface ScreenHost {
  store: Store; controls: Controls;
  /** Shows a time of day without saving it. */
  relight(t: TimeOfDay): void;
  /** Applies and saves changed settings. */
  changed(): void;
  /** Shows a parked car. Resolves true once this stage is up, false if a newer one replaced it. */
  stage(s: Stage): Promise<boolean>;
  turn: { yaw: number; pitch: number };
  /** Turns the front wheel of the car on show, radians. */
  roll(angle: number): void;
  /** The short sound of moving one step. */
  tick(): void;
  /** Shows a look on a loaded car without saving it. */
  dress(car: CarId, look: Look): void;
  /** Takes the menu picture of the car on show, in its saved look. */
  photograph(): void;
  partsOf(car: CarId): { caliper: boolean; clear: boolean };
  start(): void; resume(): void; /** Leaves the road for the hub, or for another screen of the menus. */ menu(to?: ScreenName): void; end(): void; benchmark(): void; missing(): string[]; running(): boolean;
  /** One line on the run in progress. */
  progress(): { text: string };
}
export interface ResultData { result: RunResult; bests: Beaten; setup: Setup; /** What the whole session earned, and the experience before it. */ gain: Gain; from: number; }
/** What a screen hands back to the shell. */
export interface Page { node: HTMLElement; /** Runs once the screen is on the page and can be measured. */ ready?: () => void; /** Escape and pad button B. */ back?: () => void; /** Shoulder buttons. */ step?: (by: number) => void; turns?: boolean; /** Shortcuts by key code. */ keys?: Record<string, () => void>; /** Shows values that changed elsewhere. */ sync?: () => void; leave?: () => void; }
