export interface Vec3 { x: number; y: number; z: number; }
export interface Quat { x: number; y: number; z: number; w: number; }

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (t: number): number => { const x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
export const approach = (v: number, target: number, step: number): number =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);

/** Piecewise linear lookup, clamped at both ends. */
export function curve(points: readonly (readonly [number, number])[], x: number): number {
  const first = points[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const b = points[i]!;
    if (x <= b[0]) { const a = points[i - 1]!; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); }
  }
  return points[points.length - 1]![1];
}

/** Rotates v by q into out. */
export function rotate(q: Quat, v: Vec3, out: Vec3): Vec3 {
  const { x, y, z } = v;
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  out.x = x + q.w * tx + q.y * tz - q.z * ty;
  out.y = y + q.w * ty + q.z * tx - q.x * tz;
  out.z = z + q.w * tz + q.x * ty - q.y * tx;
  return out;
}

/** Quaternion whose local axes are right (+X), up (+Y) and -forward (+Z). */
export function basisQuat(rx: number, ry: number, rz: number, ux: number, uy: number, uz: number, fx: number, fy: number, fz: number, out: Quat): Quat {
  const m00 = rx, m10 = ry, m20 = rz, m01 = ux, m11 = uy, m21 = uz, m02 = -fx, m12 = -fy, m22 = -fz;
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    out.w = 0.25 / s; out.x = (m21 - m12) * s; out.y = (m02 - m20) * s; out.z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    out.w = (m21 - m12) / s; out.x = 0.25 * s; out.y = (m01 + m10) / s; out.z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    out.w = (m02 - m20) / s; out.x = (m01 + m10) / s; out.y = 0.25 * s; out.z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    out.w = (m10 - m01) / s; out.x = (m02 + m20) / s; out.y = (m12 + m21) / s; out.z = 0.25 * s;
  }
  return out;
}

/** a * rotation of angle about +Y, written to out. */
export function yawed(a: Quat, angle: number, out: Quat): Quat {
  const s = Math.sin(angle / 2), c = Math.cos(angle / 2);
  const { x, y, z, w } = a;
  out.x = x * c - z * s; out.y = w * s + y * c; out.z = z * c + x * s; out.w = w * c - y * s;
  return out;
}

export function nlerp(a: Quat, b: Quat, t: number, out: Quat): Quat {
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const x = a.x + (sign * b.x - a.x) * t, y = a.y + (sign * b.y - a.y) * t;
  const z = a.z + (sign * b.z - a.z) * t, w = a.w + (sign * b.w - a.w) * t;
  const n = 1 / Math.hypot(x, y, z, w);
  out.x = x * n; out.y = y * n; out.z = z * n; out.w = w * n;
  return out;
}

/** Seeded generator (mulberry32). */
export class Rng {
  private a: number;
  constructor(seed: number) { this.a = seed >>> 0; }
  reseed(seed: number): void { this.a = seed >>> 0; }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) | 0;
    let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
}

export interface Footprint { x: number; z: number; /** forward */ fx: number; fz: number; front: number; back: number; half: number; }

const pa = new Float64Array(8), pb = new Float64Array(8);
function corners(f: Footprint, out: Float64Array): void {
  const rx = -f.fz, rz = f.fx;
  let k = 0;
  for (const [l, w] of [[f.front, -f.half], [f.front, f.half], [-f.back, f.half], [-f.back, -f.half]] as const) {
    out[k++] = f.x + f.fx * l + rx * w; out[k++] = f.z + f.fz * l + rz * w;
  }
}
function inside(px: number, pz: number, f: Footprint): boolean {
  const dx = px - f.x, dz = pz - f.z;
  const l = dx * f.fx + dz * f.fz, w = dx * -f.fz + dz * f.fx;
  return l <= f.front && l >= -f.back && Math.abs(w) <= f.half;
}
function pointSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax, vz = bz - az;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz), 0, 1);
  return Math.hypot(px - ax - t * vx, pz - az - t * vz);
}
/** Plan-view distance between two oriented rectangles. Zero when they overlap. */
export function footprintGap(a: Footprint, b: Footprint): number {
  corners(a, pa); corners(b, pb);
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const ax = pa[i * 2]!, az = pa[i * 2 + 1]!, bx = pb[i * 2]!, bz = pb[i * 2 + 1]!;
    if (inside(ax, az, b) || inside(bx, bz, a)) return 0;
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      best = Math.min(best,
        pointSegment(ax, az, pb[j * 2]!, pb[j * 2 + 1]!, pb[k * 2]!, pb[k * 2 + 1]!),
        pointSegment(bx, bz, pa[j * 2]!, pa[j * 2 + 1]!, pa[k * 2]!, pa[k * 2 + 1]!));
    }
  }
  return best;
}
