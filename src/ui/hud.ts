import type { DriveSpec } from '../config/cars';
import { SCORING } from '../config/scoring';
import { amount, goal } from '../config/career';
import { noGain, type Career, type Gain } from '../career';
import type { Tally } from '../config/career';
import type { Best, Settings } from '../settings';
import { SplitClock } from '../splits';
import { EDGE, LANE_WIDTH, newPose, sampleRoad } from '../sim/road';
import type { Game, Run } from '../sim/game';
import type { PassAward, PassName } from '../sim/scoring';
import { ROUTES } from '../config/routes';
import { clock, el, inUnits, points, unitName } from './dom';
import { icon } from './icons';
import { Sheet, clamp01, lampClip, lampOff, lampOn, lampPath, mix, topCar, type Frame, type Lamp } from './tailLight';

const NAMES: Record<PassName, string> = { pass: 'Clean pass', near: 'Near miss', hair: 'Paint swap', thread: 'Threaded' };
/** The rev bar, in its own drawing units. Red fills it, and it burns white when it is time to shift. */
const REVS: Frame = { x: 0, y: 0, w: 572, h: 262 }, REV: Lamp = { pts: lampPath(1, 510, 228, 480, 92, 150, 0.26), cells: 44, from: 5, to: 27, hot: 1, tone: (t) => `hsl(${mix(352, 372, t)} 100% ${mix(46, 56, t)}%)` };
/** The road from above, held between two lamps. A lamp burns white while somebody drives right beside you on that side. */
const ROAD: Frame = { x: 0, y: 0, w: 572, h: 314 }, MID = 286, NEAR = 256, TALL = 250, BACK = -34, AHEAD = 296;
const SIDE = ([1, -1] as const).map((dir): Lamp => ({ pts: lampPath(dir, MID - dir * 132, 284, 128, 214, 62, 0.215), cells: 30, from: 17, to: 3, hot: 2, tone: (t) => `hsl(${mix(368, 354, t)} 100% ${mix(54, 40, t)}%)` })) as [Lamp, Lamp];
const far = (rel: number): number => 1 - (1 - clamp01((rel - BACK) / (AHEAD - BACK))) ** 1.75, atY = (rel: number): number => NEAR - far(rel) * TALL, perMetre = (rel: number): number => (mix(123, 69, far(rel)) - 3) / EDGE;
const CAR = { body: '#eef1f5', glass: '#1b222c', lamp: '#ff3b30' }, OWN = { body: '#ff4a36', glass: '#2a0b08', lamp: '#ffe3dc' }, BOX = (w: number, l: number): Frame => ({ x: -w, y: -l / 2 - w * 0.6, w: w * 2, h: l + w * 1.2 }), CAR_BOX = BOX(30, 58), VAN_BOX = BOX(30, 87), OWN_BOX = BOX(32, 60);
const times = (m: number): string => `${m.toFixed(1)}x`;
interface Cell { root: HTMLElement; value: HTMLElement; }
const cell = (label: string): Cell => { const value = el('b', {}, '1.0x'); return { value, root: el('div', { class: 'cell' }, el('div', {}, value, el('span', {}, label))) }; };

