import { EDGE, LANE_CENTERS, LANE_WIDTH, LENGTH, deltaS, sampleRoad, wrapS } from '../../seed/route.mjs';
import type { RoadPose } from '../../seed/route.mjs';

export { EDGE, LANE_CENTERS, LANE_WIDTH, LENGTH, deltaS, sampleRoad, wrapS };
export type { RoadPose };

export const newPose = (): RoadPose => sampleRoad(0);

export interface Projection { s: number; d: number; }
const p = newPose();

/** Projects a world point on the centreline, starting near a known distance. */
export function project(x: number, z: number, hint: number, out: Projection): Projection {
  let s = hint;
  for (let i = 0; i < 5; i++) {
    sampleRoad(s, 0, p);
    const horizontal = Math.hypot(p.fx, p.fz);
    const along = ((x - p.x) * p.fx + (z - p.z) * p.fz) / horizontal;
    const lateral = (x - p.x) * p.rx + (z - p.z) * p.rz;
    s += along / Math.max(0.2, 1 - lateral * p.curvature);
    if (Math.abs(along) < 1e-4) break;
  }
  s = wrapS(s);
  sampleRoad(s, 0, p);
  out.s = s;
  out.d = (x - p.x) * p.rx + (z - p.z) * p.rz;
  return out;
}

/** Wide search for use after recovery or a teleport. */
export function projectAnywhere(x: number, z: number, out: Projection): Projection {
  let best = 0, bestD = Infinity;
  for (let s = 0; s < LENGTH; s += 20) {
    sampleRoad(s, 0, p);
    const d = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d < bestD) { bestD = d; best = s; }
  }
  return project(x, z, best, out);
}

export const laneOf = (d: number): number => {
  const i = Math.round(d / LANE_WIDTH + 1.5);
  return i < 0 ? 0 : i > 3 ? 3 : i;
};

const hash = (n: number): number => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const wave = (t: number): number => { const i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f); return hash(i) + (hash(i + 1) - hash(i)) * k - 0.5; };
/** Small unevenness of the asphalt in metres. The springs feel it; the road itself is drawn smooth. */
export const bump = (x: number, z: number): number => wave(z * 0.37 + x * 0.21) * 0.0062 + wave(z * 0.093 - x * 0.05 + 40) * 0.009 + wave(z * 1.9 + x * 1.3 + 90) * 0.0016;
