import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CARS } from '../config/cars';
import type { CarSpec } from '../config/cars';
import { LOOK } from '../config/graphics';
import { setFlow } from './speed';
import { clamp } from '../sim/math';
import type { CarPose } from '../sim/player';
import { patchRoad, shared } from './glsl';
import { loftCar } from './carShapes';
import { SHIFTS, STOCK } from '../config/looks';
import type { Finish, Look, WheelStyle } from '../config/looks';
import { buildRim } from './rims';

const WHEELS = ['FL', 'FR', 'RL', 'RR'] as const;
/** Kept as separate meshes because the game animates or tunes them. */
const KEEP = new Set(['Paint', 'Glass', 'Lenses', 'TailLights', 'FrontLED']);

/** Metal flake under the lacquer, fading out with distance, and a second colour that comes in as the paint turns away. */
const PAINT_FLAKE = `
      { vec3 fp=vObj*520.; float fd=length(vViewPosition); float ff=clamp(1.-fd/9.,0.,1.); vec3 cell=floor(fp); vec2 fc=cell.xz+cell.y*vec2(37.,91.);
        vec3 flake=vec3(vrHash(fc),vrHash(fc+17.),vrHash(fc+41.))-.5; normal=normalize(normal+flake*.10*ff*uFlake); }
      { float turn=1.-abs(dot(normal,normalize(vViewPosition))); diffuseColor.rgb=mix(diffuseColor.rgb,uShift.rgb,uShift.a*smoothstep(.2,.92,turn)); }`;
/** Lacquer over the paint. Every finish keeps a trace of clear coat, so changing it never builds a new shader. */
const FINISH: Record<Finish, { metal: number; rough: number; coat: number; coatRough: number; flake: number; env: number }> = {
  metallic: { metal: 0.42, rough: 0.32, coat: 1, coatRough: 0.035, flake: 1, env: 1.45 }, gloss: { metal: 0, rough: 0.36, coat: 1, coatRough: 0.02, flake: 0, env: 1.35 }, satin: { metal: 0.4, rough: 0.44, coat: 0.22, coatRough: 0.42, flake: 0.25, env: 1.25 },
  matte: { metal: 0.02, rough: 0.8, coat: 0.03, coatRough: 0.8, flake: 0, env: 1 }, chrome: { metal: 1, rough: 0.07, coat: 0.3, coatRough: 0.02, flake: 0, env: 1.5 },
  pearl: { metal: 0.25, rough: 0.34, coat: 1, coatRough: 0.03, flake: 0.7, env: 1.4 }, candy: { metal: 0.85, rough: 0.24, coat: 1, coatRough: 0.015, flake: 0.5, env: 1.75 },
};
/** Paint with its own amount of flake. */
function flaky<T extends THREE.MeshStandardMaterial>(m: T): T { const patched = m.onBeforeCompile, amount = { value: 1 }, shift = { value: new THREE.Vector4() }; m.userData.flake = amount; m.userData.shift = shift; m.onBeforeCompile = (sh, x) => { patched.call(m, sh, x); sh.uniforms.uFlake = amount; sh.uniforms.uShift = shift; }; return m; }
let blank: THREE.DataTexture | null = null;
/** Plain white, in place of a texture, so that the shader stays the same. */
const white = (): THREE.DataTexture => { if (!blank) { blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.colorSpace = THREE.SRGBColorSpace; blank.needsUpdate = true; } return blank; };

export interface HeroCar {
  root: THREE.Group;
  /** Applies an interpolated pose. */
  apply(pos: THREE.Vector3, rot: THREE.Quaternion, pose: CarPose, prev: CarPose, alpha: number, speed: number, /** Extra turn of the front left wheel, for the menu ring. */ roll?: number): void;
  setLights(braking: boolean, reversing: boolean, dt: number): void;
  setHeadlights(power: number): void;
  setInterior(cockpit: boolean): void;
  /** Paint, wheels, glass and plate. */
  setLook(look: Look): void;
  /** Parts this model really has, so the menu offers nothing that would do nothing. */
  parts: { caliper: boolean; clear: boolean };
  stats: { triangles: number; draws: number };
  fallback: boolean;
}