/** Driving display. Text and shapes change only when their value does. */
export class Hud {
  readonly root = el('div', { class: 'hud', hidden: true });
  private readonly speedCell = cell('Speed'); private readonly closeCell = cell('Proximity'); private readonly comboCell = cell('Combo'); private readonly total = el('div', { class: 'total' }, '1.0x');
  private readonly score = el('div', { class: 'score' }, '0'); private readonly unitText = el('span', { class: 'pts' }, 'PTS'); private readonly clock = el('div', { class: 'run-clock' }, '0:00'); private readonly fuse = el('i'); private readonly under = el('div', { class: 'under' });
  private readonly plate = el('div', { class: 'plate' }, el('div', { class: 'cells' }, this.speedCell.root, this.closeCell.root, this.comboCell.root, this.total), el('div', { class: 'main' }, el('div', { class: 'points' }, el('div', {}, this.score, this.unitText)), this.clock), el('div', { class: 'fuse' }, this.fuse), this.under);
  private readonly pops = el('div', { class: 'pops', 'aria-hidden': 'true' });
  private readonly wordText = el('span'); private readonly word = el('div', { class: 'word', role: 'status' }, icon('warn') as unknown as Node, this.wordText); private readonly hint = el('div', { class: 'hint' });
  private readonly gone = el('div', { class: 'gone', role: 'status' });
  private readonly aim = el('div', { class: 'aim' }); private readonly aimText = el('span'); private readonly aimCount = el('b'); private readonly aimBar = el('i', { class: 'bar' }); private readonly toasts = el('div', { class: 'toasts', role: 'status' });
  private readonly gear = el('b', { class: 'gear' }); private readonly speed = el('div', { class: 'speed' }, '0'); private readonly unit = el('span', { class: 'unit' }, 'km/h');
  private readonly revs = new Sheet('revs', REVS, () => this.drawRevs()); private readonly radar = new Sheet('radar', ROAD, () => this.drawRoad()); private revArt: HTMLCanvasElement[] = []; private sideArt: HTMLCanvasElement[] = []; private cars: HTMLCanvasElement[] = []; private own: HTMLCanvasElement | null = null; private fade: CanvasGradient | null = null; private asphalt: CanvasGradient | null = null; private beam: CanvasGradient | null = null; private readonly near: [number, number] = [0, 0]; private revShown = -1;
  private readonly nextName = el('span'); private readonly nextFar = el('b');
  private spec: DriveSpec | null = null; private readonly last = new Map<Element, string>(); private wordUntil = 0; private hintUntil = 0; private goneUntil = 0; private now = 0; private drawn = 0; private shown = 0;
  private best: Best = {}; private splits: number[] | null = null; private units: Settings['units'] = 'kmh'; private cues = true; private readonly road = newPose();

  constructor() {
    this.aim.append(this.aimText, this.aimBar, this.aimCount); this.root.append(this.aim, this.toasts, this.plate, this.pops, this.word, this.gone, this.hint, el('div', { class: 'where-now' }, this.radar.canvas, el('div', { class: 'next-area' }, this.nextName, this.nextFar)), el('div', { class: 'cluster' }, this.revs.canvas, el('div', { class: 'digits' }, this.gear, this.unit, this.speed)));
  }
  /** Applies display settings. Cheap enough to call on every change. */
  apply(s: Settings): void {
    this.units = s.units; this.cues = s.cues && s.hud === 'full'; this.text(this.unit, unitName(s.units)); this.root.style.setProperty('--hud', String(s.hudScale));
    this.root.classList.toggle('minimal', s.hud === 'minimal'); this.root.classList.toggle('large', s.hudScale > 1.15); this.root.classList.toggle('no-map', !s.map); this.root.classList.toggle('no-cues', !s.cues); this.root.classList.toggle('no-aim', !s.goals); this.root.classList.toggle('solid', s.contrast === 'solid');
  }
  /** Rev bar bitmaps for the engine in use, with its own red zone: dark, burning red, burning white. */
  private drawRevs(): void { if (!this.spec || !this.revs.scale) return; const s = this.revs, l = REV; l.hot = this.spec.redline / this.full(this.spec); this.revArt = [s.still(REVS, (g) => lampOff(g, l)), s.still(REVS, (g) => lampOn(g, l, false)), s.still(REVS, (g) => lampOn(g, l, true))]; this.revShown = -1; }
  private full(spec: DriveSpec): number { return Math.ceil(spec.limiterRpm / 1000) * 1000; }
  /** Bitmaps for the map: both lamps, the cars with and without indicators, and your own. */
  private drawRoad(): void {
    const s = this.radar, g = s.pen, two = (white: boolean): HTMLCanvasElement[] => SIDE.map((l) => s.still(ROAD, (p) => { lampOff(p, l); lampOn(p, l, white); })); this.sideArt = [...two(false), ...two(true)];
    this.cars = [false, true].flatMap((heavy) => [-1, 0, 1].map((signal) => s.still(heavy ? VAN_BOX : CAR_BOX, (p) => topCar(p, 30, heavy ? 87 : 58, CAR, heavy, signal)))); this.own = s.still(OWN_BOX, (p) => topCar(p, 32, 60, OWN));
    this.fade = g.createLinearGradient(0, NEAR - TALL, 0, NEAR + 4); for (const [at, o] of [[0, 0], [0.34, 1], [0.9, 1], [1, 0]] as const) this.fade.addColorStop(at, `rgba(0,0,0,${o})`); this.asphalt = g.createLinearGradient(0, NEAR - TALL, 0, NEAR); this.asphalt.addColorStop(0, 'rgba(34,30,38,.88)'); this.asphalt.addColorStop(1, 'rgba(20,17,23,.92)');
    const y = atY(0); this.beam = g.createLinearGradient(0, y, 0, y - 120); this.beam.addColorStop(0, 'rgba(255,244,220,.4)'); this.beam.addColorStop(1, 'rgba(255,244,220,0)');
  }
  private text(n: Element, v: string): void { if (this.last.get(n) !== v) { this.last.set(n, v); n.textContent = v; } }

