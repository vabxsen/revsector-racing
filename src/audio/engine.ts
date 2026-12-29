import type { Engine } from '../config/audio';

/** What the car tells its engine, many times a second. */
export interface Throttle { rpm: number; /** How hard it is working, 0 to 1. */ load: number; /** Chance of unburnt fuel going off in the pipe, 0 to 1. */ crackle: number; /** 1 while the limiter or a gear change cuts the ignition. */ cut: number; /** 1 for the driver's ears, 0 outside. */ inside: number; }

const TAU = Math.PI * 2;
/** A pipe with one open end: what arrives comes back upside down and duller, which is what makes a pipe ring. */
class Pipe {
  private readonly line = new Float32Array(4096); private at = 0; private low = 0; private readonly whole: number; private readonly part: number; private readonly soft: number; private readonly back: number;
  constructor(rate: number, delay: number, back: number, dull: number) { this.back = back; const d = Math.min(4000, Math.max(2, delay * rate)); this.whole = Math.floor(d); this.part = d - this.whole; this.soft = 1 - Math.exp((-TAU * dull) / rate); }
  run(x: number): number {
    const l = this.line, a = l[(this.at - this.whole) & 4095]!, b = l[(this.at - this.whole - 1) & 4095]!; this.low += (a + (b - a) * this.part - this.low) * this.soft;
    const y = x - this.back * this.low; l[this.at] = Math.abs(y) < 1e-15 ? 0 : y; this.at = (this.at + 1) & 4095; return y;
  }
}
/** One resonance. */
class Ring {
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0; private readonly b: number; private readonly a1: number; private readonly a2: number;
  constructor(rate: number, f: number, q: number) { const w = TAU * f / rate, al = Math.sin(w) / (2 * q), a0 = 1 + al; this.b = al / a0; this.a1 = (-2 * Math.cos(w)) / a0; this.a2 = (1 - al) / a0; }
  run(x: number): number { const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = Math.abs(y) < 1e-15 ? 0 : y; return y; }
}
interface Pot { at: number; bank: 0 | 1; strength: number; /** Pressure left behind the valve, and the same with a soft front edge. */ charge: number; wave: number; pop: number; amp: number; last: number; late: number; }

/**
 * A four-stroke engine worked out sample by sample. Every cylinder opens its exhaust valve at its own crank angle and
 * sends a pressure wave down its bank's pipes, which ring, meet and pass a silencer. The intake breathes in between.
 * Nothing is looped or cross-faded, so the note follows the crankshaft exactly.
 */
export class EngineCore {
  private phase = 0; private pots: Pot[] = []; private spec!: Engine; private next: Engine | null = null; private fade = 0;
  private runners: Pipe[] = []; private pipes: Pipe[] = []; private airs: Ring[] = []; private boom!: Ring;
  private readonly soft = [0, 0, 0, 0]; private readonly dc = [0, 0, 0, 0]; private readonly was = [0, 0];
  private rpm = 900; private load = 0; private drift = 0; private power = 1e-3; private mean = 0; private seed = 22222; private tick = 0; private hiss = 0; private bang = 0; private rush = 0; private readonly top = [0, 0]; private calm = 0; private readonly rate: number;

  constructor(rate: number, engine: Engine) { this.rate = rate; this.fit(engine); }
  /** Swaps the engine under a very short fade. */
  change(engine: Engine): void { if (engine !== this.spec) this.next = engine; }
  /** One loud report down both pipes: an upshift at full throttle. */
  shift(power: number): void { this.bang = Math.max(this.bang, power); }

  private fit(e: Engine): void {
    this.spec = e; this.next = null; const c = 560, r = this.rate;
    this.pots = e.cylinders.map(([degree, bank, strength], i) => ({ at: degree / 720, bank, strength, charge: 0, wave: 0, pop: 0, amp: 0, last: (this.phase - degree / 720 + 2) % 1, late: ((i * 7) % 5 - 2) * 0.0024 }));
    this.runners = [0, 1].map((b) => new Pipe(r, (2 * e.runner * (b ? 1.07 : 1)) / c, 0.32, 5200)); this.pipes = [0, 1].map((b) => new Pipe(r, (2 * e.pipe * (b ? 1.045 : 1)) / (c * 0.86), 0.4, 2100));
    this.airs = [new Ring(r, e.airbox, 1.6), new Ring(r, e.airbox * 2.9, 2.2), new Ring(r, e.airbox * 6.2, 1.4)]; this.boom = new Ring(r, 92, 1.1); this.power = 1e-3; this.mean = 0;
  }
  /** Fast noise, the same every time. */
  private random(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed / 2147483648; }