/** Float copy in the parent's space, so quantised parts can be merged. */
function baked(mesh: THREE.Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), src = mesh.geometry;
  for (const n of ['position', 'normal', 'uv']) {
    const a = src.getAttribute(n) as THREE.BufferAttribute | undefined, count = src.getAttribute('position').count, k = n === 'uv' ? 2 : 3, out = new Float32Array(count * k);
    if (a) for (let i = 0; i < count; i++) for (let c = 0; c < k; c++) out[i * k + c] = a.getComponent(i, c);
    g.setAttribute(n, new THREE.BufferAttribute(out, k));
  }
  g.setIndex(src.index!.clone());
  mesh.updateMatrix(); g.applyMatrix4(mesh.matrix);
  return g;
}

function tune(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const n = m.name;
  const hero = (mat: THREE.MeshStandardMaterial, key: string, extra: object = {}): THREE.MeshStandardMaterial => patchRoad(mat, { key: 'hero-' + key, space: 'hero', ...extra }, { on: true });
  if (n === 'BodyPaint') {
    // Two-layer metallic paint: flake under a clear lacquer, keeping the original livery texture.
    const p = new THREE.MeshPhysicalMaterial({ name: n, map: m.map, color: new THREE.Color(0.86, 0.87, 0.90), metalness: 0.42, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.45, side: THREE.DoubleSide });
    return flaky(hero(p, 'paint', { clearcoat: true, pars: 'varying vec3 vObj; uniform float uFlake; uniform vec4 uShift;', vertexPars: 'varying vec3 vObj;', vertex: 'vObj=position;', normal: PAINT_FLAKE }));
  }
  if (n === 'Mesheswindows1Mtl') {
    const p = new THREE.MeshPhysicalMaterial({ name: n, color: new THREE.Color(0.006, 0.008, 0.010), metalness: 0, roughness: 0.04, transparent: true, opacity: 0.62, envMapIntensity: 1.25, specularIntensity: 1, depthWrite: false, side: THREE.FrontSide });
    return hero(p, 'glass');
  }
  if (n === 'Meshesheadlight51Mtl') {
    const p = new THREE.MeshPhysicalMaterial({ name: n, color: new THREE.Color(0.01, 0.011, 0.013), roughness: 0.05, transparent: true, opacity: 0.2, envMapIntensity: 1.2, depthWrite: false, side: THREE.FrontSide });
    return hero(p, 'lens');
  }
  const c = m.clone(); c.name = n; c.side = THREE.DoubleSide;
  const set = (r: number, metal: number, color?: [number, number, number]): void => { c.roughness = r; c.metalness = metal; if (color) c.color.setRGB(...color); };
  switch (n) {
    case 'Meshesblack161Mtl': set(0.32, 0, [0.018, 0.019, 0.022]); break;
    case 'Meshespillars1Mtl': set(0.28, 0, [0.008, 0.009, 0.010]); break;
    // Backing plate behind the grille and intakes. Left white it shines through the slats.
    case 'Mesheswhite41Mtl': set(0.9, 0, [0.006, 0.006, 0.007]); break;
    case 'Mesheszx1Mtl': set(0.3, 0.35, [0.74, 0.75, 0.78]); break;
    case 'Mesheschrome51Mtl': set(0.12, 1, [0.75, 0.76, 0.78]); break;
    case 'Meshesm8rim1Mtl': set(0.25, 0.85); break;
    case 'Meshesm8rim0011Mtl': set(0.86, 0); c.color.setRGB(0.55, 0.55, 0.56); break;
    case 'Caliper1Mtl': set(0.34, 0.45, [0.42, 0.26, 0.10]); break;
    case 'Meshesled111Mtl': set(0.3, 0); c.emissive.setRGB(0.80, 0.90, 1); c.emissiveIntensity = 2.4; break;
    case 'BrakeLights': set(0.22, 0, [0.35, 0.006, 0.006]); c.emissive.setRGB(1, 0.018, 0.012); break;
  }
  return hero(c, c.map ? 'mapped' : 'plain');
}

