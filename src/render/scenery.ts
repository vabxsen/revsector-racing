import * as THREE from 'three';
import { DISTRICTS, OPPOSITE, TUNNEL } from '../config/graphics';
import { Rng } from '../sim/math';
import { sampleRoad } from '../sim/road';
import { RoadBuilder, roadMatrix } from './builder';
import { NOISE, SUN_DIR, patchRoad, shared } from './glsl';
import { WATER_Y } from './sky';

export interface SceneryItem { mesh: THREE.Object3D; s: number; reach: number; }
const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);

/** Glass and concrete facades with grouped lit offices, drawn in the shader from real metres. */
function facadeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, envMapIntensity: 0.5 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = shared.uGlow; sh.uniforms.uTimeOfDay = shared.uTimeOfDay;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSize; varying vec3 vF; flat varying vec3 vN2; flat varying vec4 vS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=(position+vec3(.5,0.,.5))*aSize.xyz; vN2=normal; vS=aSize;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vF; flat varying vec3 vN2; flat varying vec4 vS; uniform float uGlow,uTimeOfDay;\n${NOISE}\nfloat fGlass; vec3 fGlow;`)
      .replace('#include <color_fragment>', `
        float seed=vS.w; float side=step(abs(vN2.y),.5);
        float u=abs(vN2.x)>.5?vF.z:vF.x; float v=vF.y;
        float style=fract(seed*7.31); vec2 cell=mix(vec2(1.6,3.6),vec2(3.4,3.5),step(.45,style)); if(vS.y<20.) cell=vec2(6.,5.);
        vec2 q=vec2(u,v)/cell; vec2 id=floor(q),fr=fract(q); vec2 w=max(fwidth(q),1e-4);
        vec2 lo=vec2(style<.45?.05:.16,style<.45?.22:.28), hi=vec2(style<.45?.95:.84,style<.45?.97:.86);
        vec2 e=smoothstep(lo-w,lo+w,fr)*(1.-smoothstep(hi-w,hi+w,fr));
        float soft=clamp(max(w.x,w.y)*1.6-.35,0.,1.); float cover=(hi.x-lo.x)*(hi.y-lo.y);
        float win=mix(e.x*e.y,cover,soft)*side; if(vS.y<20.) win*=step(.72,vrHash(vec2(seed*31.,id.x)))*step(1.,id.y);
        float ground=step(v,5.)*step(20.,vS.y);
        // Offices light up in runs along a floor, not at random.
        float run=vrHash(vec2(floor(id.x/5.)+seed*91.,id.y)), floorOn=vrHash(vec2(id.y,seed*17.));
        float one=vrHash(id+seed*53.); float lit=step(.70,run*.6+floorOn*.4+(one-.5)*.25);
        float far=mix(lit,.22,soft);
        vec3 tint=mix(vec3(1.,.68,.38),vec3(.72,.86,1.),step(.62,vrHash(vec2(floorOn*77.,seed))));
        fGlow=tint*win*far*(.25+.75*one)*(.42+.5*fr.y)*.55; fGlow+=vec3(.042,.028,.018)*exp(-v/14.)*side+vec3(.005,.008,.014); fGlow+=ground*side*vec3(1.,.72,.42)*.42*step(.3,vrHash(vec2(floor(u/7.),seed)));
        fGlass=win; vec3 shell=mix(vec3(.10,.105,.115),vec3(.055,.065,.08),step(.5,fract(seed*3.7)))*(.75+.5*vrHash(vec2(seed,2.)));
        shell*=.8+.3*vrNoise(vec2(u,v)*.12); if(uTimeOfDay>1.5) shell*=4.2;
        // Roof-line strips and a few whole colour-lit crowns, as on a modern waterfront.
        float crown=step(.70,fract(seed*13.7))*step(44.,vS.y)*smoothstep(vS.y-3.2,vS.y-2.6,v)*side; fGlow+=crown*mix(vec3(.1,.7,1.),mix(vec3(1.,.15,.55),vec3(1.,.75,.35),step(.66,fract(seed*5.1))),step(.33,fract(seed*5.1)))*.9; diffuseColor.rgb=mix(shell,vec3(.018,.028,.038),win);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.82,.14,fGlass);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fGlass*.55;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=fGlow*uGlow;');
  };
  return m;
}

const unitBox = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

function instanced(g: THREE.BufferGeometry, m: THREE.Material, list: { matrix: THREE.Matrix4; size: THREE.Vector3; seed: number }[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(g, m, list.length), size = new Float32Array(list.length * 4);
  list.forEach((e, i) => { mesh.setMatrixAt(i, e.matrix); size.set([e.size.x, e.size.y, e.size.z, e.seed], i * 4); });
  g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 4));
  mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false;
  return mesh;
}

