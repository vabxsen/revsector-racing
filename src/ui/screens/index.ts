import type { CameraMode } from '../../config/camera';
import type { MenuHost } from '../../input/menuInput';
import type { Reward } from '../../config/career';
import type { Setup } from '../../settings';
import { button } from '../controls';
import { el } from '../dom';
import { carScreen } from './car';
import { careerScreen } from './career';
import type { CareerTab } from './career';
import { customScreen } from './custom';
import { creditsScreen } from './credits';
import { lookScreen } from './look';
import { mapScreen } from './map';
import { menuScreen } from './menu';
import { pauseScreen } from './pause';
import { resultsScreen } from './results';
import { setGroup, settingsScreen } from './settings';
import { setupScreen } from './setup';
import { titleScreen } from './title';
import type { Group, Page, ResultData, ScreenHost, ScreenName } from './types';

export const CAMERAS: readonly (readonly [CameraMode, string])[] = [['chase', 'Chase'], ['close', 'Close'], ['bonnet', 'Bonnet'], ['cockpit', 'Cockpit']];
export type { ScreenHost, ScreenName, ResultData, Stage } from './types';

/** Owns the open screen, the way back and the pending race setup. */
export class Screens implements Pick<MenuHost, 'root' | 'back' | 'step' | 'turn' | 'quick'> {
  readonly root = el('div', { class: 'screens' }); current: ScreenName = 'none';
  /** Choices being edited in Race Setup. Null means nothing is pending. */
  draft: Setup | null = null;
  /** Where the main menu and the pause list were left. */
  left = 'Cut Up'; careerTab: CareerTab = 'challenges'; pausedAt = 'Resume';
  /** Reward to put on the car when Customise opens. */
  tryOn: Reward | null = null;
  private page: Page | null = null; private readonly parent: Partial<Record<ScreenName, ScreenName>> = {}; private readonly focus = new Map<ScreenName, string>(); private closeDialog: (() => void) | null = null;
  constructor(readonly host: ScreenHost) {}

