import RAPIER from '@dimforge/rapier3d-compat';
import { EDGE, LENGTH, sampleRoad, newPose } from './road';

export { RAPIER };
export const G = { road: 1, wall: 2, player: 4, traffic: 8 } as const;
export const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;
/** Suspension rays only ever see drivable surfaces. */
export const RAY_GROUPS = groups(0x8000, G.road);

const STEP = 2;
export const WALL_HEIGHT = 1.05;

export interface PhysicsWorld { world: RAPIER.World; events: RAPIER.EventQueue; road: RAPIER.Collider; }

let ready: Promise<void> | undefined;
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

function base(): { world: RAPIER.World; events: RAPIER.EventQueue } {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  return { world, events: new RAPIER.EventQueue(true) };
}

/** Closed expressway: one welded drivable mesh and one mesh per edge barrier. */
export function createRoadWorld(): PhysicsWorld {
  const { world, events } = base();
  const n = LENGTH / STEP;
  const p = newPose();
  const cols = [-EDGE - 0.4, 0, EDGE + 0.4];
  const verts = new Float32Array(n * 9);
  const left = new Float32Array(n * 6), right = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    cols.forEach((d, c) => { sampleRoad(i * STEP, d, p); verts.set([p.x, p.y, p.z], (i * 3 + c) * 3); });
    sampleRoad(i * STEP, -EDGE, p); left.set([p.x, p.y - 0.3, p.z, p.x, p.y + WALL_HEIGHT, p.z], i * 6);
    sampleRoad(i * STEP, EDGE, p); right.set([p.x, p.y - 0.3, p.z, p.x, p.y + WALL_HEIGHT, p.z], i * 6);
  }
  const idx = new Uint32Array(n * 12), li = new Uint32Array(n * 6), ri = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let c = 0; c < 2; c++) {
      const a = i * 3 + c, b = a + 1, e = j * 3 + c, f = e + 1;
      idx.set([a, b, f, a, f, e], (i * 2 + c) * 6);
    }
    // Wound so both barriers face the carriageway.
    li.set([i * 2, j * 2, j * 2 + 1, i * 2, j * 2 + 1, i * 2 + 1], i * 6);
    ri.set([i * 2, j * 2 + 1, j * 2, i * 2, i * 2 + 1, j * 2 + 1], i * 6);
  }
  const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES;
  const road = world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx, flags)
    .setFriction(0.5).setCollisionGroups(groups(G.road, 0xffff)));
  // Rays can slip through a shared edge by float rounding. A ray-only underlay 1 mm lower,
  // with its seams between those of the main mesh, closes every such crack.
  const uv = new Float32Array(n * 6), ui = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    [-EDGE - 0.4, EDGE + 0.4].forEach((d, c) => { sampleRoad((i + 0.5) * STEP, d, p); uv.set([p.x, p.y - 0.001, p.z], (i * 2 + c) * 3); });
    const j = (i + 1) % n;
    ui.set([i * 2, i * 2 + 1, j * 2 + 1, i * 2, j * 2 + 1, j * 2], i * 6);
  }
  world.createCollider(RAPIER.ColliderDesc.trimesh(uv, ui).setCollisionGroups(groups(G.road, 0x8000)));
  for (const [v, k] of [[left, li], [right, ri]] as const) {
    world.createCollider(RAPIER.ColliderDesc.trimesh(v, k, flags)
      .setFriction(0.12).setRestitution(0.05).setCollisionGroups(groups(G.wall, G.player | G.traffic)));
  }
  world.step(events); // Builds the query index, so the first real tick already finds the road.
  return { world, events, road };
}

/** Flat dry strip for calibration. Forward is -Z. */
export function createStripWorld(): PhysicsWorld {
  const { world, events } = base();
  const road = world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 6000)
    .setTranslation(0, -0.5, 0).setFriction(0.5).setCollisionGroups(groups(G.road, 0xffff)));
  return { world, events, road };
}