  /** Fills one block. The two channels are the two sides of the car. */
  process(left: Float32Array, right: Float32Array, now: Throttle): void {
    const n = left.length, r = this.rate, pots = this.pots.length, share = 6 / pots, soft = this.soft, dc = this.dc, goal = Math.min(12000, Math.max(300, now.rpm || 900)), want = Math.min(1, Math.max(0, now.load || 0)), rpmStep = (goal - this.rpm) / n, loadStep = (want - this.load) / n, inside = Math.min(1, Math.max(0, now.inside || 0));
    for (let i = 0; i < n; i++) {
      this.rpm += rpmStep; this.load += loadStep; const rpm = this.rpm, load = this.load, e = this.spec, rev = Math.min(1.1, rpm / 7000);
      if ((i & 31) === 0) this.drift += this.random() * 0.0016 - this.drift * 0.02;
      const step = (rpm * (1 + this.drift * (1.25 - rev) * 0.7)) / (120 * r); this.phase += step; if (this.phase >= 1) this.phase -= 1;
      // The burst out of the valve lasts a share of the turn, and never less than the gas needs.
      const fall = Math.exp(-step / (0.017 + 0.022 * (1 - load))), rise = 1 - Math.exp(-1 / (r * (0.00006 + 0.00036 * (1 - load) + 0.00010 * (1 - rev)))), popFall = Math.exp(-1 / (r * 0.0042));
      let a = 0, b = 0, suck = 0; const white = this.random(); this.rush += (white - this.rush) * 0.24; const gas = this.rush * 2.1;
      for (const c of this.pots) {
        let at = this.phase - c.at - c.late; if (at < 0) at += 1; if (at >= 1) at -= 1;
        if (at < c.last) {
          // Combustion never repeats itself: at idle and off the throttle it varies most.
          const fired = now.cut > 0.5 ? 0.10 : 0.20 + 0.80 * load, spread = 0.05 + 0.16 * (1 - load); c.amp = c.strength * fired * (1 + this.random() * spread); c.charge = c.amp;
          if (now.crackle > 0 && (this.random() + 1) * 0.5 < now.crackle * share * 0.34) c.pop = 0.9 + (this.random() + 1) * 0.75; if (this.bang > 0) { c.pop = Math.max(c.pop, this.bang * 1.7); this.bang -= 0.45; }
          this.tick = Math.max(this.tick, 0.4 + rev * 0.6);
        }
        c.last = at; c.wave += (c.charge - c.wave) * rise; c.charge *= fall; let flow = c.wave; if (at < 0.27) flow += c.amp * 0.30 * at * (0.27 - at) * 54.9; flow *= 1 + gas * (0.12 + 0.11 * load);
        if (c.pop > 0.001) { flow += c.pop * (0.55 + gas * 1.05); c.pop *= popFall; this.calm = r * 0.12; }
        if (c.bank) b += flow; else a += flow; const inn = at - 0.29; if (inn > 0 && inn < 0.27) suck += c.strength * inn * (0.27 - inn) * 54.9;
      }
      const hard = e.bite * (0.25 + 0.75 * load) * (0.6 + 0.5 * rev); let x = this.runners[0]!.run(a), y = this.runners[1]!.run(b);
      // Strong waves steepen as they travel. This is the rasp of a car that is working hard.
      x += hard * (0.55 * x * Math.abs(x) + 0.42 * x * x); y += hard * (0.55 * y * Math.abs(y) + 0.42 * y * y); x /= 1 + 0.34 * Math.abs(x); y /= 1 + 0.34 * Math.abs(y);
      x = this.pipes[0]!.run(x); y = this.pipes[1]!.run(y); const x0 = x; x += y * e.cross; y += x0 * e.cross;
      const cut = 1 - Math.exp((-TAU * e.silencer * (0.42 + 0.75 * load) * (0.7 + 0.5 * rev)) / r), open = e.open * (0.30 + 0.95 * load);
      soft[0]! += (x - soft[0]!) * cut; soft[1]! += (soft[0]! - soft[1]!) * cut; soft[2]! += (y - soft[2]!) * cut; soft[3]! += (soft[2]! - soft[3]!) * cut;
      const dx = x - this.was[0]!, dy = y - this.was[1]!; this.was[0] = x; this.was[1] = y; let l = soft[1]! + open * (x - soft[0]!) + dx * open * 0.9, q = soft[3]! + open * (y - soft[2]!) + dy * open * 0.9;
      // The intake: air drawn past an open throttle into a resonating box.
      const gulp = suck * (0.12 + 0.88 * load) * (1 + gas * (0.12 + 0.12 * rev)), roar = (this.airs[0]!.run(gulp) * 1.5 + this.airs[1]!.run(gulp) * 1.3 + this.airs[2]!.run(gulp) * 0.5) * e.intake * (1 + inside * 0.9);
      this.tick *= 0.9965; this.hiss += (white - this.hiss) * 0.55; const click = (white - this.hiss) * this.tick * 0.045 * e.clatter * (1 + inside * 0.6); l = l * (1 - inside * 0.22) + roar + click; q = q * (1 - inside * 0.22) + roar + click;
      if (inside > 0) { const m = this.boom.run((l + q) * 0.5) * inside * 1.1; l += m; q += m; }
      dc[0]! += (l - dc[0]!) * 0.0034; dc[1]! += (q - dc[1]!) * 0.0034; l -= dc[0]!; q -= dc[1]!; dc[2]! += (l - dc[2]!) * 0.0030; dc[3]! += (q - dc[3]!) * 0.0030; l -= dc[2]!; q -= dc[3]!;
      // Every engine is brought to the same loudness slowly, then follows its own curve of speed and load. What the throttle does to it is known beforehand.
      const push = (now.cut > 0.5 ? 0.34 : 0.26 + 0.74 * load) ** 1.15;
      if (this.calm > 0) this.calm--; else { const m = ((l * l + q * q) * 0.5) / (push * push); this.mean += (m - this.mean) * 0.00012; this.power += (Math.max(1e-5, this.mean) - this.power) * 0.0004; }
      const level = (0.035 + 0.165 * rev ** 0.9) * (now.cut > 0.5 ? 0.35 : 0.46 + 0.54 * load), k = level / (Math.sqrt(this.power) * push); this.fade += ((this.next ? 0 : 1) - this.fade) * 0.004; if (this.next && this.fade < 0.003) this.fit(this.next);
      const lid = 1 - Math.exp((-TAU * (2600 + 3600 * load + 1200 * rev) * (1 - inside * 0.45)) / r), top = this.top; top[0]! += (l * k * this.fade - top[0]!) * lid; top[1]! += (q * k * this.fade - top[1]!) * lid; l = top[0]!; q = top[1]!; left[i] = l / Math.sqrt(1 + l * l); right[i] = q / Math.sqrt(1 + q * q);
    }
  }
}
