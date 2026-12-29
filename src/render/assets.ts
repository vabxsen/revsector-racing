import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import manifest from '../generated/manifest.json';

const files = manifest as Record<string, string>;
/** Names of assets replaced by built-in substitutes this session. */
export const fallbacks = new Set<string>();
const url = (name: string): string | undefined => files[name] && `${import.meta.env.BASE_URL}assets/${files[name]}`;

async function attempt<T>(name: string, load: (u: string) => Promise<T>): Promise<T | null> {
  const u = url(name);
  if (u) try { return await load(u); } catch (e) { console.info(`RevSector: using the built-in substitute for ${name}.`, e instanceof Error ? e.message : ''); }
  fallbacks.add(name);
  return null;
}

export const loadModel = (name: string): Promise<GLTF | null> => attempt(name, (u) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(u));
export const loadHdr = (name: string): Promise<THREE.DataTexture | null> => attempt(name, async (u) => { const t = await new HDRLoader().loadAsync(u); t.mapping = THREE.EquirectangularReflectionMapping; return t; });

/** Cloud shapes for the sky: shading in the upper half, cover in the lower one. */
export const loadClouds = (): Promise<THREE.Texture | null> => attempt('clouds', async (u) => { const t = await new THREE.TextureLoader().loadAsync(u); t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; });

export async function loadSurface(prefix: string, make: () => SurfaceMaps): Promise<SurfaceMaps> {
  const loader = new THREE.TextureLoader();
  const [map, normalMap, roughnessMap] = await Promise.all(['diffuse', 'nor_gl', 'rough'].map((m) => attempt(`${prefix}-${m}`, (u) => loader.loadAsync(u))));
  if (!map || !normalMap || !roughnessMap) return make();
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap, roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; }
  return { map, normalMap, roughnessMap };
}
export interface SurfaceMaps { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; }

/** Tileable value-noise surface, used when the scanned textures are unavailable. */
export function makeSurface(base: [number, number, number], grain: number, seed: number): SurfaceMaps {
  const n = 256, h = new Float32Array(n * n);
  const rnd = (x: number, y: number, k: number): number => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7 + seed) * 43758.5453; return v - Math.floor(v); };
  for (const [cell, amp] of [[4, 0.4], [16, 0.25], [64, 0.2], [256, grain]] as const) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * cell, fy = (y / n) * cell, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    const a = rnd(ix, iy, cell), b = rnd((ix + 1) % cell, iy, cell), c = rnd(ix, (iy + 1) % cell, cell), d = rnd((ix + 1) % cell, (iy + 1) % cell, cell);
    h[y * n + x]! += amp * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
  }
  const tex = (fn: (i: number, x: number, y: number) => [number, number, number], srgb = false): THREE.DataTexture => {
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, c = fn(i, x, y); data.set([c[0], c[1], c[2], 255], i * 4); }
    const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  return {
    map: tex((i) => base.map((b) => b * (0.72 + 0.5 * h[i]!)) as [number, number, number], true),
    roughnessMap: tex((i) => { const v = 175 + 60 * h[i]!; return [v, v, v]; }),
    normalMap: tex((_i, x, y) => {
      const dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!, dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
      const l = Math.hypot(dx * 2, dy * 2, 1); return [128 - (dx * 254) / l, 128 - (dy * 254) / l, 128 + 127 / l];
    }),
  };
}
