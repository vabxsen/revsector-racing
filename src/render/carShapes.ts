import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HeavyKind, PrivateKind, VehicleKind } from '../config/traffic';
import { M4 } from '../config/vehicle';
import { curve } from '../sim/math';

type RGB = readonly [number, number, number];
export const GLASS: RGB = [0.012, 0.016, 0.02], TRIM: RGB = [0.022, 0.023, 0.026], PAINT: RGB = [1, 1, 1];
/** Lamp channels in the instanced shader. */
export const LAMP_ID = { none: 0, tail: 1, head: 2, left: 3, right: 4, tailGlass: 5, sign: 6 } as const;
export interface Skin { c: RGB; rough: number; metal: number; paint: number; lamp: number; }
export const skin = (c: RGB, rough: number, metal = 0, paint = 0, lamp = 0): Skin => ({ c, rough, metal, paint, lamp });
export const S = { paint: skin(PAINT, 0.28, 0.3, 1), glass: skin(GLASS, 0.07), trim: skin(TRIM, 0.62), tyre: skin([0.02, 0.02, 0.021], 0.9), rim: skin([0.24, 0.245, 0.26], 0.34, 0.85), dark: skin([0.008, 0.008, 0.009], 1), chrome: skin([0.42, 0.43, 0.45], 0.25, 0.9), steel: skin([0.45, 0.46, 0.48], 0.45, 0.6), white: skin([0.6, 0.6, 0.59], 0.5), sign: skin([0.95, 0.6, 0.2], 0.5, 0, 0, 6) };

export class Soup {
  p: number[] = []; c: number[] = []; m: number[] = []; l: number[] = [];
  tri(a: number[], b: number[], c: number[], s: Skin): void { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.c.push(...s.c); this.m.push(s.rough, s.metal, s.paint); this.l.push(s.lamp); } }
  quad(a: number[], b: number[], c: number[], d: number[], s: Skin): void { this.tri(a, b, c, s); this.tri(a, c, d, s); }
  /** Same quad facing the other way. */
  back(a: number[], b: number[], c: number[], d: number[], s: Skin): void { this.quad(a, d, c, b, s); }
  box(x: number, y: number, z: number, w: number, h: number, l: number, s: Skin, taper = 0): void {
    const X = w / 2, Z = l / 2, t = taper;
    const v = [[-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z], [-X + t, h, -Z + t], [X - t, h, -Z + t], [X - t, h, Z - t], [-X + t, h, Z - t]].map(([a, b, c]) => [a! + x, b! + y, c! + z]);
    for (const [a, b, c, d] of [[4, 7, 6, 5], [0, 1, 2, 3], [1, 5, 6, 2], [0, 3, 7, 4], [3, 2, 6, 7], [0, 4, 5, 1]] as const) this.quad(v[a]!, v[b]!, v[c]!, v[d]!, s);
  }
  /** Smooth egg shape, for mirror shells and other small rounded parts. */
  egg(x: number, y: number, z: number, rx: number, ry: number, rz: number, s: Skin, n = 8): void {
    const m = Math.max(4, n >> 1), P = (i: number, j: number): number[] => { const a = (i / n) * Math.PI * 2, b = (j / m) * Math.PI; return [x + Math.sin(b) * Math.cos(a) * rx, y + Math.cos(b) * ry, z + Math.sin(b) * Math.sin(a) * rz]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), s);
  }
  build(crease = 0.62): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.m, 3)); g.setAttribute('aLamp', new THREE.Float32BufferAttribute(this.l, 1));
    return toCreasedNormals(g, crease);
  }
}

