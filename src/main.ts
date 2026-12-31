import './ui/style.css';
import { Benchmark, reportCard } from './diagnostics/benchmark';
import { Diagnostics } from './diagnostics/panel';
import { GameAudio } from './audio/audio';
import { RunLog, addGain, noGain } from './career';
import type { Ending, Gain } from './career';
import { CARS } from './config/cars';
import { GAME } from './config/game';
import { DISTRICTS, TUNNEL } from './config/graphics';
import { SPANS } from './render/roadWorld';
import { GATE, PARKED, WHEEL_SPOT } from './config/routes';
import { SCORING } from './config/scoring';
import type { Best } from './settings';
import { Controls } from './input/controls';
import type { Action } from './input/controls';
import { MenuInput } from './input/menuInput';
import { View, WebGLUnavailable } from './render/view';
import { Store } from './settings';
import { Game } from './sim/game';
import type { GameEvent, RunResult } from './sim/game';
import { FixedLoop } from './sim/loop';
import { initPhysics } from './sim/world';
import { SplitClock } from './splits';
import { keyName } from './input/bindings';
import { clock, el, points } from './ui/dom';
import { Hud } from './ui/hud';
import { touchPads } from './ui/touch';
import { CAMERAS, Screens } from './ui/screens/index';
import type { ScreenName, Stage } from './ui/screens/index';
import { Loading, fault } from './ui/screens/fault';