export function createBuildings(): SceneryItem[] {
  const rng = new Rng(4242), mat = facadeMaterial(), out: SceneryItem[] = [];
  const beacon = new THREE.MeshBasicMaterial({ color: C(5, 0.25, 0.12) });
  const left = (d: number): number => -d - OPPOSITE;
  for (let s0 = DISTRICTS.freight; s0 < DISTRICTS.span; s0 += 200) {
    if (s0 >= DISTRICTS.approach && s0 < DISTRICTS.towers - 400) continue;
    const list: { matrix: THREE.Matrix4; size: THREE.Vector3; seed: number }[] = [], tops: THREE.Matrix4[] = [];
    const put = (s: number, d: number, w: number, h: number, l: number): void => {
      const size = new THREE.Vector3(w, h, l);
      list.push({ matrix: roadMatrix(s, d, -7.5, rng.range(-0.12, 0.12), size), size, seed: rng.next() });
      if (h > 95) tops.push(roadMatrix(s, d, h - 7.5, 0, new THREE.Vector3(0.9, 1.4, 0.9)));
    };
    if (s0 >= DISTRICTS.towers - 400) {
      // Low at both ends, a wall of towers in the middle.
      const core = Math.exp(-(((s0 - 15000) / 2300) ** 2));
      for (const m of [-1, 1]) for (const [d0, hMax, step] of [[26, 58, 40], [78, 128, 50], [150, 215, 60]] as const) for (let s = s0 + rng.range(0, 16); s < s0 + 200; s += step + rng.range(-8, 16)) {
        // One gap opens to the sea.
        if (m > 0 && s > 16350 && s < 16800) continue;
        if (rng.next() < 0.1) continue;
        const w = rng.range(18, 34), h = (rng.range(0.32, 1) ** 1.35 * hMax) * (0.38 + 0.72 * core) + 14, l = rng.range(20, 36), a = d0 + w / 2 + rng.range(0, 16), d = m > 0 ? a : left(a);
        put(s, d, w, h, l); if (h > 70 && rng.next() < 0.6) put(s, d, w * 0.62, h + rng.range(8, 26), l * 0.62);
        if (rng.next() < 0.5) { const b = d0 + w / 2 - 3; put(s + rng.range(-6, 6), m > 0 ? b : left(b), w + 6, rng.range(9, 15), l + 6); }
      }
    } else for (const m of [-1, 1]) for (let s = s0 + rng.range(5, 50); s < s0 + 200; s += rng.range(62, 105)) { const a = rng.range(70, 150); put(s, m > 0 ? a : left(a), rng.range(28, 55), rng.range(9, 17), rng.range(38, 70)); }
    if (list.length) out.push({ mesh: instanced(unitBox(), mat, list), s: s0 + 100, reach: 3800 });
    if (tops.length) { const t = new THREE.InstancedMesh(unitBox(), beacon, tops.length); tops.forEach((q, i) => t.setMatrixAt(i, q)); t.computeBoundingSphere(); out.push({ mesh: t, s: s0 + 100, reach: 3800 }); }
  }
  return out;
}

/** Container stacks and quay cranes. Uses the shared vertex-colour material. */
export function createContainers(mat: THREE.Material): SceneryItem[] {
  const rng = new Rng(77), out: SceneryItem[] = [];
  const paint = [C(0.22, 0.05, 0.03), C(0.03, 0.09, 0.17), C(0.05, 0.13, 0.10), C(0.28, 0.13, 0.03), C(0.18, 0.18, 0.18), C(0.10, 0.03, 0.04), C(0.02, 0.05, 0.09)];
  for (let s0 = DISTRICTS.freight; s0 < DISTRICTS.approach - 200; s0 += 200) {
    const b = new RoadBuilder(), at = (m: number, d: number): number => (m > 0 ? d : -d - OPPOSITE);
    for (const m of [-1, 1]) for (let s = s0 + 10; s < s0 + 195; s += 13.4) for (const d0 of [21, 24.2, 33, 36.2]) {
      const n = Math.floor(rng.next() * (d0 < 30 ? 4.4 : 6)) - (rng.next() < 0.2 ? 3 : 0);
      for (let k = 0; k < n; k++) b.box(s, at(m, d0), -7.2 + k * 2.6, 12.2, 2.44, 2.55, paint[rng.int(paint.length)]!, 0.62, 0.25, 0, false);
    }
    // Yard masts light the stacks.
    for (const m of [-1, 1]) { const s = s0 + 100, d = at(m, 29); b.tube([s, d, -8], [s, d, 24], 0.35, 0.2, 6, C(0.12, 0.13, 0.14)); for (const e of [-1.2, 0, 1.2]) b.box(s + e, d - m * 0.6, 23.6, 0.9, 0.5, 0.5, C(1, 0.62, 0.27), 0.5, 0, 9); }
    if ((s0 / 200) % 2 === 0) crane(b, s0 + 60, 92, rng); else crane(b, s0 + 120, -104 - OPPOSITE, rng);
    const g = b.build(); out.push({ mesh: new THREE.Mesh(g, mat), s: s0 + 100, reach: 2600 });
  }
  return out;
}

