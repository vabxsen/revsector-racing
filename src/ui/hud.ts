import { SCORING } from '../config/scoring';
import { amount, goal } from '../config/career';
import { noGain, type Career, type Gain } from '../career';
import type { Tally } from '../config/career';
import type { Best, Settings } from '../settings';
import { SplitClock } from '../splits';
import type { Game, Run } from '../sim/game';
import type { PassAward, PassName } from '../sim/scoring';
import { clock, el, inUnits, points, unitName } from './dom';
import { icon } from './icons';
import { Tacho } from './tacho';

const NAMES: Record<PassName, string> = { pass: 'Clean pass', near: 'Near miss', hair: 'Paint swap', thread: 'Threaded' };
const times = (m: number): string => `${m.toFixed(1)}x`;
interface Cell { root: HTMLElement; value: HTMLElement; }
const cell = (label: string): Cell => { const value = el('b', {}, '1.0x'); return { value, root: el('div', { class: 'cell' }, el('span', {}, label), value) }; };
/** The combo clock: a lamp that follows the curve under the score and burns down from both ends. */
const fuseArc = (): { root: SVGSVGElement; lit: SVGPathElement } => { const NS = 'http://www.w3.org/2000/svg', root = document.createElementNS(NS, 'svg'), d = 'M14 6 C 60 44, 130 52, 270 52 S 480 44, 526 6'; root.setAttribute('viewBox', '0 0 540 64'); root.setAttribute('class', 'fuse'); root.setAttribute('aria-hidden', 'true'); const path = (c: string): SVGPathElement => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('pathLength', '100'); p.setAttribute('class', c); root.append(p); return p; }; path('rail'); return { root, lit: path('lit') }; };
/** Turns "W accelerate, A D steer" into key caps with words. */
const keyLine = (t: string): Node[] => t.split(', ').map((part) => { const m = /^(.+?) (accelerate|brake|steer|camera)$/.exec(part); return m ? el('span', {}, ...m[1]!.split(' ').flatMap((k) => [el('kbd', {}, k), ' ']), m[2]!) : el('span', {}, part); });

/** Driving display. Text and shapes change only when their value does. */
export class Hud {
  readonly root = el('div', { class: 'hud', hidden: true });
  private readonly speedCell = cell('Speed'); private readonly closeCell = cell('Proximity'); private readonly comboCell = cell('Combo'); private readonly total = el('div', { class: 'total' }, '1.0x');
  private readonly score = el('div', { class: 'score' }, '0'); private readonly unitText = el('span', { class: 'pts' }, 'PTS'); private readonly clock = el('div', { class: 'run-clock' }, '0:00'); private readonly fuse = fuseArc(); private readonly under = el('div', { class: 'under' });
  private readonly plate = el('div', { class: 'plate' }, el('div', { class: 'bowl' }, el('div', { class: 'main' }, this.clock, el('div', { class: 'points' }, this.score, this.unitText), this.total), el('div', { class: 'cells' }, this.speedCell.root, this.closeCell.root, this.comboCell.root), this.fuse.root), this.under);
  /** Burns the combo lamp down to a share of its length. */
  private burn(k: number): void { const v = (Math.max(0, Math.min(1, k)) * 100).toFixed(1); if (this.last.get(this.fuse.lit) === v) return; this.last.set(this.fuse.lit, v); this.fuse.lit.style.strokeDasharray = `0 ${(50 - Number(v) / 2).toFixed(2)} ${v} 200`; }
  private readonly pops = el('div', { class: 'pops', 'aria-hidden': 'true' });
  private readonly wordText = el('span'); private readonly word = el('div', { class: 'word', role: 'status' }, icon('warn') as unknown as Node, this.wordText); private readonly hint = el('div', { class: 'hint' });
  private readonly gone = el('div', { class: 'gone', role: 'status' });
  private readonly aim = el('div', { class: 'aim' }); private readonly aimText = el('span'); private readonly aimCount = el('b'); private readonly aimBar = el('i', { class: 'bar' }); private readonly toasts = el('div', { class: 'toasts', role: 'status' });
  private readonly gear = el('b', { class: 'gear' }); private readonly speed = el('div', { class: 'speed' }, '0'); private readonly unit = el('span', { class: 'unit' }, 'km/h');
  private readonly tacho = new Tacho(); private calm = false; private gearShown = 1;
  private readonly last = new Map<Element, string>(); private wordUntil = 0; private hintUntil = 0; private goneUntil = 0; private now = 0; private shown = 0;
  private best: Best = {}; private splits: number[] | null = null; private units: Settings['units'] = 'kmh'; private cues = true;

