import { AUDIO, ENGINES } from '../config/audio';
import type { EngineName } from '../config/audio';
import { TUNNEL } from '../config/graphics';
import { clamp } from '../sim/math';
import type { Game } from '../sim/game';
import { EngineCore } from './engine';
import type { Throttle } from './engine';
import workletUrl from './engine.worklet.ts?worker&url';
import { noiseLoop, tunnelImpulse } from './synth';

const RATE = 48000;
/** The engine, wherever it runs: on the audio thread, or on the page where a browser does not allow that. */
interface Motor { set(now: Throttle): void; change(name: EngineName): void; shift(power: number): void; }
interface Voice { id: number; gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode; src: AudioBufferSourceNode; }

export interface Levels { master: number; engine: number; /** Road, wind, tyres and impacts. */ effects: number; traffic: number; interface: number; muted: boolean; }

/** One Web Audio graph for the life of the page. Restarts reuse it. */
export class GameAudio {
  ctx: AudioContext | null = null;
  /** Permanent nodes in the graph, watched by the soak test. */
  nodes = 0;
  /** Audio-clock end time of each impact voice. Browsers can drop `onended` around a pause, so slots never rely on it. */
  private readonly impactEnds: number[] = Array.from({ length: AUDIO.impacts }, () => 0);
  get impactsLive(): number { const t = this.ctx?.currentTime ?? 0; return this.impactEnds.filter((e) => e > t).length; }
  private master!: GainNode; private engine!: GainNode; private effects!: GainNode; private traffics!: GainNode; private world!: GainNode; private touch!: GainNode; private wet!: GainNode; private tone!: BiquadFilterNode; private rasp!: BiquadFilterNode; private loud!: GainNode;
  private motor: Motor | null = null; private playing: EngineName = 'six'; private readonly now: Throttle = { rpm: 900, load: 0, crackle: 0, cut: 0, inside: 0 }; private readonly voices: Voice[] = [];
  private wind!: GainNode; private windTone!: BiquadFilterNode; private roll!: GainNode; private rollTone!: BiquadFilterNode; private squeal!: GainNode; private squealTone!: BiquadFilterNode; private scrape!: GainNode; private whistle!: GainNode; private whistleOsc!: OscillatorNode;
  private noise!: AudioBuffer; private rpm = 900; private load = 0; private levels: Levels = { master: 0.8, engine: 0.8, effects: 0.8, traffic: 0.8, interface: 0.6, muted: false }; private ducked = false; private active = true;
  private sounds: Map<string, Float32Array> | null = null; private hush!: GainNode; private hushTone!: BiquadFilterNode; private clock = 0;

  /** Works out every sound during loading, in small slices, so pressing Drive only has to connect them. */
  async prepare(engine: EngineName = 'six'): Promise<void> {
    this.playing = engine;
    const out = new Map<string, Float32Array>(), jobs: [string, () => Float32Array][] = [];
    jobs.push(['left', () => tunnelImpulse(RATE, 0)], ['right', () => tunnelImpulse(RATE, 1)], ['noise', () => noiseLoop(RATE, 2.6, 0.35, 3)], ['rumble', () => noiseLoop(RATE, 3.1, 0.9, 5)]);
    for (const [name, make] of jobs) { out.set(name, make()); await new Promise((r) => setTimeout(r)); }
    this.sounds = out;
  }

