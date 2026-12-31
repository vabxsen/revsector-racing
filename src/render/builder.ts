import * as THREE from 'three';
import { newPose, sampleRoad, wrapS } from '../sim/road';

const p = newPose();
export type Profile = readonly (readonly [d: number, h: number])[];

/** Collects geometry described in road coordinates: lateral d, height h, distance s. */
export class RoadBuilder {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = [];
  private road: number[] = []; private head: number[] = []; private col: number[] = []; private mat: number[] = [];
  private idx: number[] = [];
  constructor(readonly full = true) {}
  get empty(): boolean { return this.idx.length === 0; }

  /** normal is given in road axes (right, up, forward). */
  vertex(s: number, d: number, h: number, nd: number, nh: number, ns: number, u: number, v: number, c?: THREE.Color, rough = 0.8, metal = 0, emit = 0): number {
    sampleRoad(s, d, p);
    this.pos.push(p.x + p.ux * h, p.y + p.uy * h, p.z + p.uz * h);
    this.nor.push(p.rx * nd + p.ux * nh + p.fx * ns, p.uy * nh + p.fy * ns, p.rz * nd + p.uz * nh + p.fz * ns);
    this.uv.push(u, v); this.road.push(d, h, s);
    this.head.push(Math.sin(p.heading), Math.cos(p.heading));
    if (this.full) { this.col.push(c?.r ?? 1, c?.g ?? 1, c?.b ?? 1); this.mat.push(rough, metal, emit); }
    return this.pos.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }

  /** Sweeps an open profile along the road. Points run so that the visible side is on their left when looking forward. */
  sweep(shape: Profile | ((s: number) => Profile), s0: number, s1: number, step: number, tile = 4, c?: THREE.Color, rough = 0.8, metal = 0, emit = 0, smooth = false): void {
    const rows = Math.max(1, Math.round((s1 - s0) / step));
    let run = 0;
    const at = typeof shape === 'function' ? shape : (): Profile => shape;
    const profile = at((s0 + s1) / 2);
    const norms = profile.slice(1).map((b, i) => { const a = profile[i]!; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as const; });
    for (let k = 0; k + 1 < profile.length; k++) {
      const a = profile[k]!, b = profile[k + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = norms[k]!, na = smooth && k > 0 ? avg(norms[k - 1]!, n) : n, nb = smooth && k + 1 < norms.length ? avg(n, norms[k + 1]!) : n;
      let last = -1;
      for (let r = 0; r <= rows; r++) {
        const s = s0 + ((s1 - s0) * r) / rows, v = (s - s0) / tile, here = at(s), pa = here[k]!, pb = here[k + 1]!;
        const i = this.vertex(s, pa[0], pa[1], na[0], na[1], 0, run / tile, v, c, rough, metal, emit);
        this.vertex(s, pb[0], pb[1], nb[0], nb[1], 0, (run + len) / tile, v, c, rough, metal, emit);
        if (last >= 0) this.quad(last, last + 1, i + 1, i);
        last = i;
      }
      run += len;
    }
  }

  /** Axis-aligned box in road space, centred on (s, d) with its base at h. */
  box(s: number, d: number, h: number, ls: number, ld: number, lh: number, c: THREE.Color, rough = 0.7, metal = 0, emit = 0, bottom = true): void {
    const x = ld / 2, z = ls / 2;
    const face = (n: [number, number, number], q: [number, number, number][]): void => {
      const i = q.map(([dd, hh, ss]) => this.vertex(s + ss, d + dd, h + hh, n[0], n[1], n[2], (n[0] ? ss : dd) / 4, (n[1] ? ss : hh) / 4, c, rough, metal, emit));
      this.quad(i[0]!, i[1]!, i[2]!, i[3]!);
    };
    face([0, 1, 0], [[-x, lh, -z], [x, lh, -z], [x, lh, z], [-x, lh, z]]);
    if (bottom) face([0, -1, 0], [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z]]);
    face([1, 0, 0], [[x, 0, -z], [x, 0, z], [x, lh, z], [x, lh, -z]]);
    face([-1, 0, 0], [[-x, 0, z], [-x, 0, -z], [-x, lh, -z], [-x, lh, z]]);
    face([0, 0, 1], [[x, 0, z], [-x, 0, z], [-x, lh, z], [x, lh, z]]);
    face([0, 0, -1], [[-x, 0, -z], [x, 0, -z], [x, lh, -z], [-x, lh, -z]]);
  }

  /** Straight tube between two road-space points. */
  tube(a: [s: number, d: number, h: number], b: [s: number, d: number, h: number], r0: number, r1: number, sides: number, c: THREE.Color, rough = 0.45, metal = 0.8): void {
    const dir = new THREE.Vector3(b[1] - a[1], b[2] - a[2], b[0] - a[0]).normalize();
    const u = new THREE.Vector3(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize(), w = dir.clone().cross(u);
    let first = -1;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, x = u.x * Math.cos(t) + w.x * Math.sin(t), y = u.y * Math.cos(t) + w.y * Math.sin(t), z = u.z * Math.cos(t) + w.z * Math.sin(t);
      const k = this.vertex(a[0] + z * r0, a[1] + x * r0, a[2] + y * r0, x, y, z, 0, 0, c, rough + 2, metal); // Roughness above 2 marks a thin round thing, see patchRoad.
      this.vertex(b[0] + z * r1, b[1] + x * r1, b[2] + y * r1, x, y, z, 0, 0, c, rough + 2, metal);
      if (i) this.quad(first, k, k + 1, first + 1);
      first = k;
    }
  }

  /** Winds every triangle to agree with its vertex normals, so nothing is ever inside out. */
  private orient(): void {
    const { idx, pos: P, nor: N } = this;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const dot = (uy * vz - uz * vy) * (N[a]! + N[b]! + N[c]!) + (uz * vx - ux * vz) * (N[a + 1]! + N[b + 1]! + N[c + 1]!) + (ux * vy - uy * vx) * (N[a + 2]! + N[b + 2]! + N[c + 2]!);
      if (dot < 0) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
    }
  }

  build(): THREE.BufferGeometry {
    this.orient();
    const g = new THREE.BufferGeometry();
    const set = (n: string, a: number[], k: number): void => { g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); };
    set('position', this.pos, 3); set('normal', this.nor, 3); set('uv', this.uv, 2); set('aRoad', this.road, 3); set('aHead', this.head, 2);
    if (this.full) { set('color', this.col, 3); set('aMat', this.mat, 3); }
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}
const avg = (a: readonly [number, number], b: readonly [number, number]): [number, number] => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** World matrix for an object standing in road space. */
export function roadMatrix(s: number, d: number, h: number, yaw = 0, scale?: THREE.Vector3, out = new THREE.Matrix4()): THREE.Matrix4 {
  sampleRoad(wrapS(s), d, p);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.heading + yaw);
  return out.compose(new THREE.Vector3(p.x, p.y + h, p.z), q, scale ?? new THREE.Vector3(1, 1, 1));
}