  constructor() {
    this.aim.append(this.aimText, this.aimBar, this.aimCount); this.root.append(this.aim, this.toasts, this.plate, this.pops, this.word, this.gone, this.hint, el('div', { class: 'cluster' }, this.tacho.canvas, this.gear, this.unit, this.speed));
  }
  /** Applies display settings. Cheap enough to call on every change. */
  apply(s: Settings): void {
    this.units = s.units; this.cues = s.cues && s.hud === 'full'; this.text(this.unit, unitName(s.units)); this.root.style.setProperty('--hud', String(s.hudScale));
    this.root.classList.toggle('minimal', s.hud === 'minimal'); this.calm = s.reducedMotion; this.root.classList.toggle('no-cues', !s.cues); this.root.classList.toggle('no-aim', !s.goals); this.root.classList.toggle('solid', s.contrast === 'solid'); this.tacho.plain(s.contrast === 'solid');
  }
  private text(n: Element, v: string): void { if (this.last.get(n) !== v) { this.last.set(n, v); n.textContent = v; } }

  begin(hint: string, game: Game, best: Best, splits: number[] | null): void {
    const mode = game.options.mode; this.best = best; this.splits = splits; this.root.hidden = false; this.root.dataset.mode = mode; this.hintUntil = this.now + 8; this.wordUntil = this.goneUntil = 0; this.shown = 0; this.hint.replaceChildren(...keyLine(hint)); this.pops.replaceChildren(); this.gone.classList.remove('on'); this.root.classList.remove('enter', 'down'); void this.root.offsetWidth; this.root.classList.add('enter');
    this.text(this.unitText, mode === 'sprint' ? '' : 'PTS');
  }
  /** Shows itself for a moment while loading, too faint to see. It has to lie on top, because browsers do not draw what is covered. Its first drawing costs the graphics card about half a second, which would otherwise hit the start of the first drive. */
  async warm(game: Game, best: Best, career: Career, live: Tally): Promise<void> {
    this.begin('Ready', game, best, null); this.announce('Ready'); this.aimAt(career, live); this.root.classList.add('faint');
    for (let i = 0; i < 24; i++) {
      await new Promise(requestAnimationFrame); this.update(game, 1 / 60, best, { throttle: 0.6, brake: 0.6 });
      // Everything partly lit: a glow at nought is not drawn, and would be prepared only when it first lights up on the road.
      for (const c of [this.speedCell, this.closeCell, this.comboCell]) c.root.style.setProperty('--on', '.5'); this.aimBar.style.setProperty('--v', i < 12 ? '1.5%' : '50%'); this.burn(i < 12 ? 0.1 : 0.6); this.root.classList.toggle('shift', i > 12); this.under.classList.toggle('ahead', i > 12);
      if (i === 4) { for (const name of ['pass', 'near', 'hair', 'thread'] as const) this.award({ name, points: 100 }); this.over({ score: 100, passes: 1, chain: 1, time: 1 }, 'crash', true, noGain()); this.announce('Ready', true); }
    }
    this.root.hidden = true; this.root.classList.remove('faint', 'shift', 'enter', 'down');
  }
  announce(text: string, warn = false, seconds = 1.8): void { this.text(this.wordText, text); this.word.classList.toggle('warn', warn); this.wordUntil = this.now + seconds; }
  /** Every pass throws its points up from under the plate. */
  award(a: Pick<PassAward, 'name' | 'points'>): void {
    if (!this.cues) return;
    const n = el('div', { class: `pop ${a.name}` }, el('span', {}, NAMES[a.name]), el('b', {}, `+${points(a.points)}`)); n.addEventListener('animationend', () => n.remove()); while (this.pops.children.length > 2) this.pops.firstChild!.remove(); this.pops.append(n);
  }
  /** Shows the challenge of the day that is nearest to done. */
  aimAt(career: Career, live: Tally): void {
    const open = career.today(live).filter((d) => !d.done), d = open.reduce((a, b) => (b.value / b.n > a.value / a.n ? b : a), open[0]!); this.aim.hidden = !d; if (!d) return;
    const g = goal(d.goal); this.text(this.aimText, g.text(d.n, this.units)); this.text(this.aimCount, amount(d.value, d.n, g.kind)); this.aimBar.style.setProperty('--v', `${(Math.min(1, d.value / d.n) * 100).toFixed(1)}%`);
  }
  /** Says what has just been earned, without stopping the drive. */
  earned(g: Gain, level: number): void {
    const show = (kind: string, title: string, text: string): void => { const n = el('div', { class: `toast ${kind}` }, el('strong', {}, title), el('span', {}, text)); n.addEventListener('animationend', () => n.remove()); while (this.toasts.children.length > 3) this.toasts.firstChild!.remove(); this.toasts.append(n); };
    for (const d of g.done.slice(0, 3)) show('', d.step ? `${d.name}, ${d.step}` : 'Challenge done', `${goal(d.goal).text(d.n, this.units)}  +${points(d.xp)} XP`);
    if (g.rewards.length) show('up', `Level ${level}`, `New: ${g.rewards.map((r) => r.name).join(', ')}`);
  }
  /** Shows how a Cut Up run ended while the next one gets ready. */
  over(run: Omit<Run, 'distance'>, reason: 'crash' | 'slow', record: boolean, gain: Gain): void {
    this.pops.replaceChildren(); this.gone.replaceChildren(el('h2', {}, reason === 'crash' ? 'Crashed' : 'Too slow'), el('div', { class: 'gone-score' }, el('div', {}, points(run.score), el('span', {}, 'PTS'))), el('p', {}, record ? 'New best run' : `${run.passes} ${run.passes === 1 ? 'pass' : 'passes'}, ${run.chain} in a row, ${clock(run.time).slice(0, -3)}`), el('p', { class: 'xp' }, `+${points(gain.xp)} XP${gain.place && gain.place > 1 ? `, number ${gain.place} in your top 10` : ''}`));
    this.gone.classList.toggle('record', record); this.gone.classList.add('on'); this.root.classList.add('down'); this.hintUntil = 0; this.goneUntil = this.now + (reason === 'crash' ? 2.9 : 2.2); this.shown = 0;
  }