/** Look for the rebuilt cars, whose materials are named by role in tools/prepare-cars.mjs. */
function tuneRole(m: THREE.MeshStandardMaterial, spec: CarSpec): THREE.MeshStandardMaterial {
  const n = m.name, hero = (mat: THREE.MeshStandardMaterial, key: string): THREE.MeshStandardMaterial => patchRoad(mat, { key: 'hero-' + key, space: 'hero' }, { on: true });
  if (n === 'Paint') {
    const p = new THREE.MeshPhysicalMaterial({ name: n, color: new THREE.Color(...(spec.paint ?? [0.4, 0.4, 0.42])), metalness: 0.42, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.45, side: THREE.DoubleSide, aoMap: m.aoMap });
    return flaky(patchRoad(p, { key: 'hero-paint', space: 'hero', clearcoat: true, pars: 'varying vec3 vObj; uniform float uFlake; uniform vec4 uShift;', vertexPars: 'varying vec3 vObj;', vertex: 'vObj=position;', normal: PAINT_FLAKE }, { on: true }));
  }
  if (n === 'Glass') return hero(new THREE.MeshPhysicalMaterial({ name: n, color: new THREE.Color(0.006, 0.008, 0.010), roughness: 0.04, transparent: true, opacity: spec.cockpit ? 0.62 : 0.95, envMapIntensity: 1.25, depthWrite: !spec.cockpit, side: THREE.FrontSide }), 'glass');
  const c = m.clone(); c.name = n; c.side = THREE.DoubleSide;
  switch (n) {
    case 'HeadGlass': c.roughness = 0.06; c.metalness = 0; c.transparent = true; c.depthWrite = false; if (!c.map) { c.color.setRGB(0.02, 0.021, 0.024); c.opacity = 0.25; } break;
    case 'Head': c.transparent = false; c.opacity = 1; c.depthWrite = true; c.color.setRGB(0.6, 0.6, 0.6); c.roughness = 0.2; c.metalness = 0; c.emissive.setRGB(0.85, 0.93, 1); break;
    case 'Tail': c.roughness = 0.2; c.metalness = 0; c.normalMap = null; c.roughnessMap = c.metalnessMap = null; c.transparent = false; c.opacity = 1; c.depthWrite = true; c.emissive.setRGB(1, 0.026, 0.015).multiplyScalar(spec.tail); c.emissiveMap = spec.evenTail ? null : c.map; break;
    case 'Reflector': c.roughness = 0.25; c.metalness = 0; c.normalMap = null; c.roughnessMap = c.metalnessMap = null; c.transparent = false; c.opacity = 1; c.depthWrite = true; break;
    case 'Decal': case 'Decal2': c.roughness = 0.4; c.metalness = 0.2; c.transparent = true; c.depthWrite = false; c.emissive.setRGB(0, 0, 0); break;
    case 'Plastic': c.metalness = 0; c.roughness = c.map ? 0.75 : 0.5; c.metalnessMap = c.roughnessMap = null; break;
    case 'Trim': case 'Cabin': case 'Barrel': break; // Colours and finish come from the swatches made by tools/prepare-cars.mjs.
    case 'TailGlass': c.color.setRGB(0.16, 0.004, 0.004); c.metalness = 0; c.roughness = 0.08; c.transparent = true; c.opacity = 0.55; c.depthWrite = false; break;
    case 'Dials': c.emissive.setRGB(0.55, 0.6, 0.7); c.emissiveMap = c.map; c.emissiveIntensity = 0.5; break;
    case 'Black': c.color.setRGB(0.008, 0.008, 0.009); c.metalness = 0; c.roughness = 0.9; break;
    case 'Tyre': c.metalness = 0; c.metalnessMap = null; c.roughness = 0.9; c.color.setRGB(...(c.map ? [0.42, 0.42, 0.42] : [0.018, 0.018, 0.019]) as [number, number, number]); break;
    case 'RimDark': c.color.setRGB(0.02, 0.021, 0.023); c.metalness = 0.3; c.roughness = 0.4; break;
    case 'Rim': c.metalness = 0.45; c.metalnessMap = null; c.roughness = c.roughnessMap ? 0.7 : 0.26; if (!c.map) c.color.setRGB(0.62, 0.63, 0.65); break;
    case 'Chrome': c.metalness = 1; c.roughness = c.roughnessMap ? 0.6 : 0.2; break;
    case 'Caliper': c.metalness = 0.1; c.roughness = 0.35; c.color.setRGB(...(spec.caliper ?? [0.75, 0.36, 0.01])); break;
  }
  return hero(c, c.map ? 'mapped' : 'plain');
}

