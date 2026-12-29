import { beforeAll, expect, it } from 'vitest';
import { Game } from '../../src/sim/game'; import { initPhysics } from '../../src/sim/world'; import { neutralInput } from '../../src/sim/input'; import { DT } from '../../src/sim/loop'; import { CARS } from '../../src/config/cars';
beforeAll(initPhysics);
it.concurrent.each(([[3, 'm4'], [11, 'm4'], [27, 'm4'], [3, 'carrera4s'], [27, 'carrera4s'], [3, 'turbo930'], [27, 'turbo930'], [3, 'e39'], [3, 'e60'], [27, 'f90'], [3, 'countach'], [27, 'countach'], [3, 'stradale'], [27, 'stradale']] as const).filter(([, car]) => car in CARS))('completes a Sprint in traffic, seed %i, %s', async (seed, car) => {
  const g = new Game({ mode: 'sprint', density: 'normal', assist: 'standard', seed, car, tune: seed === 27 ? 'street' : 'stock' }), i = neutralInput(); g.start(g.options); let slow = 0;
  for (let n = 0; n < 36000 && g.phase === 'running'; n++) {
    g.autopilot.drive(DT, g.player, g.s, g.d, g.traffic, 57, i); g.tick(i); if (g.autopilot.wedged) { g.recover(); g.autopilot.reset(); } slow = g.player.speed < 3 ? slow + 1 : 0;
    if (slow === 600) { console.log(seed, 'STUCK', g.time.toFixed(1), 's', g.s.toFixed(1), 'd', g.d.toFixed(2), 'gear', g.player.drivetrain.gear, 'in', JSON.stringify(i), 'fwd', g.player.fwd, 'up', g.player.up.y.toFixed(2), 'near', g.traffic.vehicles.filter((v) => v.active && Math.abs(v.rel) < 25).map((v) => `${v.kind} ${v.mode} rel ${v.rel.toFixed(1)} d ${v.d.toFixed(1)} v ${v.v.toFixed(1)}`)); break; }
    if (n % 2000 === 0) await Promise.resolve();
  }
  console.log(seed, car, g.phase, g.time.toFixed(1), 'contacts', g.impacts, 'passes', g.scorer.passes); expect(g.phase).toBe('finished');
}, 60000);