type Curve = [number, number][];
export interface Shape {
  length: number; half: number; floor: number; axles: [number, number]; wheel: number;
  /** Height of the bonnet, belt and boot line along the car. */
  belt: Curve;
  /** How far the nose and tail pull in, from sill (0) to belt (1). */
  nose: Curve; tail: Curve;
  /** Corner depth of the plan outline: front, rear. */
  corner: [number, number];
  /** Glasshouse stations: windscreen base, roof start, roof end, rear glass base. */
  cabin: [number, number, number, number];
  roof: number; roofWidth: number; pillars: number[];
  /** How far the wheel arches swell, how deep the doors are drawn in, and how sharp the shoulder line is, m. */
  flare?: number; scoop?: number; crease?: number;
}
type Drawn = Exclude<VehicleKind, PrivateKind | HeavyKind | 'taxi' | 'm4'>;
/** Styles without a drawn body of their own borrow the nearest one if their model is missing. */
export const drawn = (k: VehicleKind): Drawn => (k in DRAWN ? k : k === 'm4' || (__ALL_CARS__ && (k === 'countach' || k === 'stradale')) ? 'coupe' : 'sedan') as Drawn;
const DRAWN: Record<Drawn, Shape> = {
  sedan: { length: 4.76, half: 0.92, floor: 0.17, axles: [-1.42, 1.42], wheel: 0.335, belt: [[-2.38, 0.68], [-2.15, 0.77], [-1.6, 0.87], [-1.0, 0.95], [-0.2, 0.965], [1.0, 0.99], [1.8, 1.05], [2.2, 1.085], [2.38, 1.08]], nose: [[0, 0.09], [0.14, 0.01], [0.3, 0], [0.42, 0.025], [0.6, 0.012], [0.8, 0.05], [1, 0.17]], tail: [[0, 0.14], [0.16, 0.02], [0.36, 0], [0.44, 0.03], [0.52, 0.05], [0.86, 0.045], [1, 0.02]], corner: [0.66, 0.44], cabin: [-1.06, -0.08, 0.92, 1.92], roof: 1.45, roofWidth: 0.63, pillars: [0.3, 1.12], flare: 0.032, scoop: 0.03, crease: 0.014 },
  hatch: { length: 4.22, half: 0.9, floor: 0.17, axles: [-1.3, 1.3], wheel: 0.32, belt: [[-2.11, 0.71], [-1.9, 0.81], [-1.4, 0.92], [-0.9, 0.985], [0.8, 1.03], [1.6, 1.08], [2.11, 1.1]], nose: [[0, 0.09], [0.14, 0.01], [0.3, 0], [0.42, 0.025], [0.6, 0.012], [0.8, 0.045], [1, 0.17]], tail: [[0, 0.12], [0.16, 0.02], [0.36, 0], [0.44, 0.03], [0.54, 0.055], [1, 0.1]], corner: [0.58, 0.4], cabin: [-1.0, -0.12, 1.22, 1.96], roof: 1.49, roofWidth: 0.66, pillars: [0.28, 1.12], flare: 0.034, scoop: 0.028, crease: 0.014 },
  wagon: { length: 4.78, half: 0.92, floor: 0.17, axles: [-1.43, 1.42], wheel: 0.335, belt: [[-2.39, 0.68], [-2.15, 0.77], [-1.6, 0.87], [-1.0, 0.95], [-0.2, 0.965], [1.2, 1.0], [2.39, 1.04]], nose: [[0, 0.09], [0.14, 0.01], [0.3, 0], [0.42, 0.025], [0.6, 0.012], [0.8, 0.05], [1, 0.17]], tail: [[0, 0.13], [0.16, 0.02], [0.36, 0], [0.44, 0.03], [0.54, 0.05], [1, 0.08]], corner: [0.66, 0.4], cabin: [-1.06, -0.08, 1.72, 2.28], roof: 1.47, roofWidth: 0.65, pillars: [0.3, 1.14], flare: 0.032, scoop: 0.03, crease: 0.014 },
  suv: { length: 4.5, half: 0.94, floor: 0.27, axles: [-1.34, 1.34], wheel: 0.36, belt: [[-2.25, 0.88], [-2.05, 0.98], [-1.5, 1.06], [-0.95, 1.11], [0.8, 1.14], [2.25, 1.19]], nose: [[0, 0.11], [0.16, 0.01], [0.34, 0], [0.5, 0.012], [0.85, 0.03], [1, 0.12]], tail: [[0, 0.13], [0.18, 0.02], [0.38, 0], [0.46, 0.035], [0.56, 0.05], [1, 0.085]], corner: [0.5, 0.36], cabin: [-1.06, -0.24, 1.6, 2.12], roof: 1.68, roofWidth: 0.7, pillars: [0.24, 1.16], flare: 0.042, scoop: 0.032, crease: 0.012 },
  pickup: { length: 5.36, half: 0.96, floor: 0.33, axles: [-1.68, 1.62], wheel: 0.39, belt: [[-2.68, 0.98], [-2.45, 1.08], [-1.9, 1.16], [-1.35, 1.2], [0.7, 1.21], [2.68, 1.24]], nose: [[0, 0.1], [0.16, 0.01], [0.34, 0], [0.6, 0], [0.85, 0.015], [1, 0.07]], tail: [[0, 0.06], [0.12, 0], [0.24, 0], [0.3, 0.05], [1, 0.055]], corner: [0.42, 0.14], cabin: [-1.42, -0.7, 0.52, 0.82], roof: 1.83, roofWidth: 0.71, pillars: [-0.2, 0.5], flare: 0.048, scoop: 0.026, crease: 0.01 },
  van: { length: 5.9, half: 1.0, floor: 0.25, axles: [-1.95, 1.72], wheel: 0.35, flare: 0.02, belt: [[-2.95, 0.92], [-2.75, 1.03], [-2.35, 1.16], [-1.9, 1.24], [2.95, 1.24]], nose: [[0, 0.09], [0.25, 0], [0.6, 0], [0.85, 0.04], [1, 0.14]], tail: [[0, 0.05], [0.15, 0], [1, 0.02]], corner: [0.5, 0.16], cabin: [-2.32, -1.42, 2.86, 2.93], roof: 2.52, roofWidth: 0.88, pillars: [-1.02] },
  // Only drawn when the supplied traffic models are missing.
  coupe: { length: 4.4, half: 0.92, floor: 0.14, axles: [-1.225, 1.225], wheel: 0.33, belt: [[-2.2, 0.60], [-1.95, 0.74], [-1.3, 0.86], [-0.85, 0.90], [0.6, 0.93], [1.7, 0.93], [2.2, 0.86]], nose: [[0, 0.10], [0.25, 0], [0.55, 0.02], [0.8, 0.07], [1, 0.2]], tail: [[0, 0.12], [0.2, 0.01], [0.42, 0], [0.6, 0.03], [1, 0.12]], corner: [0.66, 0.5], cabin: [-0.92, -0.05, 0.55, 1.75], roof: 1.26, roofWidth: 0.6, pillars: [0.6] },
  classic: { length: 4.29, half: 0.9, floor: 0.14, axles: [-1.136, 1.136], wheel: 0.315, belt: [[-2.14, 0.55], [-1.9, 0.72], [-1.2, 0.82], [-0.7, 0.86], [0.6, 0.88], [1.6, 0.86], [2.14, 0.69]], nose: [[0, 0.10], [0.25, 0], [0.55, 0.02], [0.8, 0.07], [1, 0.2]], tail: [[0, 0.12], [0.2, 0.01], [0.42, 0], [0.6, 0.03], [1, 0.12]], corner: [0.6, 0.5], cabin: [-0.65, -0.05, 0.6, 1.6], roof: 1.26, roofWidth: 0.6, pillars: [0.55] },
};
type Lofted = Exclude<VehicleKind, HeavyKind>;
export const SHAPES = { ...DRAWN, taxi: DRAWN.sedan, m4: { ...DRAWN.coupe, axles: [-1.428, 1.428], wheel: 0.366, belt: [[-2.4, 0.62], [2.4, 1.07]] }, ...(__ALL_CARS__ ? { e39: DRAWN.sedan, e60: DRAWN.sedan, f90: DRAWN.sedan, countach: DRAWN.coupe, stradale: DRAWN.coupe } : {}) } as Record<Lofted, Shape>;
const COUPE: Shape = { length: 4.79, half: 0.944, floor: 0.15, axles: [-1.428, 1.428], wheel: 0.367, belt: [[-2.4, 0.62], [-2.1, 0.74], [-1.5, 0.86], [-0.85, 0.95], [0.6, 0.98], [1.9, 1.08], [2.4, 1.07]], nose: SHAPES.sedan.nose, tail: SHAPES.sedan.tail, corner: [0.6, 0.42], cabin: [-0.95, -0.05, 0.7, 1.9], roof: 1.4, roofWidth: 0.66, pillars: [0.6] };

