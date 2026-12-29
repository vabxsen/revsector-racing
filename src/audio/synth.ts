import { AUDIO } from '../config/audio';
import { Rng } from '../sim/math';

/** Looping noise, tilted from white towards brown. */
export function noiseLoop(rate: number, seconds: number, brown: number, seed: number): Float32Array {
  const rng = new Rng(seed), n = Math.round(rate * seconds), fade = Math.round(rate * 0.1), raw = new Float32Array(n + fade); let last = 0;
  for (let i = 0; i < raw.length; i++) { const w = rng.next() * 2 - 1; last = last * 0.985 + w * 0.12; raw[i] = w * (1 - brown) * 0.6 + last * brown; }
  const out = raw.slice(0, n); for (let i = 0; i < fade; i++) { const t = i / fade; out[i] = raw[i]! * Math.sqrt(t) + raw[n + i]! * Math.sqrt(1 - t); }
  return out;
}

/** Hard-walled tube: dense early reflections and a darkening tail. */
export function tunnelImpulse(rate: number, channel: number): Float32Array {
  const rng = new Rng(51 + channel), n = Math.round(rate * AUDIO.tunnelTail), out = new Float32Array(n); let low = 0;
  for (let i = 0; i < n; i++) { const t = i / rate, k = Math.min(0.75, t * 0.9); low = low * k + (rng.next() * 2 - 1) * (1 - k); out[i] = low * Math.exp(-t * 3.6) * (t < 0.012 ? 0 : 0.5); }
  for (let r = 1; r < 9; r++) { const i = Math.round(rate * (0.017 * r + 0.004 * rng.next())); if (i < n) out[i]! += 0.75 ** r * (r % 2 ? 1 : -1); }
  return out;
}