async function boot(): Promise<void> {
  const ui = document.querySelector<HTMLElement>('#ui')!, canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
  const store = new Store(), s = store.settings, shade = el('div', { class: 'shade on' }), loading = new Loading(5); document.documentElement.classList.toggle('calm', s.reducedMotion); ui.append(shade, loading.root);
  // The name shows from the first moment: starting the graphics keeps the page busy for a while.
  await Promise.race([document.fonts.load('900 1em Archivo', 'RevSector'), new Promise((r) => setTimeout(r, 1500))]).catch(() => undefined); await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  let view: View;
  try { view = new View(canvas, s); view.looks = (id) => store.look(id); } catch (e) {
    console.error(e); ui.replaceChildren(fault(`${GAME.name} needs WebGL 2`, e instanceof WebGLUnavailable ? 'This browser could not start 3D graphics.' : 'The graphics driver refused to start.', ['Use a current version of Chrome or Edge.', 'In the browser settings, under System, turn on graphics acceleration, then relaunch.', 'Update your graphics driver if that does not help.'])); return;
  }
  const audio = new GameAudio();
  const parts = [initPhysics(), view.load(s.car), audio.prepare(CARS[s.car].voice.engine)] as const; for (const p of parts) p.catch(() => undefined);
  await loading.step('Starting the physics', parts[0]); await loading.step(`Loading the ${CARS[s.car].name} and the road`, parts[1]); await loading.step('Preparing the sound', parts[2]); audio.open(); performance.mark('loaded');
  let seed = Math.floor(Math.random() * 1e6);
  const game = new Game({ mode: s.mode, density: 'normal', assist: s.assist, seed, car: s.car }), loop = new FixedLoop(), controls = new Controls(), hud = new Hud(), splits = new SplitClock(); controls.keys = store.keys;
  /** Counts the run in progress, and what this session has earned so far. */
  const log = new RunLog(); let session = noGain(), xpBefore = store.career.xp, checkAt = 0;
  const cheer = (g: Gain): void => { addGain(session, g); if (g.done.length || g.rewards.length) { hud.earned(g, store.career.level.level); audio.ui('win'); } };
  const check = (): void => { checkAt = 0; const g = store.career.check(log.tally); if (g) cheer(g); hud.aimAt(store.career, log.tally); };
  /** Books the run that has just ended. A run of a few metres without a pass is not worth keeping. */
  const book = (end: Ending, r: { score: number; passes: number; chain: number; secs: number; metres: number }): Gain => {
    if (!r.passes && r.metres < 300) { log.start(game.progress); return noGain(); }
    const { car, tune, density, assist, time, mode } = s, g = store.career.bank({ at: Date.now(), mode, car, tune, density, assist, time, ...r, top: log.tally.top, contacts: game.impacts, end }, log.tally); log.start(game.progress); return g;
  };
  let paused = false, alpha = 1, last = performance.now(), cpu = 0, lost = false;

  const live = (): boolean => game.phase === 'running' && !paused && !bench.active;
  const sync = (): void => { controls.driving = live(); audio.duck(paused); hud.root.classList.toggle('off', paused); if (paused || game.phase !== 'running') controls.release(); };
  const apply = (): void => { view.apply({ ...s, dynamic: s.dynamic && !bench.active }); hud.apply(s); document.documentElement.classList.toggle('calm', s.reducedMotion); view.rig.mode = s.camera; controls.sensitivity = s.sensitivity; controls.deadZone = s.deadZone; controls.rumble = s.rumble; audio.setLevels(s); store.save(); };
  /** Changes scene behind a short fade. The slow parts of the change happen while the screen is dark. */
  const cut = (f: () => void): void => { shade.classList.add('on'); setTimeout(() => { f(); setTimeout(() => shade.classList.remove('on'), 60); }, s.reducedMotion ? 0 : 170); };
  /** The model and the engine sound of a car. */
  const ready = (id: typeof s.car): Promise<unknown> => view.loadCar(id);
  const driveHint = (): string => { if (document.documentElement.classList.contains('touch')) return ''; const k = store.keys, n = (x: 'throttle' | 'brake' | 'left' | 'right' | 'camera'): string => keyName(k[x][0]!); return document.documentElement.dataset.input === 'pad' ? 'Right trigger to accelerate, left stick to steer' : `${n('throttle')} accelerate, ${n('brake')} brake, ${n('left')} ${n('right')} steer, ${n('camera')} camera`; };
  let starting = false;
  const start = (): void => {
    if (starting) return; starting = true; staged++; (document.activeElement as HTMLElement | null)?.blur(); audio.unlock();
    void ready(s.car).then(() => cut(() => { starting = false; audio.unlock(); game.start({ mode: s.mode, density: s.density, assist: s.assist, seed: ++seed, car: s.car, tune: s.tune }); before = { ...store.best() }; splits.reset(); log.start(); session = noGain(); xpBefore = store.career.xp; loop.reset(); last = performance.now(); paused = false; view.menu = false; view.shot = null; view.roll = 0; view.rig.mode = s.camera; view.snap(); screens.show('none'); hud.begin(driveHint(), game, store.best(), store.bestSplits()); hud.aimAt(store.career, log.tally); sync(); }));
  };
  /** Newest scene asked for by a menu. Older requests that finish late are dropped. */
  let staged = 0;
  const stage = async (t: Stage): Promise<boolean> => {
    const mine = ++staged, at = t.s ?? PARKED.s; await ready(t.car); if (mine !== staged || game.phase === 'running' || bench.active) return false;
    const put = (): void => { game.park(t.car, at, t.d ?? PARKED.d); loop.reset(); view.shot = t.shot; view.menu = false; };
    if (game.parked && Math.abs(game.s - at) < 1) { if (game.player.spec.id !== t.car) put(); view.shot = t.shot; } else await new Promise<void>((done) => cut(() => { if (mine === staged) put(); done(); }));
    return mine === staged;
  };
  const pause = (reason = ''): void => { if (game.phase !== 'running' || paused || bench.active) return; paused = true; sync(); screens.show('pause', { reason }); };
  const resume = (): void => { paused = false; audio.setActive(true); audio.unlock(); loop.reset(); last = performance.now(); screens.show('none'); (document.activeElement as HTMLElement | null)?.blur(); sync(); };
  /** Leaves the run and stands the car behind the menu again. */
  const menu = (to: ScreenName = 'menu'): void => cut(() => { game.park(s.car, WHEEL_SPOT, PARKED.d); paused = false; audio.setActive(true); loop.reset(); view.shot = 'ring'; view.menu = false; hud.root.hidden = true; screens.show(to); sync(); });
  const results = (r: RunResult): void => { const setup = store.setup(), lap = r.finished ? splits.finish(SCORING.sprint, r.time) : null; const bests = r.mode === 'cutup' && before ? { ...store.record(r), previous: before, score: r.score > (before.score ?? 0) } : store.record(r, lap ?? undefined); hud.root.hidden = true; view.shot = null; view.menu = true; view.rig.lift = 0; view.snap(); screens.show('results', { result: r, bests, setup, gain: session, from: xpBefore }); sync(); };
  /** Best before this session, so the results can say what the session changed. */
  let before: Best | null = null;
  const end = (): void => { const r = game.summary(), t = game.scorer; addGain(session, book(s.mode === 'sprint' ? 'unfinished' : 'ended', { score: t.score, passes: t.passes, chain: t.bestChain, secs: s.mode === 'cutup' ? game.runTime : r.time, metres: log.tally.metres })); game.attract(); paused = false; audio.setActive(true); results(r); };
  const progress = (): { text: string } => ({ text: s.mode === 'sprint' ? `Breakwater Sprint, ${clock(game.time + game.penalty)}, ${Math.floor(Math.min(1, Math.max(0, game.progress) / SCORING.sprint) * 100)}% done` : `${s.mode === 'cutup' ? 'Cut Up' : 'Cruise'}, ${points(game.scorer.score)} points` });
  const photograph = (): void => { store.setPhoto(s.car, game.player.spec.id === s.car && store.needsPhoto(s.car) ? view.photograph() : ''); };
  const benchmark = (): void => { if (bench.active) return; audio.unlock(); screens.show('none'); hud.root.hidden = true; paused = false; staged++; view.shot = null; view.menu = false; bench.start(loop.dropped); apply(); sync(); };
  const bench = new Benchmark(game, view, (r) => { console.info('benchmark', JSON.stringify(r)); apply(); game.park(s.car, PARKED.s, PARKED.d); view.shot = 'hero'; screens.root.replaceChildren(reportCard(r, () => menu())); screens.root.querySelector<HTMLElement>('[data-first]')?.focus(); sync(); });
  const screens: Screens = new Screens({ store, controls, stage, turn: view.rig.turn, roll: (a) => { view.roll = a; }, tick: () => audio.ui('focus'), dress: (id, look) => view.dress(id, look), partsOf: (id) => view.partsOf(id), photograph, progress, changed: apply, relight: (time) => view.apply({ ...view.settings, time }), start, resume, menu, end, benchmark, missing: () => view.missing, running: () => game.phase === 'running' });
  const back = (): void => { if (screens.back()) audio.ui('back'); };
  const input = new MenuInput(controls, { root: screens.root, active: () => !live() && !bench.active && !starting, back, step: (by) => screens.step(by), turn: (x, y) => screens.turn(x, y), quick: (code) => screens.quick(code), sound: (k) => { audio.unlock(); audio.ui(k); } });
  const diagnostics = new Diagnostics(benchmark); ui.prepend(hud.root, shade, screens.root, diagnostics.root);

  const act = (a: Action): void => {
    if (a === 'diagnostics') diagnostics.toggle();
    else if (a === 'mute') { s.muted = !s.muted; apply(); if (live()) hud.announce(s.muted ? 'Sound off' : 'Sound on'); screens.sync(); }
    else if (a === 'pause') { if (live()) pause(); else if (!bench.active && !starting) back(); }
    else if (!live()) return;
    else if (a === 'camera') { let i = (CAMERAS.findIndex(([m]) => m === s.camera) + 1) % CAMERAS.length; if (CAMERAS[i]![0] === 'cockpit' && !game.player.spec.cockpit) i = (i + 1) % CAMERAS.length; s.camera = CAMERAS[i]![0]; apply(); view.snap(); hud.announce(CAMERAS[i]![1], false, 1); }
    else if (a === 'recover') { game.recover(); view.snap(); }
  };
  controls.onAction = act; hud.root.append(touchPads(controls, act)); controls.onPadLost = () => pause('The gamepad disconnected. Reconnect it, or carry on with the keyboard.');
  // Enter works even when nothing has the focus, as after a click on the background.
  addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat && !live() && !bench.active && (document.activeElement === document.body || !document.activeElement)) screens.root.querySelector<HTMLElement>('[role=alertdialog] [data-first], [data-first]')?.click(); });
  addEventListener('resize', () => view.resize()); addEventListener('blur', () => controls.release());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.setActive(false); } else { last = performance.now(); audio.setActive(true); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; pause('The graphics driver reset. The picture should return in a moment.'); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; view.resize(); });

  const handle = (e: GameEvent): void => {
    if (e.type === 'impact') { const k = Math.min(1, e.intensity / 6); controls.shake(0.35 + k * 0.65, 0.3 + k * 0.7, e.crash ? 520 : 160); audio.impact(e.intensity, e.side, e.crash); view.rig.impact(e.intensity * 1.6); view.strike(game, e.at, e.intensity, e.crash); view.hit(Math.min(1, e.intensity / 7) * (e.crash ? 1 : 0.6)); }
    else if (bench.active) return;
    else if (e.type === 'pass') { hud.award(e.award); audio.cue(e.award.chain); audio.whoosh(e.award.side, e.award.closing, e.award.gap); view.rig.gust(e.award.side, e.award.closing, e.award.gap); log.pass(e.award, s.assist === 'raw'); check(); }
    else if (e.type === 'over') { const beaten = store.record({ ...game.summary(), score: e.run.score, passes: e.run.passes, bestChain: e.run.chain }); const g = book(e.reason, { score: e.run.score, passes: e.run.passes, chain: e.run.chain, secs: e.run.time, metres: e.run.distance }); hud.over(e.run, e.reason, beaten.score, g); cheer(g); if (e.reason === 'crash') { view.hit(1); if (!s.reducedMotion) slow = SLOW; } }
    else if (e.type === 'tap') { if (e.lost) hud.announce(`Contact, −${points(e.lost)}`, true, 1.2); }
    else if (e.type === 'recover') { view.snap(); slow = 0; if (s.mode !== 'cutup') hud.announce(e.penalty ? `Recovered, +${e.penalty} s` : 'Recovered'); }
    else if (e.type === 'checkpoint') hud.announce(`${e.index} of 5 checkpoints`);
    else if (e.type === 'lap') hud.announce(`Lap ${e.lap}`);
    else if (e.type === 'finish') { splits.add(game.progress, game.time + game.penalty); const r = e.result; addGain(session, book('finished', { score: r.score, passes: r.passes, chain: r.bestChain, secs: r.time, metres: r.distance })); if (session.done.length || session.rewards.length) audio.ui('win'); results(r); }
  };
  /** Expansion joints every 50 m on the bridges are heard and felt. */
  let jointAt = 0; const joints = (): void => { const k = Math.floor(game.s / 50), deck = game.s < DISTRICTS.freight || game.s > DISTRICTS.span; if (k !== jointAt) { if (deck && game.player.speed > 8) { audio.joint(game.player.speed, game.player.spec.body.wheelbase); view.rig.impact(0.22); } jointAt = k; } };
  /** Gantries, flyovers and tunnel mouths are heard as they go over. */
  let spanAt = 0; const spans = (): void => { const s = game.s, moved = s - spanAt; if (moved > 0 && moved < 30) for (const [x, power] of SPANS) if (x > spanAt && x <= s) audio.under(game.player.speed, power); spanAt = s; };
  const draw = (dt: number, sim: number): void => { if (!lost) view.render(game, alpha, dt, sim); };
  /** The moment of a crash stretches: time drops to a fifth, then runs back up. Seconds left of it. */
  const SLOW = 1.15; let slow = 0; const pace = (dt: number): number => { if (slow <= 0 || game.downed <= 0) { slow = 0; return 1; } slow -= dt; const t = 1 - Math.max(0, slow) / SLOW; return 0.2 + 0.8 * Math.max(0, (t - 0.45) / 0.55) ** 2; };
  let steps = 0, held = 0, drawn = 0, rate = 1;
  const frame = (now: number): void => {
    // The frame limit skips drawing, never simulated time.
    if (s.cap !== 'off' && !bench.active) { const gap = 1000 / Number(s.cap); if (now - drawn < gap - 1) { requestAnimationFrame(frame); return; } drawn = now - drawn > gap * 2 ? now : drawn + gap; }
    // A frame queued before a long task carries an old timestamp. Never let it wind the clock back.
    const dt = Math.max(0, (now - last) / 1000); last = Math.max(last, now); const t0 = performance.now();
    controls.poll(); input.poll(now, dt); view.rig.lookBack = controls.lookBack && live();
    if (!paused) {
      rate = pace(dt); audio.slow(1 - rate); view.pace = rate; const was = game.downed;
      alpha = loop.advance(dt * rate, () => { if (bench.active) bench.tick(); game.tick(bench.active ? bench.input : controls.drive); }); steps = loop.steps;
      for (const e of game.events) handle(e); game.events.length = 0;
      // The next run is a new shot: a quick dip to dark hides the jump, and the camera starts fresh.
      if (was > 0.16 && game.downed <= 0.16 && game.downed > 0) shade.classList.add('on'); else if (was > 0 && game.downed <= 0) { view.snap(); shade.classList.remove('on'); }
      if (game.phase === 'running' && !bench.active) {
        held = game.player.speed < 1.2 && controls.drive.throttle > 0.5 ? held + dt : 0;
        if (held > 2) { held = 0; hud.announce(`Press ${document.documentElement.dataset.input === 'pad' ? 'X' : keyName(store.keys.recover[0]!)} to get back on the road`); }
        if (s.mode === 'sprint') splits.add(game.progress, game.time + game.penalty); hud.update(game, dt, store.best(), controls.drive); if (game.scraping > 3 && game.downed <= 0) controls.shake(0.12, 0.42, 90); joints(); spans();
        log.sample(dt, { speed: game.player.speed, progress: game.progress, score: game.scorer.score, cutup: s.mode === 'cutup', night: s.time === 'night', out: game.downed > 0 }); checkAt += dt; if (checkAt > 0.5) check();
      }
    }
    draw(dt, paused ? 0 : Math.min(dt, 0.1) * rate);
    audio.update(game, Math.min(dt, 0.1), game.phase === 'running', s.camera === 'cockpit' && !!game.player.spec.cockpit && !view.menu && !view.shot); cpu = performance.now() - t0;
    if (bench.active) bench.frame(dt, cpu, loop.dropped);
    diagnostics.update(now, dt, cpu, steps, loop.dropped, game, view, audio.nodes); requestAnimationFrame(frame);
  };
  game.park(s.car, PARKED.s, PARKED.d); view.shot = 'hero'; apply(); await loading.step('Preparing the graphics', view.warm()); performance.mark('compiled'); if (store.needsPhoto(s.car)) photograph(); game.park(s.car, GATE.s, GATE.d); view.shot = 'gate'; await loading.step('Drawing the first frame', new Promise<void>((r) => requestAnimationFrame(() => { view.exercise(game, TUNNEL.start + 200, WHEEL_SPOT, 4); r(); })).then(() => Promise.all([hud.warm(game, store.best(), store.career, log.tally), screens.warm()]))); performance.mark('exercised');
  if (__HOOKS__) { const { installHooks } = await import('./diagnostics/hooks'); installHooks({ game, view, audio, controls, setPaused: (p) => { paused = p; }, frame: () => { alpha = 1; draw(0, 1 / 60); } }); }
  screens.show('title'); last = performance.now(); requestAnimationFrame((t) => { last = t; frame(t); shade.classList.remove('on'); view.rig.intro = 1; loading.open(s.reducedMotion); document.documentElement.dataset.ready = '1'; });
}
boot().catch((e: unknown) => { console.error(e); document.querySelector('#ui')!.replaceChildren(fault(`${GAME.name} could not start`, e instanceof Error ? e.message : String(e), ['Reload the page.', 'If it keeps happening, check that every file in the assets folder was uploaded.'])); });