/** Half outline in plan, from the tail centre round one side to the nose centre. */
function outline(front: number, rear: number, w: number, cf: number, cr: number, rx: number, detail: number): [number, number][] {
  const out: [number, number][] = [], flat = [2, 1, 1][detail]!, arc = [9, 4, 2][detail]!, side = [46, 14, 3][detail]!, p = 2.35;
  const corner = (u: number, end: number, c: number, dir: number): [number, number] => { const a = u * Math.PI / 2, x = Math.cos(a) ** (2 / p), z = Math.sin(a) ** (2 / p); return [w - rx + rx * x, end - dir * c * (1 - z)]; };
  for (let i = 0; i < flat; i++) out.push([((w - rx) * i) / flat, rear + 0.02 * (1 - (i / flat) ** 2)]);
  for (let i = 0; i <= arc; i++) out.push(corner(1 - i / arc, rear, cr, 1));
  for (let i = 1; i < side; i++) { const t = i / side, z = rear - cr + (front + cf - rear + cr) * t; out.push([w * (1 + 0.012 * Math.sin(t * Math.PI)), z]); }
  for (let i = 0; i <= arc; i++) out.push(corner(i / arc, front, cf, -1));
  for (let i = flat - 1; i >= 0; i--) out.push([((w - rx) * i) / flat, front - 0.05 * (1 - (i / flat) ** 2)]);
  return out;
}

/** Stitches rings of the half outline into a smooth, mirrored surface. */
export function surface(rings: number[][][], part: number): THREE.BufferGeometry {
  const n = rings[0]!.length, pos: number[] = [], idx: number[] = [];
  for (const r of rings) for (const q of r) pos.push(q[0]!, q[1]!, q[2]!);
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i + 1 < n; i++) { const a = r * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
  const base = pos.length / 3, tris = idx.length;
  for (let i = 0; i < base; i++) pos.push(-pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
  for (let i = 0; i < tris; i += 3) idx.push(idx[i]! + base, idx[i + 2]! + base, idx[i + 1]! + base);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // Weld shading across the centre line, where the two halves meet.
  const N = g.getAttribute('normal'); for (let i = 0; i < N.count; i++) if (Math.abs(pos[i * 3]!) < 1e-4) { const l = Math.hypot(N.getY(i), N.getZ(i)) || 1; N.setXYZ(i, 0, N.getY(i) / l, N.getZ(i) / l); }
  return finish(g, part);
}
export function finish(g: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, fill = (k: number, v: number[]): THREE.Float32BufferAttribute => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) a.set(v, i * k); return new THREE.Float32BufferAttribute(a, k); };
  if (!g.getAttribute('color')) g.setAttribute('color', fill(3, [1, 1, 1])); if (!g.getAttribute('aMat')) g.setAttribute('aMat', fill(3, [0.3, 0.3, 1])); if (!g.getAttribute('aLamp')) g.setAttribute('aLamp', fill(1, [0]));
  g.setAttribute('aPart', fill(1, [part]));
  if (!g.index) g.setIndex([...Array(n).keys()]);
  return g;
}

