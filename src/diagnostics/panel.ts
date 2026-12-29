import type { Game } from '../sim/game';
import type { View } from '../render/view';
import { el } from '../ui/dom';

/** F3 overlay. Costs nothing while closed. */
export class Diagnostics {
  readonly root = el('aside', { class: 'f3', hidden: true, 'aria-label': 'Diagnostics' });
  private readonly text = el('div'); private readonly frames = new Float32Array(240); private n = 0; private next = 0;
  constructor(benchmark: () => void) { this.root.append(this.text, el('button', { type: 'button', click: benchmark }, 'Run benchmark')); }
  toggle(): void { this.root.hidden = !this.root.hidden; }
  update(now: number, dt: number, cpu: number, steps: number, dropped: number, game: Game, view: View, audioNodes: number): void {
    this.frames[this.n++ % 240] = dt * 1000; if (this.root.hidden || now < this.next) return; this.next = now + 250;
    const f = [...this.frames.subarray(0, Math.min(this.n, 240))].sort((a, b) => a - b), mean = f.reduce((a, b) => a + b, 0) / f.length, s = view.stats, p = game.player;
    this.text.textContent = [
      `${(1000 / mean).toFixed(0)} fps   ${mean.toFixed(2)} ms   p99 ${f[Math.floor(f.length * 0.99)]!.toFixed(1)} ms`, `script ${cpu.toFixed(2)} ms   steps ${steps}   dropped ${dropped.toFixed(2)} s`,
      `${s.width}×${s.height}   scale ${(s.scale * 100).toFixed(0)}%   ${view.settings.quality}`, `${s.calls} draws   ${(s.triangles / 1000).toFixed(0)}k triangles`, `traffic ${game.traffic.vehicles.filter((v) => v.active).length}   bodies ${game.physics.world.bodies.len()}   audio nodes ${audioNodes}`,
      `wheels ${[0, 1, 2, 3].map((i) => (p.wheelContact(i) ? '1' : '0')).join('')}   steer ${p.steerInput.toFixed(2)}   slip ${((p.slip * 180) / Math.PI).toFixed(1)}°`, `gear ${p.drivetrain.gear}   ${p.drivetrain.rpm.toFixed(0)} rpm   ${(p.speed * 3.6).toFixed(1)} km/h`, `s ${game.s.toFixed(1)}   d ${game.d.toFixed(2)}   ${game.phase}`, `stand-ins: ${view.missing.join(', ') || 'none'}`, s.gpu,
    ].join('\n');
  }
}
