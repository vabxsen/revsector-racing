import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WheelStyle } from '../config/looks';

export interface RimSize { /** Radius of the lip. */ radius: number; /** How far the outer face and the inner edge sit from the hub, along the axle. */ face: number; inner: number; /** Where the brake disc turns. */ disc: number; }
type Style = Exclude<WheelStyle, 'stock'>;
interface Design { count: number; /** Half widths at hub and lip, share of the radius. */ hub: number; lip: number; /** Turn from hub to lip, radians. */ twist: number; /** Angles of the spokes in one group. */ group: readonly number[]; twists?: readonly number[]; /** How far the middle is sunk in, share of the radius. */ dish: number; thick: number; dished?: boolean; }
export const DESIGNS: Record<Style, Design> = {
  five: { count: 5, hub: 0.15, lip: 0.085, twist: 0, group: [0], dish: 0.12, thick: 0.13 },
  split: { count: 5, hub: 0.055, lip: 0.045, twist: 0, group: [-0.2, 0.2], twists: [-0.075, 0.075], dish: 0.09, thick: 0.1 },
  mesh: { count: 10, hub: 0.032, lip: 0.026, twist: 0, group: [0, 0], twists: [-0.32, 0.32], dish: 0.16, thick: 0.07 },
  turbine: { count: 14, hub: 0.034, lip: 0.05, twist: 0.42, group: [0], dish: 0.07, thick: 0.1 },
  aero: { count: 7, hub: 0.2, lip: 0.36, twist: 0.12, group: [0], dish: 0.035, thick: 0.05, dished: true },
  vee: { count: 6, hub: 0.07, lip: 0.05, twist: 0, group: [-0.05, 0.05], twists: [-0.2, 0.2], dish: 0.12, thick: 0.1 },
  blade: { count: 9, hub: 0.045, lip: 0.085, twist: -0.26, group: [0], dish: 0.1, thick: 0.1 },
  deep: { count: 5, hub: 0.17, lip: 0.115, twist: 0, group: [0], dish: 0.3, thick: 0.1 },
  fine: { count: 16, hub: 0.022, lip: 0.02, twist: 0, group: [0], dish: 0.2, thick: 0.07 },
};

class Mesh { p: number[] = []; quad(a: number[], b: number[], c: number[], d: number[]): void { this.p.push(...a, ...b, ...c, ...a, ...c, ...d); } build(crease: number): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); return toCreasedNormals(g, crease); } }
/** Turns a profile of [axle position, radius] points round the axle. */
function lathe(profile: readonly (readonly [number, number])[], n: number, crease = 0.5): THREE.BufferGeometry {
  const m = new Mesh(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, at = ([x, r]: readonly [number, number], t: number): number[] => [x, Math.cos(t) * r, Math.sin(t) * r]; for (let k = 0; k + 1 < profile.length; k++) m.quad(at(profile[k]!, a), at(profile[k + 1]!, a), at(profile[k + 1]!, b), at(profile[k]!, b)); } return m.build(crease);
}

export interface RimParts { /** Painted: lip, barrel, spokes and cap. */ rim: THREE.BufferGeometry; /** Brake disc. */ disc: THREE.BufferGeometry; /** Nuts and the dark behind the hub. */ dark: THREE.BufferGeometry; }
/** One wheel around its own hub, axle on X, outer face towards +X. Mirror it for the left side. */
export function buildRim(style: Style, s: RimSize): RimParts {
  const D = DESIGNS[style], R = s.radius, F = s.face, parts: THREE.BufferGeometry[] = [], open = R - 0.026, hub = R * 0.25;
  parts.push(lathe([[F - 0.022, R - 0.004], [F - 0.004, R - 0.002], [F, R - 0.008], [F - 0.002, R - 0.018], [F - 0.016, open], [F - 0.05, open - 0.012], [s.inner + 0.03, open - 0.022], [s.inner, R - 0.02], [s.inner, R - 0.004]], 72));
  const face = (r: number): number => F - 0.01 - D.dish * R * (1 - Math.min(1, r / open) ** 2), m = new Mesh(), N = D.dished ? 6 : 12;
  for (let i = 0; i < D.count; i++) D.group.forEach((g, j) => {
    const base = (i / D.count) * Math.PI * 2 + g, twist = D.twists?.[j] ?? D.twist, r0 = hub * 0.8, r1 = open + 0.004;
    const ring = Array.from({ length: N + 1 }, (_, k) => {
      const t = k / N, r = r0 + (r1 - r0) * t, a = base + twist * t, flare = t > 0.86 ? ((t - 0.86) / 0.14) ** 2 * 0.03 : 0, w = (D.hub + (D.lip - D.hub) * t + flare) * R, x = face(r) + (D.dished ? 0 : j * 0.0015), low = x - D.thick * R * (1 - 0.35 * t), c = Math.cos(a), q = Math.sin(a), P = (side: number, xx: number): number[] => [xx, c * r - q * side, q * r + c * side];
      const bevel = Math.min(0.006, w * 0.3); return [P(-w * 0.82, low), P(-w, x - bevel), P(-w + bevel, x), P(w - bevel, x), P(w, x - bevel), P(w * 0.82, low)];
    });
    for (let k = 0; k < N; k++) for (let e = 0; e < 5; e++) m.quad(ring[k]![e]!, ring[k]![e + 1]!, ring[k + 1]![e + 1]!, ring[k + 1]![e]!);
  });
  parts.push(m.build(0.45));
  const h = face(hub); parts.push(lathe([[h - 0.06, hub], [h - 0.004, hub], [h + 0.002, hub * 0.93], [h, hub * 0.5], [h + 0.006, hub * 0.44], [h + 0.007, hub * 0.38], [h + 0.0075, 0.0001]], 40));
  const dark: THREE.BufferGeometry[] = [lathe([[s.disc + 0.03, R * 0.34], [s.disc + 0.005, R * 0.36], [s.disc - 0.02, R * 0.36]], 32)];
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.31, n = new THREE.CylinderGeometry(R * 0.032, R * 0.034, 0.014, 6).rotateZ(Math.PI / 2).translate(h + 0.003, Math.cos(a) * hub * 0.7, Math.sin(a) * hub * 0.7).toNonIndexed(); n.deleteAttribute('uv'); dark.push(n); }
  const disc = lathe([[s.disc + 0.014, R * 0.36], [s.disc + 0.014, R * 0.8], [s.disc - 0.014, R * 0.8], [s.disc - 0.014, R * 0.36]], 56, 0.3);
  return { rim: mergeGeometries(parts)!, disc, dark: mergeGeometries(dark)! };
}