function loft(sh: Shape, detail: 0 | 1 | 2, van = false, taxi = false): THREE.BufferGeometry {
  const L = sh.length / 2, w = sh.half, rings: number[][][] = [];
  const flare = sh.flare ?? 0, scoop = sh.scoop ?? 0, crease = sh.crease ?? 0, [a0, a1] = sh.axles;
  /** Swells the sides over the wheels, draws the doors in and leaves a line along the shoulder. */
  const sculpt = (x: number, y: number, z: number, t: number): number => {
    if (detail === 2 || !flare) return x; const near = Math.min(1, Math.abs(x) / (w * 0.98)) ** 6; let d = 0;
    for (const a of sh.axles) { const q = (Math.hypot(z - a, y - sh.wheel) - sh.wheel - 0.06) / 0.1; d += flare * Math.exp(-q * q); }
    const u = (z - a0 - 0.45) / (a1 - a0 - 0.9), mid = u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 0.7 : 0;
    d += -scoop * mid * Math.exp(-(((t - 0.4) / 0.2) ** 2)) + crease * Math.exp(-(((t - 0.76) / 0.05) ** 2)); return x + d * near;
  };
  const levels = [[0, 0.06, 0.15, 0.27, 0.38, 0.46, 0.55, 0.64, 0.71, 0.76, 0.81, 0.9], [0, 0.12, 0.3, 0.46, 0.66, 0.86], [0, 0.25, 0.8]][detail]!;
  const wide: Curve = [[0, 0.955], [0.12, 0.985], [0.45, 1], [0.8, 0.985], [1, 0.95]];
  const ring = (t: number, y: (z: number) => number, inset: number, xs = 1): void => {
    rings.push(outline(-L + curve(sh.nose, t) + inset, L - curve(sh.tail, t) - inset, (w - flare * 0.8) * curve(wide, t) - inset, sh.corner[0], sh.corner[1], w * 0.52, detail).map(([x, z]) => [sculpt(x, y(z), z, t) * xs, y(z), z]));
  };
  for (const t of levels) ring(t, (z) => sh.floor + (curve(sh.belt, z) - sh.floor) * t, 0);
  // Rolled shoulder, then a crowned lid closing on the centre line.
  for (const a of detail === 0 ? [0.3, 0.6, 1] : [0.5, 1]) { const q = a * Math.PI / 2; ring(1, (z) => curve(sh.belt, z) - (curve(sh.belt, z) - sh.floor) * 0.1 * (1 - Math.sin(q)), 0.07 * (1 - Math.cos(q))); }
  for (const xs of detail === 0 ? [0.75, 0.45, 0.2, 0] : detail === 1 ? [0.5, 0] : [0]) ring(1, (z) => curve(sh.belt, z) + 0.035 * (1 - xs * xs) * Math.min(1, Math.max(0, (L - Math.abs(z)) / 0.7)) ** 0.6, 0.07, xs);
  const parts = [surface(rings, 0)];

  const [zA, zB, zC, zD] = sh.cabin, cab: number[][][] = [], baseW = van ? 0.955 : 0.905;
  const roofY = (z: number): number => sh.roof - 0.045 * ((z - (zB + zC) / 2) / ((zC - zB) / 2 + 0.2)) ** 2;
  const cring = (t: number, dy: number, inset: number, xs = 1, crown = 0): void => {
    const f = zA + (zB - zA) * (t * 0.86 + 0.14 * t * t), r = zD + (zC - zD) * (t * 0.80 + 0.20 * t * t), hw = w * (baseW + (sh.roofWidth + (van ? 0.06 : 0.055) - baseW) * t) - inset;
    cab.push(outline(f + inset, r - inset, hw, van ? 0.2 : 0.26, van ? 0.1 : 0.3, hw * 0.34, detail).map(([x, z]) => { const b = curve(sh.belt, z) - 0.03; return [x * xs, b + (roofY(z) - b) * t + dy + crown, z]; }));
  };
  for (const t of detail === 0 ? [0, 0.15, 0.32, 0.5, 0.68, 0.84] : detail === 1 ? [0, 0.35, 0.8] : [0, 0.85]) cring(t, 0, 0);
  const walls = cab.length;
  for (const a of detail === 0 ? [0.35, 0.7, 1] : [1]) { const q = a * Math.PI / 2; cring(0.93 + 0.07 * Math.sin(q), 0, 0.055 * (1 - Math.cos(q))); }
  parts.push(surface(cab.slice(0, walls + 1), 1));
  const seam = cab.length - 1; for (const xs of detail === 0 ? [0.7, 0.35, 0] : [0]) cring(1, 0, 0.055, xs, 0.02 * (1 - xs * xs));
  parts.push(surface(cab.slice(Math.min(walls, seam)), 2));

  const o = new Soup();
  o.box(0, sh.floor + 0.02, 0, w * 1.36, 0.42, sh.length - 0.5, S.dark);
  const pickup = sh === DRAWN.pickup, tall = sh === DRAWN.suv || sh === DRAWN.wagon, tailgate = sh === DRAWN.hatch || tall;
  for (const m of [-1, 1]) {
    // Door mirrors: a rounded shell on a short arm, with the glass facing back.
    const mz = van ? -1.86 : zA + (pickup ? 0.5 : 0.44), my = curve(sh.belt, mz) + (van ? 0.26 : 0.085), mx = m * (w + (van ? 0.1 : 0.055)), big = van ? 1.9 : pickup ? 1.35 : 1;
    if (detail < 2) o.egg(mx, my, mz, 0.105, 0.072 * big, 0.062, van || pickup ? S.trim : S.paint, detail ? 6 : 12); else o.box(mx, my - 0.06, mz, 0.19, 0.12 * big, 0.08, S.trim);
    o.box(mx, my - 0.05 * big, mz + 0.052, 0.165, 0.1 * big, 0.012, S.glass); if (detail === 0) o.box(m * (w - 0.045), my - 0.055, mz - 0.01, 0.17, 0.035, 0.05, S.trim);
    if (detail > 0) for (const a of sh.axles) wheel(o, m * (w - 0.115), sh.wheel, a, sh.wheel, 0.21, detail === 1 ? 16 : 8, m);
    if (detail < 2 && tall) o.box(m * w * sh.roofWidth * 0.95, sh.roof - 0.015, (zB + zC) / 2, 0.035, 0.045, zC - zB - 0.1, S.chrome, 0.008);
    if (detail === 0 && !van) { o.box(m * (w - 0.035), sh.floor - 0.01, (a0 + a1) / 2, 0.07, 0.05, a1 - a0 - 0.95, S.trim); }
  }
  if (detail < 2) {
    if (tailgate) o.box(0, sh.roof - 0.075, zC + 0.1, w * sh.roofWidth * 1.72, 0.035, 0.3, S.paint, 0.012); // Lip over the rear window.
    if (!van && !pickup && detail === 0) { o.box(0, sh.roof - 0.03, zC - 0.12, 0.035, 0.075, 0.16, S.dark, 0.012); }
    if (pickup) { o.box(0, 1.262, (zD + L) / 2 + 0.02, w * 1.72, 0.035, L - zD - 0.2, S.trim, 0.01); o.box(0, sh.floor + 0.08, L - 0.02, w * 1.7, 0.16, 0.16, S.chrome, 0.02); }
    if (taxi) { o.box(0, sh.roof - 0.02, 0.28, 0.62, 0.05, 0.2, S.dark, 0.01); o.box(0, sh.roof + 0.03, 0.28, 0.56, 0.12, 0.14, S.sign, 0.018); }
  }
  parts.push(finish(o.build(), 3));
  const g = mergeGeometries(parts); if (!g) throw new Error('vehicle geometry mismatch'); return g;
}

/** Atlas layout in metres to pixels. Side view on top, tail and nose views below it. */
export interface Skins { albedo: THREE.Texture; data: THREE.Texture; layout: THREE.Vector4; axles: THREE.Vector4; /** Part of the side view that is turned round on the right-hand side, so words read properly: u0, u1, v0, v1. */ words: THREE.Vector4; }
export const css = (r: number, g: number, b: number): string => { const c = (v: number): number => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); return `rgb(${c(r)},${c(g)},${c(b)})`; };
export const INK = { paint: '#fff', glass: css(0.010, 0.013, 0.017), trim: css(0.020, 0.021, 0.023), chrome: css(0.42, 0.43, 0.45), gap: css(0.03, 0.03, 0.032), red: css(0.20, 0.006, 0.008), lens: css(0.42, 0.44, 0.47), amber: css(0.40, 0.14, 0.02), plate: css(0.52, 0.52, 0.47), white: css(0.6, 0.6, 0.59) };
/**
 * Data channels: R lamp, G indicator, both together a lit sign. B is the surface: 255 paint, 130 matt trim, 100 glass or lens.
 * Trim and glass sit close together, so the shader can tell how much of a blurred edge is paint and never draws a pale outline.
 */
export const DATA = { paint: 'rgb(0,0,255)', glass: 'rgb(0,0,100)', trim: 'rgb(0,0,130)', lamp: 'rgb(255,0,100)', dimLamp: 'rgb(88,0,100)', turn: 'rgb(0,255,100)', sign: 'rgb(255,255,100)', cabinLight: 'rgb(46,46,100)' };
export type P = [number, number]; type Draw = (g: CanvasRenderingContext2D) => void;