  update(game: Game, dt: number, best: Best, pedals: { throttle: number; brake: number }): void {
    this.now += dt; this.best = best; const p = game.player, d = p.drivetrain, s = game.scorer, mode = game.options.mode; this.tacho.set(d.spec);
    const shift = d.rpm > d.spec.redline - 350 && d.gear > 0 && d.gear < d.spec.ratios.length; this.root.classList.toggle('shift', shift);
    this.text(this.gear, d.gear < 0 ? 'R' : String(d.gear)); this.text(this.speed, String(inUnits(Math.abs(p.speed) * 3.6, this.units)));
    // A new gear lands with a small knock.
    if (d.gear !== this.gearShown) { this.gearShown = d.gear; if (!this.calm) this.gear.animate([{ scale: '1.32' }, { scale: '1' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.25,1)' }); }
    this.tacho.draw(d.rpm, pedals.throttle, pedals.brake, shift);

    if (mode === 'sprint') {
      const now = game.time + game.penalty, done = Math.max(0, game.progress), gap = this.splits ? SplitClock.gap(this.splits, done, now) : null;
      this.text(this.score, clock(now)); this.text(this.clock, `${Math.min(100, Math.floor((done / SCORING.sprint) * 100))}%`); this.burn(done / SCORING.sprint);
      this.text(this.under, gap === null ? (this.best.time === undefined ? 'No best yet' : `Best ${clock(this.best.time)}`) : `${gap < 0 ? '−' : '+'}${Math.abs(gap).toFixed(1)} s ${gap < 0 ? 'ahead' : 'behind'}`); this.under.classList.toggle('ahead', gap !== null && gap < 0);
    } else {
      // The counter rolls up to the real score, so a big pass can be watched arriving.
      this.shown += (s.score - this.shown) * (1 - Math.exp(-dt * 11)); if (Math.abs(s.score - this.shown) < 1) this.shown = s.score;
      this.text(this.score, points(this.shown)); this.text(this.clock, clock(mode === 'cutup' ? game.runTime : game.time).slice(0, -3)); this.burn(s.window / SCORING.chainWindow);
      const ahead = !!this.best.score && s.score > this.best.score; this.text(this.under, ahead ? 'New best run' : this.best.score ? `Best ${points(this.best.score)}` : 'No best yet'); this.under.classList.toggle('ahead', ahead);
      if (game.slowFor > 0.5 && this.now > this.wordUntil) this.announce(`Too slow. Stay above ${inUnits(70, this.units)} ${unitName(this.units)}`, true, 0.3);
    }
    this.text(this.speedCell.value, times(s.speed)); this.text(this.closeCell.value, times(s.proximity)); this.text(this.comboCell.value, times(s.combo)); this.text(this.total, times(s.multiplier));
    this.speedCell.root.style.setProperty('--on', String(Math.min(1, (s.speed - 1) / 2).toFixed(2))); this.closeCell.root.style.setProperty('--on', ((s.proximity - 1) / 2).toFixed(2)); this.comboCell.root.style.setProperty('--on', Math.min(1, (s.combo - 1) / 2).toFixed(2));
    if (game.wrongWay && this.now > this.wordUntil) this.announce('Wrong way', true, 0.6);
    this.word.classList.toggle('on', this.now < this.wordUntil); this.hint.classList.toggle('on', this.now < this.hintUntil); if (this.goneUntil && this.now > this.goneUntil) { this.goneUntil = 0; this.gone.classList.remove('on'); this.root.classList.remove('down'); }
  }

}