  begin(hint: string, game: Game, best: Best, splits: number[] | null): void {
    const mode = game.options.mode; this.best = best; this.splits = splits; this.root.hidden = false; this.root.dataset.mode = mode; this.hintUntil = this.now + 8; this.wordUntil = this.goneUntil = 0; this.shown = 0; this.text(this.hint, hint); this.pops.replaceChildren(); this.gone.classList.remove('on');
    this.text(this.unitText, mode === 'sprint' ? '' : 'PTS');
  }
  /** Shows itself for a moment while loading, too faint to see. It has to lie on top, because browsers do not draw what is covered. Its first drawing costs the graphics card about half a second, which would otherwise hit the start of the first drive. */
  async warm(game: Game, best: Best, career: Career, live: Tally): Promise<void> {
    this.begin('Ready', game, best, null); this.announce('Ready'); this.aimAt(career, live); this.root.classList.add('faint');
    for (let i = 0; i < 24; i++) {
      await new Promise(requestAnimationFrame); this.update(game, 1 / 60, best);
      // Everything partly lit: a glow at nought is not drawn, and would be prepared only when it first lights up on the road.
      for (const c of [this.speedCell, this.closeCell, this.comboCell]) c.root.style.setProperty('--on', '.5'); this.aimBar.style.setProperty('--v', i < 12 ? '1.5%' : '50%'); this.fuse.style.transform = 'translateX(-50%)'; this.root.classList.toggle('shift', i > 12); this.under.classList.toggle('ahead', i > 12);
      if (i === 4) { for (const name of ['pass', 'near', 'hair', 'thread'] as const) this.award({ name, points: 100 }); this.over({ score: 100, passes: 1, chain: 1, time: 1 }, 'crash', true, noGain()); this.announce('Ready', true); }
    }
    this.root.hidden = true; this.root.classList.remove('faint', 'shift');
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
    this.gone.classList.toggle('record', record); this.gone.classList.add('on'); this.goneUntil = this.now + (reason === 'crash' ? 2.6 : 2.2); this.shown = 0;
  }