function blurDisc(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [t, col] of [[0, 'rgba(20,21,24,.9)'], [0.18, 'rgba(40,42,46,.85)'], [0.5, 'rgba(30,31,35,.62)'], [0.86, 'rgba(58,60,66,.72)'], [0.95, 'rgba(24,25,28,.9)'], [1, 'rgba(0,0,0,0)']] as const) r.addColorStop(t, col);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const PLATE_INK = { white: ['#c9cbc8', '#14161b'], yellow: ['#e2b61e', '#14161b'], black: ['#15171b', '#dfe1de'], lime: ['#a9d312', '#0b0d10'], night: ['#0a1430', '#35dcf0'], sunset: ['#ff7a1a', '#fff4e0'], check: ['#d3d5d1', '#14161b'] } as const;
/** Draws a fictional registration. Square plates put the two halves of the number on two lines. */
function drawPlate(c: HTMLCanvasElement, text: string, style: Look['plateStyle'], flip: boolean): void {
  const g = c.getContext('2d')!, w = c.width, h = c.height, [back, ink] = PLATE_INK[style], square = h > w / 2, cut = text.includes(' ') ? text.indexOf(' ') : Math.ceil(text.length / 2), lines = square && text.length > 4 ? [text.slice(0, cut).trim(), text.slice(cut).trim()] : [text], size = square ? 116 : h > w / 3 ? 128 : h * 0.72;
  g.setTransform(1, 0, 0, flip ? -1 : 1, 0, flip ? h : 0); g.fillStyle = back; g.fillRect(0, 0, w, h); if (style === 'sunset') { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#5a1a8a'); f.addColorStop(0.55, '#d61f6a'); f.addColorStop(1, '#ff8a1a'); g.fillStyle = f; g.fillRect(0, 0, w, h); } if (style === 'check') { const q = h / 8; g.fillStyle = ink; for (let x = 0; x * q < w; x++) for (const y of [0, 1, 6, 7]) if ((x + y) % 2) g.fillRect(x * q, y * q, q, q); } g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.roundRect(7, 7, w - 14, h - 14, 8); g.stroke();
  g.fillStyle = ink; g.font = `700 ${size}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; lines.forEach((t, i) => g.fillText(t, w / 2, h * (0.5 + (i - (lines.length - 1) / 2) * 0.3) + size * 0.36, w - 44)); g.setTransform(1, 0, 0, 1, 0, 0);
}
/** Plate for the empty recess in the M4's boot lid. */
function numberPlate(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = patchRoad(new THREE.MeshStandardMaterial({ name: 'Plate', map, roughness: 0.5, metalness: 0 }), { key: 'hero-mapped', space: 'hero' }, { on: true });
  const m = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new THREE.PlaneGeometry(0.50, 0.109), mat); m.name = 'NumberPlate'; m.position.set(0, 0.80, 2.380); m.rotation.x = -0.26; m.frustumCulled = false; return m;
}

/** How far the wheel's face sits outside its hub. */
function rim(spin: THREE.Object3D): number { spin.updateMatrixWorld(true); const b = new THREE.Box3(); spin.traverse((o) => { if (o instanceof THREE.Mesh && /^Rim/.test(o.name)) { o.geometry.computeBoundingBox(); o.updateMatrix(); b.union(o.geometry.boundingBox!.clone().applyMatrix4(o.matrix)); } }); return b.isEmpty() ? 0.12 : Math.max(-b.min.x, b.max.x) + 0.004; }

/** Cuts the steering wheel out of the cabin meshes, so it can turn with the driver's hands. */
function freeHelm(body: THREE.Object3D, root: THREE.Object3D, helm: NonNullable<CarSpec['helm']>): THREE.Group | null {
  const [x, y, z, up, back, radius] = helm, centre = new THREE.Vector3(x, y, z), axis = new THREE.Vector3(0, up, back).normalize(), pivot = new THREE.Group(), p = new THREE.Vector3(), flat = new THREE.Vector3(); let cut = 0;
  root.updateMatrixWorld(true); const home = root.matrixWorld.clone().invert();
  /** On the wheel: inside its rim, not too far in front of it or behind it. The hub reaches less far back than the rim. */
  const on = (v: THREE.Vector3): boolean => { v.sub(centre); const a = v.dot(axis), r = flat.copy(v).addScaledVector(axis, -a).length(); return r < radius + 0.034 && a < 0.075 && a > (r < 0.07 ? -0.03 : r < radius - 0.03 ? -0.052 : -0.042); };
  for (const o of [...body.children]) {
    if (!(o instanceof THREE.Mesh) || !o.geometry.index || (o.material as THREE.Material).transparent || KEEP.has(o.name)) continue;
    const g = o.geometry as THREE.BufferGeometry, pos = g.getAttribute('position'), local = home.clone().multiply(o.matrixWorld), flags = new Uint8Array(pos.count), index = g.index!, wheel: number[] = [], rest: number[] = [];
    for (let i = 0; i < pos.count; i++) flags[i] = on(p.fromBufferAttribute(pos, i).applyMatrix4(local)) ? 1 : 0;
    for (let i = 0; i < index.count; i += 3) { const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2); (flags[a]! + flags[b]! + flags[c]! === 3 ? wheel : rest).push(a, b, c); }
    if (!wheel.length) continue; cut += wheel.length / 3;
    const part = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) part.setAttribute(n, a); part.setIndex(wheel); g.setIndex(rest);
    const m = new THREE.Mesh(part, o.material); m.name = 'Helm'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrix.makeTranslation(-x, -y, -z).multiply(local); pivot.add(m);
  }
  if (cut < 200) return null; pivot.position.copy(centre); pivot.userData.axis = axis; root.add(pivot); return pivot;
}

export function createHeroCar(gltf: GLTF | null, spec: CarSpec = CARS.m4): HeroCar {
  const M = spec.body, native = spec.id === 'm4';
  const root = new THREE.Group(); root.name = 'Hero';
  const model = gltf ? gltf.scene.getObjectByName(native ? 'M4' : 'Car') ?? gltf.scene : new THREE.Group();
  const cache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const tuned = (m: THREE.Material): THREE.MeshStandardMaterial => { let t = cache.get(m); if (!t) cache.set(m, (t = native ? tune(m as THREE.MeshStandardMaterial) : tuneRole(m as THREE.MeshStandardMaterial, spec))); return t; };
  let brake: THREE.MeshStandardMaterial | undefined, led: THREE.MeshStandardMaterial | undefined;
  const stats = { triangles: 0, draws: 0 }, plates: THREE.MeshStandardMaterial[] = [];

  if (gltf) {
    const body = model.getObjectByName('Body')!;
    const groups = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>();
    for (const o of [...body.children]) {
      if (!(o instanceof THREE.Mesh)) continue;
      const mat = tuned(o.material as THREE.Material); o.material = mat;
      if (KEEP.has(o.name)) continue;
      const list = groups.get(mat) ?? []; list.push(o); groups.set(mat, list);
    }
    // Static body parts that share a material become one draw call each.
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const merged = mergeGeometries(list.map(baked)); if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat); mesh.name = 'Merged_' + mat.name; body.add(mesh);
      for (const o of list) { body.remove(o); o.geometry.dispose(); }
    }
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (![...cache.values()].includes(o.material)) o.material = tuned(o.material);
      const mat = o.material as THREE.MeshStandardMaterial;
      if (mat.name === 'BrakeLights' || mat.name === 'Tail') brake = mat;
      if (mat.name === 'Meshesled111Mtl' || mat.name === 'Head') led = mat;
      o.frustumCulled = false;
      // Everything that closes the outline stops the light, glass too. Small parts and the cabin are never seen in the shadow.
      o.castShadow = !/interior|dash|engine|logo|chrome|caliper|led111|headlight|rim|plate|disc/i.test(`${o.name} ${mat.name}`); if (o.castShadow) mat.shadowSide = THREE.DoubleSide;
      o.receiveShadow = !mat.transparent;
      if (mat.transparent) o.renderOrder = mat.name === 'Mesheswindows1Mtl' || mat.name === 'Glass' ? 3 : 2;
      stats.draws++; stats.triangles += (o.geometry.index?.count ?? 0) / 3;
    });
    if (native) { const p = numberPlate(); plates.push(p.material); model.add(p); }
    if (spec.lamps) {
      const [x, y, z, r] = spec.lamps; led = patchRoad(new THREE.MeshStandardMaterial({ name: 'Head', color: 0x999999, emissive: new THREE.Color(1, 0.9, 0.72), roughness: 0.3 }), { key: 'hero-plain', space: 'hero' }, { on: true });
      for (const side of [-1, 1]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateY(Math.PI).rotateX(0.28), led); m.position.set(side * x, y, z); m.frustumCulled = false; model.add(m); stats.draws++; }
    } root.add(model);
  }
  const helm = gltf && spec.helm ? freeHelm(model.getObjectByName('Body')!, root, spec.helm) : null;
  // Bright trim shares its material with a flat dash panel that would mirror the sky through a closed roof.
  const trim = [...cache.values()].find((m) => m.name === 'Mesheszx1Mtl'), trimColor = trim?.color.clone();

  const hubs: THREE.Object3D[] = [], spins: THREE.Object3D[] = [], base: number[] = [];
  if (gltf) for (const w of WHEELS) { const h = model.getObjectByName('Hub_' + w)!; hubs.push(h); base.push(h.position.y); spins.push(model.getObjectByName('Spin_' + w)!); }
  else {
    const f = loftCar.hero(); root.add(f.body); f.wheels.forEach((w, i) => { const hub = new THREE.Group(); const m = M.wheels[i]!; hub.position.set(m.x, m.radius, m.z); const spin = new THREE.Group(); spin.add(w); hub.add(spin); root.add(hub); hubs.push(hub); spins.push(spin); base.push(m.radius); });
    brake = f.brake;
  }

  // Soft disc that takes over from the spokes once they would strobe.
  const blurMat = new THREE.MeshStandardMaterial({ map: blurDisc(), transparent: true, opacity: 0, roughness: 0.4, metalness: 0.5, depthWrite: false });
  hubs.forEach((h, i) => { const side = i % 2 ? 1 : -1; const d = new THREE.Mesh(new THREE.CircleGeometry(M.wheels[i]!.radius * 0.77, 40), blurMat); d.rotation.y = (side * Math.PI) / 2; d.position.x = side * (native ? 0.132 : rim(spins[i]!)); d.renderOrder = 1; h.add(d); });

  // --- What the driver can change.
  const mats = [...cache.values()], named = (re: RegExp): THREE.MeshStandardMaterial[] => mats.filter((m) => re.test(m.name));
  const keep = <T extends THREE.MeshStandardMaterial>(m: T): { m: T; color: THREE.Color; map: THREE.Texture | null; rough: number; metal: number; roughMap: THREE.Texture | null; metalMap: THREE.Texture | null; opacity: number } => ({ m, color: m.color.clone(), map: m.map, rough: m.roughness, metal: m.metalness, roughMap: m.roughnessMap, metalMap: m.metalnessMap, opacity: m.opacity });
  const paints = named(/^(BodyPaint|Paint)$/).map((m) => keep(m as THREE.MeshPhysicalMaterial)), glass = named(/^(Mesheswindows1Mtl|Glass)$/).map(keep), rims = named(/^(Meshesm8rim1Mtl|Rim|RimDark)$/).map(keep), calipers = named(/^Caliper/).map(keep);
  for (const m of named(/^Plate$/)) plates.push(m);
  const signs = plates.map((m) => { const src = m.map?.image as { width?: number; height?: number } | undefined, made = native; if (made) return { map: m.map as THREE.CanvasTexture, flip: false }; const c = document.createElement('canvas'); c.width = src?.width ?? 512; c.height = src?.height ?? 128; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.flipY = false; if (m.map) { map.wrapS = m.map.wrapS; map.wrapT = m.map.wrapT; } m.map = map; return { map, flip: true }; });
  // The M4's front half and stripes use materials of their own. One colour all over means giving those parts the body's paint.
  const panels: { mesh: THREE.Mesh; own: THREE.Material }[] = []; if (native) model.traverse((o) => { if (o instanceof THREE.Mesh && /^(Mesheszx1Mtl|Mesheslivery1Mtl)$/.test((o.material as THREE.Material).name)) panels.push({ mesh: o, own: o.material as THREE.Material }); });
  const originals: THREE.Object3D[] = []; for (const sp of spins) sp.traverse((o) => { if (o instanceof THREE.Mesh && !/^(Tire|Tyre)/.test(o.name)) originals.push(o); });
  const custom = new Map<WheelStyle, THREE.Group[]>(); let look: Look = { ...STOCK }, inside = false, rimMat: THREE.MeshStandardMaterial | null = null;
  const plain = (color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial => patchRoad(new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide }), { key: 'hero-plain', space: 'hero' }, { on: true });
  const fitWheels = (style: WheelStyle): void => {
    if (style !== 'stock' && !custom.has(style) && spins.length === 4) {
      rimMat ??= plain(0xd3d6da, 0.26, 0.55); const discMat = plain(0x8a8d92, 0.38, 0.85), dark = plain(0x08080a, 0.7, 0.2);
      custom.set(style, spins.map((sp, i) => {
        // Sizes come from the wheel being replaced, so every design fits every car.
        const side = i % 2 ? 1 : -1, b = new THREE.Box3(), c = new THREE.Box3(), grow = (box: THREE.Box3, o: THREE.Object3D): void => { if (o instanceof THREE.Mesh) { o.geometry.computeBoundingBox(); o.updateMatrix(); box.union(o.geometry.boundingBox!.clone().applyMatrix4(o.matrix)); } };
        sp.traverse((o) => { if (originals.includes(o)) grow(b, o); }); hubs[i]!.traverse((o) => { if (/^Caliper/.test(o.name)) grow(c, o); });
        const tyre = M.wheels[i]!.radius, radius = Math.min(tyre * 0.8, b.isEmpty() ? tyre * 0.7 : (b.max.y - b.min.y) / 2), face = b.isEmpty() ? 0.11 : side > 0 ? b.max.x : -b.min.x, back = b.isEmpty() ? -0.11 : side > 0 ? b.min.x : -b.max.x, disc = c.isEmpty() ? face - 0.12 : THREE.MathUtils.clamp(((c.min.x + c.max.x) / 2) * side, back + 0.03, face - 0.07);
        const p = buildRim(style, { radius, face, inner: Math.max(back, face - 0.24), disc }), g = new THREE.Group(); g.scale.x = side; for (const [geo, mat] of [[p.rim, rimMat!], [p.disc, discMat], [p.dark, dark]] as const) { const q = new THREE.Mesh(geo, mat); q.frustumCulled = false; g.add(q); } sp.add(g); return g;
      }));
    }
    for (const o of originals) o.visible = style === 'stock'; for (const [k, list] of custom) for (const g of list) g.visible = k === style;
  };
  const dress = (): void => { const same = look.paint === 'stock' && look.shift === 'none'; for (const { mesh, own } of panels) mesh.material = same || inside ? own : paints[0]!.m; };
  /** Tint is seen from outside. From the driver's seat the glass is always nearly clear. */
  const tint = (): void => { for (const p of glass) { p.m.opacity = inside ? Math.min(p.opacity, 0.12) : look.tint === 'stock' ? p.opacity : look.tint === 'clear' ? Math.min(p.opacity, 0.3) : Math.max(p.opacity, look.tint === 'dark' ? 0.86 : 0.985); p.m.color.copy(p.color).multiplyScalar(look.tint === 'limo' ? 0.3 : 1); } };
  const setLook = (next: Look): void => {
    look = next; const F = FINISH[look.finish], shift = SHIFTS.find(([k]) => k === look.shift), paint = shift ? shift[2] : look.paint, edge = new THREE.Color();
    for (const p of paints) { const m = p.m; if (paint === 'stock') { m.color.copy(p.color); m.map = p.map; } else { m.color.set(paint); if (p.map) m.map = white(); } m.metalness = F.metal; m.roughness = F.rough; m.clearcoat = F.coat; m.clearcoatRoughness = F.coatRough; m.envMapIntensity = F.env; (m.userData.flake as { value: number }).value = F.flake;
      // Pearl lifts the edges, candy deepens them, and a colour-shift paint brings its own second colour.
      if (shift) edge.set(shift[3]); else if (look.finish === 'pearl') edge.copy(m.color).lerp(new THREE.Color(1, 0.96, 1), 0.7); else edge.copy(m.color).multiplyScalar(0.22);
      (m.userData.shift as { value: THREE.Vector4 }).value.set(edge.r, edge.g, edge.b, shift ? 1 : look.finish === 'pearl' ? 0.75 : look.finish === 'candy' ? 0.85 : 0); }
    dress(); fitWheels(look.wheel);
    for (const p of rims) { const own = look.rim === 'stock' || (p.m.name === 'RimDark' && rims.length > 1), m = p.m; m.color.copy(p.color); m.roughness = p.rough; m.metalness = p.metal; if (p.map) m.map = own ? p.map : white(); if (!own) { m.color.set(look.rim); if (!p.roughMap) m.roughness = 0.28; m.metalness = 0.5; } }
    if (rimMat) rimMat.color.set(look.rim === 'stock' ? '#d3d6da' : look.rim); blurMat.color.set(look.rim === 'stock' ? '#ffffff' : look.rim).lerp(new THREE.Color(1, 1, 1), 0.25);
    for (const p of calipers) { p.m.color.copy(p.color); if (p.map) p.m.map = look.caliper === 'stock' ? p.map : white(); if (look.caliper !== 'stock') p.m.color.set(look.caliper); }
    tint();
    for (const q of signs) { drawPlate(q.map.image as HTMLCanvasElement, look.plate || spec.plate, look.plateStyle, q.flip); q.map.needsUpdate = true; }
  };
  setLook(look);

  // Red wash on the asphalt behind the car.
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uP: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uP; varying vec2 vU; void main(){ vec2 q=vec2((vU.x-.5)*2.,1.-vU.y); float a=exp(-q.x*q.x*4.)*exp(-q.y*3.4)*smoothstep(0.,.30,q.y)*smoothstep(1.,.5,abs(q.x))*smoothstep(1.,.7,q.y); gl_FragColor=vec4(vec3(.5,.012,.006)*a*uP,1.); }',
  }));
  wash.position.set(0, 0.025, M.tailZ + 1.195); wash.renderOrder = 1; setFlow(wash, null); root.add(wash);

  const v = new THREE.Vector3();
  let glow = 1;
  return {
    root, stats, fallback: !gltf, setLook, parts: { caliper: calipers.length > 0, clear: !!spec.cockpit && glass.length > 0 },
    apply(pos, rot, pose, prev, a, speed, roll = 0) {
      root.quaternion.copy(rot);
      root.position.copy(pos).add(v.set(0, -spec.physics.originHeight, 0).applyQuaternion(rot));
      const steer = prev.steer + (pose.steer - prev.steer) * a; if (helm) helm.quaternion.setFromAxisAngle(helm.userData.axis as THREE.Vector3, clamp(steer * 14, -2.6, 2.6));
      for (let i = 0; i < 4; i++) {
        const hub = hubs[i]!; hub.position.y = base[i]! + prev.travel[i]! + (pose.travel[i]! - prev.travel[i]!) * a;
        if (i < 2) hub.rotation.y = steer;
        // Forward is -Z, so rolling forward turns the wheel negatively about +X.
        spins[i]!.rotation.x = -((prev.spin[i]! + (pose.spin[i]! - prev.spin[i]!) * a) % (Math.PI * 2)) - (i ? 0 : roll);
      }
      blurMat.opacity = clamp((speed - 14) / 26, 0, 1) * 0.86;
    },
    setLights(braking, _reversing, dt) {
      const target = braking ? 9 : 1.35; glow += (target - glow) * Math.min(1, dt * 26);
      if (brake) brake.emissiveIntensity = glow;
      (wash.material as THREE.ShaderMaterial).uniforms.uP!.value = 0.08 + (glow - 1.35) * 0.05;
    },
    setHeadlights(p) { shared.uBeam.value.x = LOOK.headlight * p; if (led) led.emissiveIntensity = 1.2 + 2 * p; },
    setInterior(cockpit) { if (cockpit !== inside) { inside = cockpit; dress(); tint(); } blurMat.visible = !cockpit; if (trim) { trim.color.copy(trimColor!).multiplyScalar(cockpit ? 0.05 : 1); trim.roughness = cockpit ? 0.9 : 0.3; trim.metalness = cockpit ? 0 : 0.35; } },
  };
}