function crane(b: RoadBuilder, s: number, d: number, rng: Rng): void {
  const c = rng.next() < 0.5 ? C(0.30, 0.07, 0.03) : C(0.05, 0.12, 0.24), m = Math.sign(d), base = -8;
  const leg = (x: number, y: number): void => b.tube([s + x, d + y, base], [s + x, d + y, 34], 0.8, 0.7, 5, c, 0.6, 0.2);
  for (const x of [-9, 9]) for (const y of [-11, 11]) leg(x, y);
  for (const x of [-9, 9]) { b.box(s + x, d, 9, 1.3, 23, 1.6, c, 0.6, 0.2); b.box(s + x, d, 33, 1.5, 24, 1.8, c, 0.6, 0.2); b.tube([s + x, d - 11, 10], [s + x, d + 11, 33], 0.35, 0.35, 4, c, 0.6, 0.2); }
  for (const y of [-11, 11]) b.box(s, d + y, 33, 18, 1.3, 1.6, c, 0.6, 0.2);
  // Boom reaches away from the road over the berth, with an A-frame and stays.
  for (const x of [-3, 3]) { b.tube([s + x, d - m * 20, 36], [s + x, d + m * 58, 36], 0.75, 0.6, 5, c, 0.6, 0.2); b.tube([s + x, d + m * 11, 34], [s, d + m * 7, 60], 0.6, 0.45, 5, c, 0.6, 0.2); b.tube([s + x, d - m * 11, 34], [s, d + m * 7, 60], 0.5, 0.45, 5, c, 0.6, 0.2); b.tube([s, d + m * 7, 60], [s + x, d + m * 50, 37], 0.16, 0.16, 4, c, 0.6, 0.2); b.tube([s, d + m * 7, 60], [s + x, d + m * 30, 37], 0.16, 0.16, 4, c, 0.6, 0.2); }
  b.box(s, d - m * 4, 37, 7, 9, 4, C(0.35, 0.35, 0.33), 0.6, 0.1);
  for (let k = -16; k <= 56; k += 12) b.box(s, d + m * k, 34.9, 0.6, 0.6, 0.3, C(1, 0.80, 0.52), 0.5, 0, 7);
  b.box(s, d + m * 7, 60.4, 0.8, 0.8, 0.9, C(1, 0.05, 0.02), 0.5, 0, 9); b.box(s, d + m * 58, 37, 0.7, 0.7, 0.7, C(1, 0.05, 0.02), 0.5, 0, 8);
}

/** Suspension bridge across the bay, seen from the viaduct against the last light. */
export function createDistantBridge(): THREE.Object3D {
  const g = new THREE.Group(), p = sampleRoad(2600, 0);
  const centre = new THREE.Vector3(p.x, WATER_Y, p.z).addScaledVector(new THREE.Vector3(1, 0, -0.25).normalize(), 2500), along = new THREE.Vector3(-SUN_DIR.z, 0, SUN_DIR.x);
  const dark = new THREE.MeshStandardMaterial({ color: C(0.05, 0.06, 0.075), roughness: 0.8 });
  const bar = (a: THREE.Vector3, b: THREE.Vector3, w: number, h: number): THREE.Matrix4 => {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize());
    return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(a.distanceTo(b), h, w));
  };
  const at = (x: number, y: number, z = 0): THREE.Vector3 => centre.clone().addScaledVector(along, x).addScaledVector(SUN_DIR, z).setY(WATER_Y + y);
  const list: THREE.Matrix4[] = [bar(at(-1150, 58), at(1150, 58), 26, 7)];
  const lights: THREE.Matrix4[] = [];
  const cable = (x: number): number => { const a = Math.abs(x); return a < 480 ? 66 + 120 * (a / 480) ** 2 : 186 - 124 * ((a - 480) / 520); };
  for (const x of [-480, 480]) { for (const z of [-11, 11]) list.push(bar(at(x, 0, z), at(x, 190, z), 9, 9)); for (const y of [88, 134, 180]) list.push(bar(at(x, y, -12), at(x, y, 12), 7, 8)); lights.push(new THREE.Matrix4().compose(at(x, 196), new THREE.Quaternion(), new THREE.Vector3(6, 6, 6))); }
  for (let x = -1000; x < 1000; x += 40) list.push(bar(at(x, cable(x)), at(x + 40, cable(x + 40)), 2.6, 2.6));
  for (let x = -960; x <= 960; x += 40) list.push(bar(at(x, 58), at(x, cable(x)), 1, 1));
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dark, list.length); list.forEach((q, i) => body.setMatrixAt(i, q)); body.computeBoundingSphere();
  const red = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 6, 5), new THREE.MeshBasicMaterial({ color: C(5, 0.3, 0.12) }), lights.length); lights.forEach((q, i) => red.setMatrixAt(i, q)); red.computeBoundingSphere();
  const deck: THREE.Matrix4[] = []; for (let x = -1140; x <= 1140; x += 38) deck.push(new THREE.Matrix4().compose(at(x, 67), new THREE.Quaternion(), new THREE.Vector3(3, 3, 3)));
  const amber = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 5, 4), new THREE.MeshBasicMaterial({ color: C(2.6, 1.5, 0.65) }), deck.length); deck.forEach((q, i) => amber.setMatrixAt(i, q)); amber.computeBoundingSphere();
  g.add(body, red, amber);
  return g;
}