  show(name: ScreenName, data?: ResultData | { reason: string }, restore = false): void {
    const at = document.activeElement as HTMLElement | null; if (at && this.root.contains(at) && at.dataset.id) this.focus.set(this.current, at.dataset.id);
    this.closeDialog?.(); this.page?.leave?.(); const old = this.page?.node.isConnected ? this.page.node : null; if ((name === 'settings' && this.current !== 'credits') || name === 'credits') this.parent[name] = this.current;
    if (name === 'title' || name === 'menu' || name === 'none' || name === 'results') this.draft = null; if (name === 'none' || name === 'menu') this.pausedAt = 'Resume'; const from = this.current; this.current = name;
    const p = this.page = name === 'title' ? titleScreen(this) : name === 'menu' ? menuScreen(this) : name === 'look' ? lookScreen(this) : name === 'custom' ? customScreen(this) : name === 'career' ? careerScreen(this) : name === 'car' ? carScreen(this) : name === 'map' ? mapScreen(this) : name === 'setup' ? setupScreen(this) : name === 'pause' ? pauseScreen(this, data && 'reason' in data ? data.reason : '') : name === 'results' ? resultsScreen(this, data as ResultData) : name === 'settings' ? settingsScreen(this) : name === 'credits' ? creditsScreen(this) : null;
    this.swap(p?.node ?? null, old, from, name); if (!p) return; p.ready?.();
    const id = restore ? this.focus.get(name) : undefined, all = [...p.node.querySelectorAll<HTMLElement>('[data-id]')];
    ((id && all.find((e) => e.dataset.id === id && e.tabIndex >= 0)) || p.node.querySelector<HTMLElement>('[data-first]'))?.focus({ preventScroll: true });
  }
  /** The old page fades out on top of the new one, whose parts slide in one after the other. The old one is dead at once: nothing in it can be found, pressed or read out. */
  private swap(page: HTMLElement | null, old: HTMLElement | null, from: ScreenName, to: ScreenName): void {
    const fade = old && !this.host.store.settings.reducedMotion && from !== 'results';
    if (old && fade) {
      old.inert = true; old.setAttribute('aria-hidden', 'true'); old.classList.remove('settle', 'dawn'); old.classList.add('leaving'); for (const e of old.querySelectorAll('[data-id], [data-first], [role]')) { e.removeAttribute('data-id'); e.removeAttribute('data-first'); e.removeAttribute('role'); }
      setTimeout(() => old.remove(), 190);
    }
    if (page) {
      page.classList.add(from === 'none' && to === 'title' ? 'dawn' : 'settle'); if (page.classList.contains('veil') && !old?.classList.contains('veil')) page.classList.add('veil-in');
      page.querySelectorAll<HTMLElement>('.opt, .card, .arc button, .family, .reward, .run, .rail button, .places button').forEach((e, i) => e.style.setProperty('--n', String(Math.min(i, 16)))); if (to !== 'title') setTimeout(() => page.classList.remove('settle', 'veil-in'), 800);
    }
    this.root.replaceChildren(...(page ? [page] : []), ...(old && fade ? [old] : []));
  }
  /** Draws the main pages once while loading, too faint to see, so that opening them later never hitches. */
  async warm(): Promise<void> {
    this.root.inert = true; this.root.classList.add('faint'); let old: HTMLElement | null = null;
    for (const make of [menuScreen, carScreen, menuScreen, careerScreen, mapScreen, settingsScreen, pauseScreen]) {
      const p = make === pauseScreen ? pauseScreen(this, '') : (make as (ui: Screens) => Page)(this); p.node.classList.add('settle', 'veil-in'); await Promise.all([...p.node.querySelectorAll('img')].map((i) => i.decode().catch(() => undefined)));
      old?.classList.add('leaving'); this.root.replaceChildren(p.node, ...(old ? [old] : [])); await new Promise((r) => setTimeout(r, 90)); await new Promise(requestAnimationFrame); p.leave?.(); old = p.node;
    }
    this.root.replaceChildren(); this.root.classList.remove('faint'); this.root.inert = false; this.left = 'Cut Up'; this.host.roll(0);
  }
  /** Opens the settings, on one group when it is named. */
  openSettings(group?: Group): void { if (group) setGroup(group); this.show('settings'); }
  /** Opens Race Setup on a copy of the saved choices, or on the one being edited. */
  openSetup(restore = false): void { this.draft ??= this.host.store.setup(); this.show('setup', undefined, restore); }
  /** Where Car and Map return to. */
  leaveChild(): void { if (this.draft) this.openSetup(true); else this.show('menu', undefined, true); }
  closeSub(): void { const to = this.parent[this.current]; this.show(!to || to === 'none' ? 'menu' : to, undefined, true); }
  back(): boolean { if (this.closeDialog) { this.closeDialog(); return true; } if (!this.page?.back) return false; this.page.back(); return true; }
  sync(): void { this.page?.sync?.(); }
  step(by: number): void { if (!this.closeDialog) this.page?.step?.(by); }
  quick(code: string): void { if (!this.closeDialog) this.page?.keys?.[code]?.(); }
  turn(x: number, y: number): void { if (!this.page?.turns) return; const t = this.host.turn; t.yaw += x; t.pitch = Math.min(0.45, Math.max(-0.1, t.pitch + y)); }

  /** Asks before something is lost. The safe answer has the focus. */
  ask(title: string, text: string, yes: string, no: string, act: () => void): void {
    const from = document.activeElement as HTMLElement | null, close = (): void => { this.closeDialog = null; box.remove(); this.root.classList.remove('asking'); for (const c of this.root.children) (c as HTMLElement).inert = false; from?.focus(); };
    const stay = button(no, close, { first: true }), box = el('div', { class: 'ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, el('div', {}, el('h2', {}, title), el('p', {}, text), el('div', { class: 'acts' }, stay, button(yes, () => { close(); act(); }))));
    for (const c of [...this.root.children]) if (c.classList.contains('leaving')) c.remove(); else (c as HTMLElement).inert = true; this.root.classList.add('asking'); this.root.append(box); this.closeDialog = close; stay.focus();
  }
}
