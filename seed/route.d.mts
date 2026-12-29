export interface RoadPose {
  x: number; y: number; z: number;
  fx: number; fy: number; fz: number;
  rx: number; ry: number; rz: number;
  ux: number; uy: number; uz: number;
  heading: number; curvature: number; grade: number;
}
export const LENGTH: number;
export const LANE_WIDTH: number;
export const LANE_CENTERS: readonly number[];
export const SHOULDER: number;
export const EDGE: number;
export const closureError: number;
export function wrapS(s: number): number;
export function deltaS(a: number, b: number): number;
export function sampleRoad(s: number, d?: number, out?: Partial<RoadPose>): RoadPose;