  /** Starts the engine on the audio thread. Browsers allow that on secure pages only, so elsewhere it runs on the page. */
  private async ignite(): Promise<void> {
    const c = this.ctx!, out = this.tone; this.nodes++;
    try {
      await c.audioWorklet.addModule(workletUrl); const n = new AudioWorkletNode(c, 'engine', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { engine: this.playing } }), P = n.parameters as unknown as Map<string, AudioParam>; n.connect(out);
      this.motor = { set: (now) => { for (const k of ['rpm', 'load', 'crackle', 'cut', 'inside'] as const) { const p = P.get(k)!; if (p.value !== now[k]) p.value = now[k]; } }, change: (engine) => n.port.postMessage({ engine }), shift: (shift) => n.port.postMessage({ shift }) };
    } catch {
      const core = new EngineCore(c.sampleRate, ENGINES[this.playing]), n = c.createScriptProcessor(1024, 0, 2); let state = { ...this.now };
      n.onaudioprocess = (e) => core.process(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1), state); n.connect(out);
      this.motor = { set: (now) => { state = { ...now }; }, change: (name) => core.change(ENGINES[name]), shift: (power) => core.shift(power) };
    }
  }

  private early: AudioContext | null = null; private hall: ConvolverNode | null = null;
  /** Opens the sound device while loading. That takes about a tenth of a second and would otherwise freeze the first key press. It stays silent until `unlock`. */
  open(): void {
    if (this.ctx || this.early || !this.sounds) return;
    try { const c = this.early = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }), b = c.createBuffer(2, this.sounds.get('left')!.length, RATE); (['left', 'right'] as const).forEach((n, i) => b.copyToChannel(this.sounds!.get(n)! as Float32Array<ArrayBuffer>, i)); this.hall = c.createConvolver(); this.hall.normalize = true; this.hall.buffer = b; } catch { this.early = this.hall = null; }
  }
  /** Must be called from a click or key press. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) { if (!this.sounds) return; try { this.build(); } catch (e) { console.warn('Audio is unavailable', e); this.ctx = null; return; } }
    if (this.active) void this.ctx!.resume().catch(() => undefined);
  }
  /** Silences and stops the clock while the tab is hidden. */
  setActive(on: boolean): void { this.active = on; if (this.ctx) void (on ? this.ctx.resume() : this.ctx.suspend()).catch(() => undefined); }
  /** Silences the car and the road while a run is paused. Interface sounds stay. */
  private dull!: BiquadFilterNode;
  /** Closes the ears while time runs slowly, 0 to 1. */
  slow(k: number): void { if (this.ctx) this.ramp(this.dull.frequency, 20000 * 0.03 ** clamp(k, 0, 1), 0.04); }
  duck(on: boolean): void { this.ducked = on; if (this.ctx) this.ramp(this.world.gain, on ? 0 : 1, on ? 0.05 : 0.12); }
  setLevels(l: Levels): void { this.levels = { master: l.master, engine: l.engine, effects: l.effects, traffic: l.traffic, interface: l.interface, muted: l.muted }; if (this.ctx) { this.ramp(this.master.gain, l.muted ? 0 : l.master ** 1.6, 0.04); this.ramp(this.engine.gain, l.engine ** 1.5, 0.05); this.ramp(this.effects.gain, l.effects ** 1.5, 0.05); this.ramp(this.traffics.gain, l.traffic ** 1.5, 0.05); this.ramp(this.touch.gain, l.interface ** 1.5, 0.02); } }
  private ramp(p: AudioParam, v: number, t = 0.05): void { p.setTargetAtTime(v, this.ctx!.currentTime, t); }
  private node<T extends AudioNode>(n: T): T { this.nodes++; return n; }
  private buffer(...data: Float32Array[]): AudioBuffer { const b = this.ctx!.createBuffer(data.length, data[0]!.length, this.ctx!.sampleRate); data.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i)); return b; }
  private loop(b: AudioBuffer): AudioBufferSourceNode { const s = this.node(this.ctx!.createBufferSource()); s.buffer = b; s.loop = true; s.start(0, Math.random() * b.duration * 0.5); return s; }
  private gain(v: number, to: AudioNode): GainNode { const g = this.node(this.ctx!.createGain()); g.gain.value = v; g.connect(to); return g; }
  private filter(type: BiquadFilterType, f: number, q: number, to: AudioNode): BiquadFilterNode { const b = this.node(this.ctx!.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }

  private build(): void {
    this.open(); const c = this.ctx = this.early ?? new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }), sound = (name: string): Float32Array => this.sounds!.get(name)!;
    const limiter = this.node(c.createDynamicsCompressor()); limiter.threshold.value = -7; limiter.knee.value = 6; limiter.ratio.value = 14; limiter.attack.value = 0.003; limiter.release.value = 0.16; limiter.connect(c.destination);
    this.master = this.gain(0, limiter); this.dull = this.filter('lowpass', 20000, 0.4, this.master); this.world = this.gain(this.ducked ? 0 : 1, this.dull); this.touch = this.gain(0, this.master);
    const dry = this.gain(1, this.world), verb = this.node(this.hall ?? c.createConvolver()); if (!verb.buffer) { verb.normalize = true; verb.buffer = this.buffer(sound('left'), sound('right')); } verb.connect(this.world);
    this.wet = this.gain(0, verb);
    const bus = (): GainNode => { const g = this.gain(1, dry); g.connect(this.wet); return g; };
    this.engine = bus(); this.effects = bus(); this.traffics = bus();
    this.rasp = this.filter('peaking', 1000, 0.9, this.engine); this.rasp.gain.value = 0; this.loud = this.gain(1, this.rasp); this.tone = this.filter('lowpass', 5000, 0.5, this.loud);
    void this.ignite();
    this.whistle = this.gain(0, this.engine); this.whistleOsc = this.node(c.createOscillator()); this.whistleOsc.type = 'sine'; this.whistleOsc.frequency.value = 3000; this.whistleOsc.connect(this.whistle); this.whistleOsc.start();

    this.noise = this.buffer(sound('noise')); const rumble = this.buffer(sound('rumble'));
    this.wind = this.gain(0, this.effects); this.windTone = this.filter('bandpass', 500, 0.5, this.wind); this.loop(this.noise).connect(this.windTone);
    this.hush = this.gain(0, this.effects); this.hushTone = this.filter('highpass', 1800, 0.4, this.hush); this.loop(this.noise).connect(this.hushTone);
    this.roll = this.gain(0, this.effects); this.rollTone = this.filter('lowpass', 420, 0.6, this.roll); this.loop(rumble).connect(this.rollTone);
    this.squeal = this.gain(0, this.effects); this.squealTone = this.filter('bandpass', 900, 5, this.squeal); this.loop(this.noise).connect(this.squealTone);
    this.scrape = this.gain(0, this.effects); const scrapeTone = this.filter('bandpass', 2300, 1.1, this.scrape); this.loop(this.noise).connect(scrapeTone);
    for (let i = 0; i < AUDIO.voices; i++) { const pan = this.node(c.createStereoPanner()); pan.connect(this.traffics); const g = this.gain(0, pan), f = this.filter('lowpass', 700, 0.7, g), src = this.loop(rumble); src.connect(f); this.voices.push({ id: -1, gain: g, pan, filter: f, src }); }
    this.setLevels(this.levels);
  }

  update(game: Game, dt: number, running: boolean, inside: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const p = game.player, d = p.drivetrain, voice = p.spec.voice, level = running ? 1 : 0.28; this.ramp(this.rasp.frequency, voice.rasp[0]); this.ramp(this.rasp.gain, voice.rasp[1]);
    const want = voice.engine ?? 'six'; if (want !== this.playing) { this.playing = want; this.motor?.change(want); } this.clock += dt;
    this.rpm += (d.rpm - this.rpm) * (1 - Math.exp(-dt * 32)); this.load += (d.load - this.load) * (1 - Math.exp(-dt * 20));
    const rpm = this.rpm, L = clamp(this.load, 0, 1), now = this.now, high = clamp((rpm - 2600) / 3600, 0, 1);
    now.rpm = rpm; now.load = L; now.inside = inside ? 1 : 0; now.crackle = running && this.crackle > 0 ? clamp(this.crackle, 0, 1) * high : 0;
    // A gear change cuts the ignition for a moment. The limiter does it about fifteen times a second.
    now.cut = running && (d.shiftTimer > 0 || (d.limiting && (this.clock * 15) % 1 < 0.55)) ? 1 : 0; this.motor?.set(now); this.ramp(this.loud.gain, 1.35 * level, 0.04);
    this.ramp(this.tone.frequency, clamp(((inside ? 1500 : 3600) + L * (inside ? 2600 : 6500) + rpm * 0.3) * voice.bright, 300, 16000)); this.ramp(this.whistle.gain, L * clamp((rpm - 2200) / 4000, 0, 1) * 0.013 * voice.whistle * d.boost * level, 0.18); this.ramp(this.whistleOsc.frequency, 2400 + rpm * 0.75, 0.2);
    if (running) this.reactions(game, dt);
    const v = p.speed, k = inside ? 0.62 : 1;
    // Air never flows evenly: it buffets, and more so the faster the car goes.
    const t = this.clock, gust = 1 + clamp(v / 70, 0, 1) * (Math.sin(t * 2.3) * 0.10 + Math.sin(t * 7.9 + 1) * 0.09 + Math.sin(t * 17.3) * 0.07);
    this.ramp(this.wind.gain, clamp((v / 62) ** 2.1, 0, 2.2) * 0.46 * k * gust * level); this.ramp(this.windTone.frequency, 240 + v * 15 * gust); this.ramp(this.hush.gain, clamp((v - 25) / 60, 0, 1.2) ** 1.8 * 0.26 * k * gust * level); this.ramp(this.hushTone.frequency, 1300 + v * 14);
    this.ramp(this.roll.gain, clamp(v / 50, 0, 1.3) * 0.42 * level); this.ramp(this.rollTone.frequency, 260 + v * 5);
    const slip = p.wheelsDown > 1 ? clamp((p.slip - 0.72) / 0.75, 0, 1) * clamp(v / 9, 0, 1) : 0;
    this.ramp(this.squeal.gain, slip * 0.95 * level, 0.045); this.ramp(this.squealTone.frequency, 640 + slip * 420 + v * 4); this.ramp(this.scrape.gain, game.scraping > 2 ? clamp(game.scraping / 40, 0.1, 0.5) * level : 0, 0.03);
    const depth = Math.min(game.s - TUNNEL.start, TUNNEL.end - game.s); this.ramp(this.wet.gain, clamp((depth + 25) / 60, 0, 1) * 0.55, 0.08);
    this.traffic(game, level);
  }

  /** The nearest few cars get a panned voice whose pitch follows closing speed. */
  private traffic(game: Game, level: number): void {
    const near: { id: number; rel: number; side: number; close: number; pitch: number; size: number }[] = [];
    for (const v of game.traffic.vehicles) if (v.active && Math.abs(v.rel) < AUDIO.reach) near.push({ id: v.slot + v.gen * 64, rel: v.rel, side: v.d - game.d, close: game.roadSpeed - v.v, pitch: v.spec.heavy ? 0.56 : v.kind === 'van' || v.kind === 'pickup' ? 0.8 : 1.05, size: v.spec.heavy ? 1.9 : 1 });
    near.sort((a, b) => Math.abs(a.rel) - Math.abs(b.rel)); near.length = Math.min(near.length, this.voices.length);
    for (const o of this.voices) if (o.id >= 0 && !near.some((n) => n.id === o.id)) { o.id = -1; this.ramp(o.gain.gain, 0, 0.08); }
    for (const n of near) {
      let o = this.voices.find((q) => q.id === n.id); if (!o) { o = this.voices.find((q) => q.id < 0); if (!o) continue; o.id = n.id; }
      const dist = Math.hypot(n.rel, n.side), approach = n.rel > 0 ? 1 : -1, doppler = 343 / (343 - approach * n.close * clamp(Math.abs(n.rel) / dist, 0, 1));
      this.ramp(o.gain.gain, (1 / (1 + (dist / (7 * n.size)) ** 2)) * Math.sqrt(n.size) * clamp(0.35 + Math.abs(n.close) / 30, 0.35, 1.3) * 1.15 * level, 0.03); this.ramp(o.pan.pan, clamp(n.side / Math.max(4, Math.abs(n.rel) * 0.7 + 3), -0.95, 0.95), 0.03);
      this.ramp(o.src.playbackRate, clamp(n.pitch * doppler, 0.35, 1.8), 0.04); this.ramp(o.filter.frequency, 500 + 2600 / (1 + dist / 9), 0.04);
    }
  }

  private readonly burstEnds: number[] = Array.from({ length: 24 }, () => 0);
  /** One short shaped noise, the building block of pops, valves, whooshes and joints. */
  private burst(o: { type: BiquadFilterType; from: number; to: number; q: number; level: number; attack: number; length: number; pan?: number; rate?: number; panTo?: number }, bus: GainNode, delay = 0): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime + delay, slot = this.burstEnds.findIndex((e) => e <= c.currentTime); if (slot < 0) return; const end = t + o.attack + o.length; this.burstEnds[slot] = end;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); src.buffer = this.noise; src.loop = true; src.playbackRate.value = o.rate ?? 1;
    f.type = o.type; f.Q.value = o.q; f.frequency.setValueAtTime(o.from, t); f.frequency.exponentialRampToValueAtTime(o.to, end); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.level), t + o.attack); g.gain.exponentialRampToValueAtTime(0.0001, end);
    p.pan.setValueAtTime(o.pan ?? 0, t); if (o.panTo !== undefined) p.pan.linearRampToValueAtTime(o.panTo, end);
    src.connect(f).connect(g).connect(p).connect(bus); src.start(t, Math.random() * 2); src.stop(end + 0.02); src.onended = () => p.disconnect();
  }
  /** Air torn past a car that was nearly touched. */
  whoosh(side: number, closing: number, gap: number): void { const k = clamp(closing / 45, 0.25, 1.2) * clamp(1.5 - gap * 0.6, 0.35, 1.3); this.burst({ type: 'bandpass', from: 1500 + closing * 16, to: 260, q: 0.7, level: 1.15 * k, attack: 0.05, length: 0.34, pan: side * 0.55, panTo: side * 0.95 }, this.traffics); }
  /** The thump of air thrown back by something overhead. */
  under(speed: number, power: number): void { const k = clamp((speed - 18) / 50, 0, 1.2) * power; if (k > 0.02) { this.burst({ type: 'bandpass', from: 700, to: 190, q: 0.6, level: 1.1 * k, attack: 0.035, length: 0.16 }, this.effects); this.burst({ type: 'highpass', from: 1500, to: 2600, q: 0.4, level: 0.16 * k, attack: 0.03, length: 0.1 }, this.effects); } }
  /** Front wheels, then rear wheels, over an expansion joint. */
  joint(speed: number, wheelbase: number): void { const k = clamp(speed / 60, 0.2, 1.1), o = { type: 'lowpass' as const, from: 260, to: 70, q: 1.6, level: 0.95 * k, attack: 0.004, length: 0.075 }; this.burst(o, this.effects); this.burst({ ...o, from: 220, level: 0.8 * k }, this.effects, wheelbase / Math.max(8, speed)); }
  private wasThrottle = 0; private wasGear = 1; private popAt = 0; private crackle = 0;
  /** Exhaust and turbo reactions to the driver's foot and to every gear change. */
  private reactions(game: Game, dt: number): void {
    const p = game.player, d = p.drivetrain, voice = p.spec.voice, high = clamp((d.rpm - 3200) / 3500, 0, 1), t = this.ctx!.currentTime, lift = this.wasThrottle - d.load;
    if (d.gear !== this.wasGear) {
      // Fuel lit in the pipe between two gears: a hard, short report, louder the harder the engine was working.
      if (d.gear > this.wasGear && d.gear > 1 && this.wasThrottle > 0.6) { this.motor?.shift(0.45 + high * 0.6); this.burst({ type: 'lowpass', from: 420, to: 70, q: 1.2, level: 0.7 * (0.5 + high * 0.6), attack: 0.006, length: 0.12 }, this.engine); }
      else if (d.gear < this.wasGear && d.gear > 0) this.crackle = Math.max(this.crackle, 0.4);
      this.wasGear = d.gear;
    }
    if (lift > 0.35 && high > 0.1) { if (voice.whistle > 0 && d.boost > 0.5 && t > this.popAt) { this.popAt = t + 0.6; this.burst({ type: 'bandpass', from: 5200, to: 1500, q: 1.1, level: 0.24 * voice.whistle, attack: 0.012, length: 0.28 }, this.engine); this.burst({ type: 'highpass', from: 6000, to: 3000, q: 0.5, level: 0.05 * voice.whistle, attack: 0.02, length: 0.2 }, this.engine); } this.crackle = Math.max(this.crackle, 0.6 + high * 0.8); }
    if (d.load > 0.3 && d.shiftTimer === 0) this.crackle = 0; this.crackle = Math.max(0, this.crackle - dt);
    this.wasThrottle += (Math.max(d.load, 0) - this.wasThrottle) * (1 - Math.exp(-dt * 7));
  }

  /** Bodywork folding, plastic snapping and glass coming down, made of short shaped noises. */
  private crunch(k: number, side: number): void {
    const pan = side * 0.4, r = Math.random; this.burst({ type: 'lowpass', from: 190, to: 42, q: 2.2, level: 2.1 * k, attack: 0.004, length: 0.42, pan }, this.effects);
    for (let i = 0; i < 5; i++) { const hz = 380 + r() * 1900; this.burst({ type: 'bandpass', from: hz, to: hz * 0.5, q: 5 + r() * 6, level: (1.5 - i * 0.2) * k, attack: 0.003, length: 0.07 + r() * 0.16, pan, rate: 0.6 + r() * 0.6 }, this.effects, i * 0.035 + r() * 0.03); }
    for (let i = 0; i < 5; i++) { const hz = 4200 + r() * 5200; this.burst({ type: 'bandpass', from: hz, to: hz * 0.86, q: 13, level: (0.62 - i * 0.07) * k, attack: 0.002, length: 0.05 + r() * 0.12, pan: pan + (r() - 0.5) * 0.7, rate: 1.4 }, this.effects, 0.1 + i * 0.09 + r() * 0.07); }
  }
  impact(intensity: number, side: number, crash = false): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime, slot = this.impactEnds.findIndex((e) => e <= t); if (slot < 0) return;
    if (crash) this.crunch(clamp(intensity / 9, 0.5, 1), side);
    const k = clamp(intensity / 9, 0.08, 1), pan = c.createStereoPanner(); pan.pan.value = side * 0.5; pan.connect(this.effects);
    const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900 + k * 5200, t); f.frequency.exponentialRampToValueAtTime(180, t + 0.35);
    const g = c.createGain(); g.gain.setValueAtTime(k * 1.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28 + k * 0.4); s.connect(f).connect(g).connect(pan);
    const o = c.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.22); const og = c.createGain(); og.gain.setValueAtTime(k * 1.1, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(og).connect(pan);
    this.impactEnds[slot] = t + 0.8; s.start(t, Math.random()); s.stop(t + 0.8); o.start(t); o.stop(t + 0.35); s.onended = () => pan.disconnect();
  }
  private lastTouch = 0;
  /** Very short, soft interface sounds: a tick for moving, a rising pair for confirming, a falling one for going back. */
  ui(kind: 'focus' | 'confirm' | 'back' | 'win'): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime; if (t - this.lastTouch < 0.03) return; this.lastTouch = t;
    const notes = kind === 'win' ? [[523, 0, 0.16, 0.08], [659, 0.09, 0.16, 0.08], [784, 0.18, 0.18, 0.08], [1047, 0.27, 0.42, 0.09]] : kind === 'focus' ? [[1240, 0, 0.03, 0.035]] : kind === 'confirm' ? [[620, 0, 0.09, 0.07], [930, 0.045, 0.13, 0.06]] : [[620, 0, 0.08, 0.055], [440, 0.045, 0.11, 0.05]];
    for (const [hz, at, len, level] of notes as [number, number, number, number][]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(level, t + at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(g).connect(this.touch); o.start(t + at); o.stop(t + at + len + 0.02); o.onended = () => g.disconnect(); }
  }
  /** Short, quiet confirmation tone. */
  cue(step: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = 392 * 2 ** (Math.min(step, 12) / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.10, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.34); o.onended = () => g.disconnect();
  }
}