  update(game: Game, dt: number, best: Best): void {
    this.now += dt; this.best = best; const p = game.player, d = p.drivetrain, s = game.scorer, mode = game.options.mode; if (d.spec !== this.spec) { this.spec = d.spec; this.drawRevs(); }
    const shift = d.rpm > d.spec.redline - 350 && d.gear > 0 && d.gear < d.spec.ratios.length, rev = Math.round(clamp01(d.rpm / this.full(d.spec)) * 300); this.root.classList.toggle('shift', shift);
    this.text(this.gear, d.gear < 0 ? 'R' : String(d.gear)); this.text(this.speed, String(inUnits(Math.abs(p.speed) * 3.6, this.units)));
    if (this.revArt.length && this.revShown !== (shift ? rev + 1000 : rev)) { this.revShown = shift ? rev + 1000 : rev; const g = this.revs.begin(); this.revs.put(this.revArt[0]!, REVS); for (const [more, a] of [[0.03, 0.12], [0.018, 0.2], [0.008, 0.35], [0, 1]] as const) { g.save(); g.globalAlpha = a; lampClip(g, REV, rev / 300 + (rev ? more : 0)); this.revs.put(this.revArt[shift ? 2 : 1]!, REVS); g.restore(); } }

    if (mode === 'sprint') {
      const now = game.time + game.penalty, done = Math.max(0, game.progress), gap = this.splits ? SplitClock.gap(this.splits, done, now) : null;
      this.text(this.score, clock(now)); this.text(this.clock, `${Math.min(100, Math.floor((done / SCORING.sprint) * 100))}%`); this.fuse.style.transform = `translateX(${(Math.min(1, done / SCORING.sprint) * 100 - 100).toFixed(1)}%)`;
      this.text(this.under, gap === null ? (this.best.time === undefined ? 'No best yet' : `Best ${clock(this.best.time)}`) : `${gap < 0 ? '−' : '+'}${Math.abs(gap).toFixed(1)} s ${gap < 0 ? 'ahead' : 'behind'}`); this.under.classList.toggle('ahead', gap !== null && gap < 0);
    } else {
      // The counter rolls up to the real score, so a big pass can be watched arriving.
      this.shown += (s.score - this.shown) * (1 - Math.exp(-dt * 11)); if (Math.abs(s.score - this.shown) < 1) this.shown = s.score;
      this.text(this.score, points(this.shown)); this.text(this.clock, clock(mode === 'cutup' ? game.runTime : game.time).slice(0, -3)); this.fuse.style.transform = `translateX(${(Math.max(0, s.window / SCORING.chainWindow) * 100 - 100).toFixed(1)}%)`;
      const ahead = !!this.best.score && s.score > this.best.score; this.text(this.under, ahead ? 'New best run' : this.best.score ? `Best ${points(this.best.score)}` : 'No best yet'); this.under.classList.toggle('ahead', ahead);
      if (game.slowFor > 0.5 && this.now > this.wordUntil) this.announce(`Too slow. Stay above ${inUnits(70, this.units)} ${unitName(this.units)}`, true, 0.3);
    }
    this.text(this.speedCell.value, times(s.speed)); this.text(this.closeCell.value, times(s.proximity)); this.text(this.comboCell.value, times(s.combo)); this.text(this.total, times(s.multiplier));
    this.speedCell.root.style.setProperty('--on', String(Math.min(1, (s.speed - 1) / 2).toFixed(2))); this.closeCell.root.style.setProperty('--on', ((s.proximity - 1) / 2).toFixed(2)); this.comboCell.root.style.setProperty('--on', Math.min(1, (s.combo - 1) / 2).toFixed(2));
    if (game.wrongWay && this.now > this.wordUntil) this.announce('Wrong way', true, 0.6);
    this.word.classList.toggle('on', this.now < this.wordUntil); this.hint.classList.toggle('on', this.now < this.hintUntil); if (this.goneUntil && this.now > this.goneUntil) { this.goneUntil = 0; this.gone.classList.remove('on'); }
    if (this.now - this.drawn > 1 / 75) { this.map(game, this.now - this.drawn); this.drawn = this.now; }
  }