/** Leaf clusters on crossed cards. Drawn once into a small texture, so nothing has to be downloaded. */
function treeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), rng = new Rng(314); c.width = 256; c.height = 320; const g = c.getContext('2d')!;
  g.strokeStyle = '#3a2c20'; g.lineWidth = 11; g.beginPath(); g.moveTo(128, 320); g.lineTo(127, 150); g.stroke(); g.lineWidth = 5; for (const [x, y] of [[82, 150], [172, 138], [104, 104]] as const) { g.beginPath(); g.moveTo(128, 215); g.lineTo(x, y); g.stroke(); }
  for (let i = 0; i < 2600; i++) {
    const a = rng.next() * Math.PI * 2, q = Math.sqrt(rng.next()), lump = 1 + 0.16 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 9), x = 128 + Math.cos(a) * q * 104 * lump, y = 124 + Math.sin(a) * q * 100 * lump, light = 0.5 + 0.5 * (1 - y / 230) + rng.range(-0.16, 0.16);
    g.fillStyle = `rgb(${Math.round(58 * light + 14)},${Math.round(92 * light + 18)},${Math.round(40 * light + 10)})`; g.beginPath(); g.ellipse(x, y, rng.range(2.5, 6), rng.range(1.8, 3.6), rng.next() * 3, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Roadside trees on the hill, along the docks and through the city. */
export function createTrees(): SceneryItem[] {
  const card = new THREE.BufferGeometry(), P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
  for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, x = Math.cos(a) * 0.4, z = Math.sin(a) * 0.4, i = P.length / 3; P.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z); for (const [sx, sy] of [[-1, 0.3], [1, 0.3], [1, 1], [-1, 1]] as const) N.push(sx * x * 1.6, sy, sx * z * 1.6); U.push(0, 0, 1, 0, 1, 1, 0, 1); I.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  card.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); card.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); card.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); card.setIndex(I);
  const mat = patchRoad(new THREE.MeshStandardMaterial({ map: treeTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95 }), { key: 'tree', space: 'instance' }, { on: false });
  const rng = new Rng(808), out: SceneryItem[] = [], left = (d: number): number => -d - OPPOSITE;
  for (let s0 = DISTRICTS.freight; s0 < DISTRICTS.span - 100; s0 += 200) {
    const hill = s0 >= DISTRICTS.approach && s0 < DISTRICTS.towers, spots: [number, number, number, number][] = [];
    if (hill) for (let i = 0; i < 90; i++) { const s = s0 + rng.next() * 200, a = 15 + rng.next() ** 1.6 * 130; if (s > TUNNEL.start - 620 && s < TUNNEL.end + 460) continue; const rise = 1; spots.push([s, rng.next() < 0.5 ? a : left(a), -1.6 + Math.min(1, (a - 12) / 150) * 13 * rise - 1, rng.range(6, 12)]); }
    else for (let s = s0 + 8; s < s0 + 200; s += s0 >= DISTRICTS.towers ? 16 : 33) for (const m of [-1, 1]) if (rng.next() < 0.85) spots.push([s + rng.range(-2, 2), m > 0 ? 14.6 : left(14.6), -3.4, rng.range(6.5, 9)]);
    if (!spots.length) continue;
    const g = card.clone(), where = new Float32Array(spots.length * 4), mesh = new THREE.InstancedMesh(g, mat, spots.length);
    spots.forEach(([s, d, h, size], i) => { mesh.setMatrixAt(i, roadMatrix(s, d, h, rng.next() * 3, new THREE.Vector3(size, size, size))); const p = sampleRoad(s, d); where.set([s, d, Math.sin(p.heading), Math.cos(p.heading)], i * 4); });
    g.setAttribute('aWhere', new THREE.InstancedBufferAttribute(where, 4)); mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; out.push({ mesh, s: s0 + 100, reach: 1500 });
  }
  return out;
}