/** Two canvases drawn together: what a surface looks like, and what it is. Units are metres. */
export function easel(length: number, half: number, tall: number) {
  const W = 2048, H = 1024, k = Math.min((W - 8) / (length + 0.1), H / 2 / tall, W / 4 / (half + 0.14)), L = length / 2, make = (): CanvasRenderingContext2D => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d')!; };
  const A = make(), D = make(), both = [A, D]; A.fillStyle = INK.paint; A.fillRect(0, 0, W, H); D.fillStyle = DATA.paint; D.fillRect(0, 0, W, H);
  const at = { side: [(L + 0.05) * k, H / 2], tail: [(half + 0.12) * k, H], nose: [(half + 0.12) * k * 3 + 6, H] } as const; let turned = false;
  const view = (name: keyof typeof at): void => { turned = name === 'nose'; for (const g of both) g.setTransform(k, 0, 0, -k, at[name][0]!, at[name][1]!); };
  const poly = (pts: P[], r = 0): Draw => (g) => { g.beginPath(); if (!r) { pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); } else { const n = pts.length, m: P = [(pts[n - 1]![0] + pts[0]![0]) / 2, (pts[n - 1]![1] + pts[0]![1]) / 2]; g.moveTo(...m); pts.forEach((p, i) => { const q = pts[(i + 1) % n]!; g.arcTo(p[0], p[1], q[0], q[1], r); }); } g.closePath(); };
  const rect = (x: number, y: number, a: number, b: number, r = 0.01): Draw => poly([[x, y], [x + a, y], [x + a, y + b], [x, y + b]], Math.min(r, a / 2.01, b / 2.01));
  const fill = (d: Draw, ink: string, data: string): void => { A.fillStyle = ink; d(A); A.fill(); D.fillStyle = data; d(D); D.fill(); };
  const line = (pts: P[], width: number, ink: string, data = ink === INK.gap ? DATA.paint : DATA.trim, bend = false): void => { for (const [g, c] of [[A, ink], [D, data]] as const) { g.strokeStyle = c; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? bend && i < pts.length - 1 ? g.quadraticCurveTo(x, y, (x + pts[i + 1]![0]) / 2, (y + pts[i + 1]![1]) / 2) : g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); } };
  const shade = (x: number, y: number, a: number, b: number, from: string, to: string): void => { const q = A.createLinearGradient(0, y, 0, y + b); q.addColorStop(0, from); q.addColorStop(1, to); A.fillStyle = q; A.fillRect(x, y, a, b); };
  /** Words in metres. The nose view is seen from the other side, so its words are drawn backwards. */
  const words = (x: number, y: number, t: string, size: number, ink: string, data: string, o: { wide?: number; font?: string; align?: CanvasTextAlign; slant?: number } = {}): void => { for (const [g, c] of [[A, ink], [D, data]] as const) { const q = g.getTransform().transformPoint(new DOMPoint(x, y)); g.save(); g.setTransform(turned ? -1 : 1, 0, o.slant ?? 0, 1, q.x, q.y); g.fillStyle = c; g.font = `${o.font ?? '800'} ${size * k}px Arial, sans-serif`; g.textAlign = o.align ?? 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0, (o.wide ?? 9) * k); g.restore(); } };
  const plate = (x: number, y: number, t: string, w = 0.52): void => { fill(rect(x - w / 2, y - 0.056, w, 0.112, 0.01), INK.plate, DATA.trim); words(x, y - 0.002, t, 0.088, css(0.02, 0.025, 0.05), DATA.trim, { font: '700', wide: w - 0.05 }); };
  const tex = (g: CanvasRenderingContext2D, srgb: boolean): THREE.Texture => { const t = new THREE.CanvasTexture(g.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  const done = (axles: THREE.Vector4, box: [number, number, number, number] = [9, 9, 9, 9]): Skins => ({ albedo: tex(A, true), data: tex(D, false), layout: new THREE.Vector4(k / W, k / H, (L + 0.05) * k / W, (half + 0.12) * k / W), axles, words: new THREE.Vector4((box[0] + L + 0.05) * k / W, (box[1] + L + 0.05) * k / W, 0.5 + box[2] * k / H, 0.5 + box[3] * k / H) });
  return { A, D, k, view, poly, rect, fill, line, shade, words, plate, done };
}

const PLATES: Partial<Record<VehicleKind, string>> = { sedan: 'SMR 417', hatch: 'TQ 2086', suv: 'LRW 553', van: 'IHD 190', coupe: 'REV 911', classic: 'REV 930', wagon: 'NSP 728', pickup: 'CHT 604', taxi: 'TX 0452' };
export function drawSkins(kind: Exclude<VehicleKind, HeavyKind>): Skins {
  const sh = SHAPES[kind], van = kind === 'van', L = sh.length / 2, w = sh.half, style = kind === 'taxi' ? 'sedan' : kind, boxy = kind === 'suv' || kind === 'pickup', number = PLATES[kind] ?? PLATES[drawn(kind)]!;
  const { A, D, view, poly, rect, fill, line, shade, words, plate, done } = easel(sh.length, w, sh.roof + 0.08);
  const belt = (z: number): number => curve(sh.belt, z), [zA, zB, zC, zD] = sh.cabin, f = sh.floor, roof = sh.roof;

  // Side view. Nose to the left.
  view('side');
  shade(-L, f, sh.length, 0.5, 'rgba(0,0,0,.42)', 'rgba(0,0,0,0)');
  const sill = f + (boxy ? 0.17 : 0.07); fill(rect(-L, 0, sh.length, sill, 0), INK.trim, DATA.trim);
  line([[-L + 0.75, 0.70 * belt(0)], [0, 0.73 * belt(0)], [L - 0.5, 0.80 * belt(0)]], 0.012, 'rgba(0,0,0,.32)', DATA.paint, true); line([[-L + 0.75, 0.70 * belt(0) + 0.014], [0, 0.73 * belt(0) + 0.014], [L - 0.5, 0.80 * belt(0) + 0.014]], 0.008, 'rgba(255,255,255,.5)', DATA.paint, true);
  for (const a of sh.axles) for (const [g, c] of [[A, INK.trim], [D, DATA.trim]] as const) { g.strokeStyle = c; g.lineWidth = boxy ? 0.15 : 0.03; g.beginPath(); g.arc(a, sh.wheel, sh.wheel + (boxy ? 0.11 : 0.06), 0, Math.PI); g.stroke(); }
  if (van) {
    fill(poly([[zA + 0.52, belt(-1.8) + 0.10], [zB - 0.02, roof - 0.52], [-1.05, roof - 0.52], [-1.05, belt(0) + 0.10]], 0.06), INK.glass, DATA.glass);
    for (const x of [-1.86, -0.98, 0.32]) line([[x, f + 0.14], [x, x < -1.5 ? belt(-1.8) + 0.05 : roof - 0.4]], 0.012, INK.gap); line([[-0.98, 1.24], [L - 0.15, 1.24]], 0.02, INK.gap); line([[-0.9, roof - 0.4], [L - 0.15, roof - 0.4]], 0.010, INK.gap);
    fill(poly([[2.2, 1.42], [2.45, 1.42], [2.65, 2.0], [2.4, 2.0]]), css(0.62, 0.06, 0.02), DATA.trim); words(0.75, 1.7, 'TARN QUAY COURIERS', 0.23, css(0.03, 0.05, 0.12), DATA.trim, { wide: 2.8, slant: -0.2 });
    fill(rect(-0.9, 0.72, L + 0.75, 0.09, 0.02), INK.trim, DATA.trim); fill(rect(-1.24, 1.02, 0.17, 0.05), INK.trim, DATA.trim); fill(rect(-0.80, 1.02, 0.17, 0.05), INK.trim, DATA.trim);
  } else {
    const y0 = (z: number): number => belt(z) + 0.028, top = roof - 0.105, end = style === 'sedan' ? zD - 0.66 : kind === 'pickup' ? zD - 0.14 : zD - 0.36, hi = style === 'sedan' ? zC - 0.02 : kind === 'pickup' ? zC - 0.06 : zC + 0.06;
    const glass: P[] = [[zA + 0.34, y0(zA + 0.34)], [zA + 0.62, (y0(0) + top) / 2 + 0.05], [zB + 0.16, top - 0.015], [0.3, top + 0.012], [hi, top - 0.03], [end, y0(end) + 0.10], [end - 0.06, y0(end)]];
    line([...glass, glass[0]!], 0.034, boxy || kind === 'hatch' ? INK.trim : css(0.17, 0.175, 0.185)); fill(poly(glass, 0.04), INK.glass, DATA.glass);
    // Head restraints behind the glass.
    for (const p of sh.pillars) fill(rect(p - 0.02, y0(p) - 0.02, 0.15, top - y0(p) - 0.1, 0.05), css(0.028, 0.03, 0.034), DATA.glass);
    for (const p of sh.pillars) line([[p, y0(p)], [p - 0.05, top]], p === sh.pillars[0] ? 0.10 : 0.05, INK.trim);
    const [p0, p1] = sh.pillars as [number, number], rear = kind === 'pickup' ? p1 + 0.3 : sh.axles[1] - sh.wheel - 0.10;
    line([[zA + 0.40, y0(zA + 0.4)], [zA + 0.24, 0.72], [zA + 0.27, sill + 0.02]], 0.009, INK.gap, DATA.paint, true); line([[p0 - 0.02, y0(p0)], [p0 - 0.03, sill + 0.02]], 0.009, INK.gap); line([[p1 + 0.10, y0(p1)], [p1 + 0.12, 0.88], [rear + 0.02, 0.62], [rear, sill + 0.02]], 0.009, INK.gap, DATA.paint, true);
    line([[-L + 0.62, belt(-L + 0.62) - 0.05], [zA + 0.2, belt(zA) - 0.03]], 0.008, INK.gap); line([[zA + 0.27, sill + 0.03], [rear, sill + 0.03]], 0.008, INK.gap);
    for (const h of [p0 - 0.30, p1 - 0.16]) { fill(rect(h, belt(h) - 0.155, 0.2, 0.05, 0.02), 'rgba(0,0,0,.55)', DATA.paint); fill(rect(h + 0.006, belt(h) - 0.135, 0.19, 0.03, 0.014), style === 'sedan' ? INK.chrome : INK.paint, DATA.paint); }
    if (kind === 'pickup') { line([[p1 + 0.36, 0.5], [p1 + 0.36, belt(1) - 0.02]], 0.016, INK.gap); line([[p1 + 0.36, belt(1) - 0.05], [L - 0.1, belt(2.5) - 0.05]], 0.012, INK.gap); }
    if (kind === 'taxi') { const n = 26, a = -L + 0.95, s2 = (L * 2 - 1.75) / n; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) fill(rect(a + i * s2, 0.66 + j * 0.055, s2, 0.055, 0), INK.trim, DATA.trim); words(-0.28, 0.52, 'TAXI', 0.15, INK.trim, DATA.trim); }
    line([[L - 0.72, 0.92], [L - 0.56, 0.92], [L - 0.56, 0.78], [L - 0.72, 0.78], [L - 0.72, 0.92]], 0.006, INK.gap);
    fill(rect(zA - 0.02, 0.74, 0.07, 0.025), INK.amber, DATA.turn);
  }
  const tailTop = van ? 1.22 : belt(L) - (kind === 'pickup' ? 0.06 : 0.10), tailH = van ? 0.46 : style === 'sedan' ? 0.145 : kind === 'pickup' ? 0.36 : 0.19, headTop = belt(-L) - 0.02;
  if (!van) fill(poly([[L - 0.34, tailTop - 0.02], [L + 0.1, tailTop], [L + 0.1, tailTop - tailH], [L - 0.24, tailTop - tailH + 0.02]], 0.02), INK.red, DATA.lamp);
  fill(poly([[-L - 0.1, headTop], [-L + 0.46, headTop + 0.06], [-L + 0.32, headTop - 0.05], [-L - 0.1, headTop - 0.13]], 0.02), css(0.02, 0.021, 0.024), DATA.glass); line([[-L - 0.1, headTop - 0.02], [-L + 0.4, headTop + 0.035]], 0.016, INK.lens, DATA.lamp);
  line([[-L + 0.30, headTop - 0.13], [-L + 0.2, f + 0.2]], 0.007, INK.gap); line([[L - 0.32, tailTop - tailH - 0.03], [L - 0.24, f + 0.2]], 0.007, INK.gap);

  // Tail and nose views share one mirrored drawing each.
  const mirror = (d: (m: number) => void): void => { for (const m of [-1, 1]) d(m); };
  const m4 = (m: number, pts: P[]): P[] => pts.map(([x, y]) => [x * m, y]);
  view('tail');
  shade(-w, f, 2 * w, 0.45, 'rgba(0,0,0,.45)', 'rgba(0,0,0,0)');
  const valance = van ? 0.50 : 0.42; fill(rect(-w - 0.1, 0, 2 * w + 0.2, valance, 0), INK.trim, DATA.trim);
  if (van) {
    line([[0, valance], [0, roof - 0.1]], 0.016, INK.gap); mirror((m) => { fill(poly(m4(m, [[0.10, 1.40], [0.72, 1.40], [0.68, 2.06], [0.10, 2.06]]), 0.06), INK.glass, DATA.glass); line(m4(m, [[0.82, valance], [0.82, 2.2], [0.75, 2.34], [0, 2.34]]), 0.010, INK.gap); fill(rect(m * 0.905 - 0.065, 0.78, 0.13, 0.52, 0.02), INK.red, DATA.dimLamp); fill(rect(m * 0.905 - 0.05, 0.92, 0.1, 0.22, 0.015), INK.red, DATA.lamp); fill(rect(m * 0.905 - 0.05, 1.155, 0.1, 0.12, 0.015), INK.amber, DATA.turn); for (const h of [0.8, 1.6, 2.1]) fill(rect(m * 0.84 - 0.03, h, 0.06, 0.07), INK.trim, DATA.trim); });
    fill(rect(-0.10, 1.02, 0.15, 0.05), INK.trim, DATA.trim); plate(0.39, 0.722, number, 0.54); fill(rect(-0.18, 2.38, 0.36, 0.035), INK.red, DATA.lamp);
  } else {
    const wide = style === 'sedan' ? 0.42 : kind === 'suv' ? 0.36 : kind === 'pickup' ? 0.2 : 0.32, x1 = w + 0.1;
    mirror((m) => {
      const out: P[] = [[w - wide, tailTop - 0.015], [x1, tailTop + 0.005], [x1, tailTop - tailH - 0.01], [w - wide + 0.10, tailTop - tailH + 0.015]];
      fill(poly(m4(m, out), 0.022), css(0.05, 0.004, 0.005), DATA.glass);
      const y = tailTop - 0.035; line(m4(m, [[w - wide + 0.05, y], [w - 0.03, y + 0.004], [w - 0.02, tailTop - tailH + 0.035], [w - wide + 0.15, tailTop - tailH + 0.035]]), 0.026, INK.red, DATA.lamp);
      fill(poly(m4(m, [[w - wide + 0.14, y - 0.03], [w - 0.07, y - 0.027], [w - 0.07, tailTop - tailH + 0.062], [w - wide + 0.19, tailTop - tailH + 0.062]]), 0.008), INK.amber, DATA.turn);
      line(m4(m, [[w - wide - 0.02, tailTop + 0.06], [w - wide - 0.02, tailTop - tailH - 0.06], [w - wide + 0.05, 0.60]]), 0.009, INK.gap);
      fill(rect(m * (w - 0.24) - 0.09, 0.475, 0.18, 0.028), INK.red, DATA.dimLamp);
      
    });
    if (kind === 'wagon') line([[-w + wide, tailTop - 0.05], [w - wide, tailTop - 0.05]], 0.014, INK.red, DATA.lamp);
    if (kind === 'pickup') { fill(rect(-0.16, 1.06, 0.32, 0.07, 0.02), INK.trim, DATA.trim); line([[-w + wide - 0.02, 0.62], [-w + wide - 0.02, 1.2], [w - wide + 0.02, 1.2], [w - wide + 0.02, 0.62]], 0.012, INK.gap); words(0, 0.92, 'HARROW', 0.13, css(0.35, 0.35, 0.36), DATA.paint, { wide: 0.9 }); }
    if (style === 'sedan') fill(rect(-w + wide - 0.03, tailTop - 0.045, 2 * (w - wide) + 0.06, 0.018, 0.008), INK.chrome, DATA.trim);
    if (kind === 'suv') { fill(rect(-w + wide, tailTop - 0.075, 2 * (w - wide), 0.05, 0.01), css(0.05, 0.004, 0.005), DATA.glass); line([[-w + wide, tailTop - 0.05], [w - wide, tailTop - 0.05]], 0.016, INK.red, DATA.lamp); }
    const py = style === 'sedan' ? tailTop - tailH - 0.09 : kind === 'pickup' ? 0.62 : tailTop - tailH - 0.12;
    shade(-0.40, py - 0.03, 0.80, 0.19, 'rgba(0,0,0,.18)', 'rgba(0,0,0,.6)'); plate(0, py + 0.056, number);
    line([[-w + 0.05, 0.60], [w - 0.05, 0.60]], 0.010, INK.gap); line([[-w + wide - 0.02, tailTop + 0.06], [w - wide + 0.02, tailTop + 0.06]], 0.008, INK.gap);
    // Rear glass, wiper and high brake lamp.
    const gb = belt(zD) + 0.035, gt = roof - 0.10, bw = w * 0.76, tw = w * sh.roofWidth * 0.93;
    fill(poly([[-bw, gb], [bw, gb], [tw, gt], [-tw, gt]], 0.06), INK.glass, DATA.glass); for (const x of [-0.42, 0.42]) fill(rect(x - 0.13, gb, 0.26, (gt - gb) * 0.5, 0.06), css(0.028, 0.03, 0.034), DATA.glass);
    if (style !== 'sedan' && kind !== 'pickup') line([[0.02, gb + 0.02], [0.42, gb + 0.07]], 0.016, INK.trim);
    fill(rect(-0.15, gt - 0.035, 0.3, 0.018, 0.006), INK.red, DATA.lamp);
  }

  view('nose');
  shade(-w, f, 2 * w, 0.4, 'rgba(0,0,0,.45)', 'rgba(0,0,0,0)');
  fill(rect(-w - 0.1, 0, 2 * w + 0.2, f + 0.09, 0), INK.trim, DATA.trim);
  mirror((m) => {
    fill(poly(m4(m, [[w - 0.50, headTop - 0.035], [w + 0.1, headTop + 0.055], [w + 0.1, headTop - 0.115], [w - 0.44, headTop - 0.13]]), 0.02), css(0.02, 0.021, 0.024), DATA.glass);
    for (const x of [0.36, 0.20]) { fill(rect(m * (w - x) - 0.045, headTop - 0.105, 0.09, 0.075, 0.034), INK.lens, DATA.lamp); }
    line(m4(m, [[w - 0.46, headTop - 0.045], [w - 0.06, headTop + 0.03]]), 0.013, INK.lens, DATA.lamp); fill(rect(m * (w - 0.05) - 0.03, headTop - 0.09, 0.06, 0.07), INK.amber, DATA.turn);
    fill(poly(m4(m, [[w - 0.38, f + 0.17], [w - 0.08, f + 0.20], [w - 0.10, f + 0.31], [w - 0.34, f + 0.27]]), 0.02), INK.trim, DATA.trim);
  });
  const gw = w - 0.52, gy = headTop - 0.145; fill(poly([[-gw, gy + 0.10], [gw, gy + 0.10], [gw - 0.05, gy - (boxy ? 0.16 : 0.09)], [-gw + 0.05, gy - (boxy ? 0.16 : 0.09)]], 0.025), INK.trim, DATA.trim);
  for (let i = 0; i < 4; i++) line([[-gw + 0.05, gy + 0.075 - i * 0.034], [gw - 0.05, gy + 0.075 - i * 0.034]], 0.007, css(0.12, 0.125, 0.13)); line([[-gw, gy + 0.108], [gw, gy + 0.108]], 0.014, INK.chrome);
  fill(poly([[-0.52, f + 0.27], [0.52, f + 0.27], [0.6, f + 0.11], [-0.6, f + 0.11]], 0.03), INK.trim, DATA.trim); plate(0, f + 0.265, number);
  const sb = belt(zA) + 0.01, st = roof - 0.09, sw = w * (van ? 0.88 : 0.80), tw2 = w * sh.roofWidth * (van ? 1 : 0.95);
  fill(poly([[-sw, sb], [sw, sb], [tw2, st], [-tw2, st]], 0.06), INK.glass, DATA.glass); fill(rect(-sw, sb - 0.02, sw * 2, 0.06, 0.01), INK.trim, DATA.trim);
  for (const x of [-0.5, 0.12]) line([[x, sb + 0.03], [x + 0.5, sb + 0.07]], 0.014, INK.trim);

  return done(new THREE.Vector4(sh.axles[0], sh.axles[1], sh.wheel, sh.half), van ? [-0.85, 2.8, 1.35, 2.1] : kind === 'taxi' ? [-0.75, 0.2, 0.42, 0.62] : undefined);
}