  /** The road from above, narrow in the distance, with every car near you. Shows what is coming before you can see it. */
  private map(game: Game, dt: number): void {
    const areas = ROUTES.saltmere.districts, at = Math.max(0, areas.findIndex((a) => game.s < a.to)), left = (areas[at]!.to - game.s) / 1000; this.text(this.nextName, areas[(at + 1) % areas.length]!.name); this.text(this.nextFar, this.units === 'mph' ? `${(left / 1.609344).toFixed(1)} mi` : `${left.toFixed(1)} km`);
    if (!this.own) return; const s = this.radar, g = s.begin(), o = sampleRoad(game.s, 0, this.road), ox = o.x, oz = o.z, sn = Math.sin(o.heading), cs = Math.cos(o.heading);
    // The road's bends are shown gently, so it stays between its lamps.
    const bend = (rel: number): number => { const q = sampleRoad(game.s + rel, 0, this.road); return Math.tanh((((q.x - ox) * cs + (q.z - oz) * sn) * 0.75) / 46) * 46; }, X = (rel: number, d: number): number => MID + d * perMetre(rel) + bend(rel);
    const strip = (a: number, b: number, from: number, to: number, step: number): void => { g.beginPath(); for (let r = from; r <= to; r += step) g[r === from ? 'moveTo' : 'lineTo'](X(r, a), atY(r)); for (let r = to; r >= from; r -= step) g.lineTo(X(r, b), atY(r)); g.fill(); };
    g.fillStyle = this.asphalt!; strip(-EDGE - 0.5, EDGE + 0.5, BACK, AHEAD, 15); g.fillStyle = 'rgba(255,255,255,.8)'; for (const d of [-EDGE, EDGE]) strip(d - 0.16, d + 0.16, BACK, AHEAD, 15);
    g.fillStyle = 'rgba(255,255,255,.62)'; for (let q = BACK - (game.s % 24); q < AHEAD; q += 24) for (const d of [-LANE_WIDTH, 0, LANE_WIDTH]) strip(d - 0.11, d + 0.11, q, q + 9, 9);
    const x = X(0, game.d), y = atY(0); g.fillStyle = this.beam!; g.beginPath(); g.moveTo(x - 10, y - 14); g.lineTo(x - 38, y - 120); g.lineTo(x + 38, y - 120); g.lineTo(x + 10, y - 14); g.fill();
    const beside: [boolean, boolean] = [false, false], place = (art: HTMLCanvasElement, box: Frame, px: number, py: number, k: number, squash: number): void => { g.drawImage(art, px + box.x * k, py + box.y * k * squash, box.w * k, box.h * k * squash); };
    for (const v of game.traffic.vehicles) { if (!v.active || v.rel < BACK || v.rel > AHEAD - 8) continue; const gap = v.d - game.d; if (Math.abs(v.rel) < 4 + v.spec.length && Math.abs(gap) < 5.4) beside[gap < 0 ? 0 : 1] = true; const k = (perMetre(v.rel) * 2.1) / 30; place(this.cars[(v.spec.heavy ? 4 : 1) + v.signal]!, v.spec.heavy ? VAN_BOX : CAR_BOX, X(v.rel, v.d), atY(v.rel), k, mix(1, 0.72, far(v.rel))); }
    place(this.own, OWN_BOX, x, y, 0.92, 1); g.globalCompositeOperation = 'destination-in'; g.fillStyle = this.fade!; g.fillRect(ROAD.x, ROAD.y, ROAD.w, ROAD.h); g.globalCompositeOperation = 'source-over';
    for (const i of [0, 1] as const) { this.near[i] = clamp01(this.near[i] + (beside[i] ? dt : -dt) * 9); if (this.near[i] < 1) s.put(this.sideArt[i]!, ROAD); if (this.near[i] > 0) { g.globalAlpha = this.near[i]; s.put(this.sideArt[i + 2]!, ROAD); g.globalAlpha = 1; } }
  }
}