/** Detailed wheel around its own centre, axle on X, outer face towards side. */
export function wheel(o: Soup, x: number, y: number, z: number, r: number, w: number, n: number, side: number, spokes = 0): void {
  const ring = (x0: number, r0: number, x1: number, r1: number, s: Skin): void => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, P = (xx: number, rr: number, t: number): number[] => [x + xx * side, y + Math.cos(t) * rr, z + Math.sin(t) * rr];
      const q = [P(x0, r0, a), P(x1, r1, a), P(x1, r1, b), P(x0, r0, b)];
      if (side > 0) o.back(q[0]!, q[1]!, q[2]!, q[3]!, s); else o.quad(q[0]!, q[1]!, q[2]!, q[3]!, s);
    }
  };
  const h = w / 2, rim = r * 0.68;
  ring(-h, r * 0.72, -h * 0.85, r * 0.965, S.tyre); ring(-h * 0.85, r * 0.965, -h * 0.55, r, S.tyre); ring(-h * 0.55, r, h * 0.55, r, S.tyre); ring(h * 0.55, r, h * 0.85, r * 0.965, S.tyre); ring(h * 0.85, r * 0.965, h, r * 0.74, S.tyre); ring(h, r * 0.74, h * 0.9, rim, S.tyre);
  if (!spokes) { ring(h * 0.9, rim, h * 0.75, 0, S.rim); return; }
  ring(h * 0.92, rim, h * 0.80, rim * 0.9, S.rim); ring(h * 0.80, rim * 0.9, h * 0.1, rim * 0.86, S.rim); ring(h * 0.1, rim * 0.86, h * 0.1, 0, S.dark); ring(h * 0.72, rim * 0.2, h * 0.78, 0, S.rim);
  for (let i = 0; i < spokes; i++) {
    const t = (i / spokes) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), P = (rr: number, off: number, xx: number): number[] => [x + xx * side, y + c * rr - s * off, z + s * rr + c * off];
    const f0 = h * 0.74, f1 = h * 0.82, a = P(rim * 0.12, -0.028, f0), b = P(rim * 0.12, 0.028, f0), d = P(rim * 0.9, -0.018, f1), e = P(rim * 0.9, 0.018, f1), a2 = P(rim * 0.12, -0.034, h * 0.35), b2 = P(rim * 0.12, 0.034, h * 0.35), d2 = P(rim * 0.9, -0.024, h * 0.4), e2 = P(rim * 0.9, 0.024, h * 0.4);
    const Q = (p: number[], q: number[], u: number[], v: number[]): void => side > 0 ? o.quad(p, q, u, v, S.rim) : o.quad(p, v, u, q, S.rim);
    Q(a, d, e, b); Q(a2, d2, d, a); Q(b, e, e2, b2);
  }
}

const wheelGeometry = (r: number, side: number, spokes = 10): THREE.BufferGeometry => { const o = new Soup(); wheel(o, 0, 0, 0, r, 0.21, 28, side, spokes); return o.build(0.5); };

export const loftCar = {
  traffic: (kind: Exclude<VehicleKind, HeavyKind>, detail: 0 | 1 | 2): THREE.BufferGeometry => loft(SHAPES[kind], detail, kind === 'van', kind === 'taxi'),
  /** Unit-radius wheel with its outer face towards +X. */
  wheel: (spokes = 10): THREE.BufferGeometry => finish(wheelGeometry(1 / 3, 1, spokes).scale(1, 3, 3), 3),
  finish,
  /** Stand-in coupe used only when hero.glb is missing. */
  hero(): { body: THREE.Mesh; wheels: THREE.Mesh[]; brake: THREE.MeshStandardMaterial } {
    const g = loft(COUPE, 0).translate(0, 0, 0.1), c = g.getAttribute('color'), m = g.getAttribute('aMat'), part = g.getAttribute('aPart');
    for (let i = 0; i < c.count; i++) if (part.getX(i) === 1) c.setXYZ(i, ...GLASS); else if (m.getZ(i) > 0.5) c.setXYZ(i, 0.05, 0.09, 0.14);
    const body = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.06 })); body.castShadow = true;
    const brake = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: new THREE.Color(1, 0.02, 0.01) });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.05), brake); bar.position.set(0, 0.88, 2.46); body.add(bar);
    const wheels = M4.wheels.map((w, i) => { const q = new THREE.Mesh(wheelGeometry(w.radius, i % 2 ? 1 : -1), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 })); q.castShadow = true; return q; });
    return { body, wheels, brake };
  },
};
