import * as THREE from 'three';
import { KINDS } from '../config/traffic';
import type { HeavyKind, VehicleKind } from '../config/traffic';
import type { Quality } from '../config/graphics';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OPPOSITE, TUNNEL } from '../config/graphics';
import { Rng, nlerp } from '../sim/math';
import type { Quat } from '../sim/math';
import { LANE_CENTERS, deltaS, newPose, sampleRoad, wrapS } from '../sim/road';
import { MAX_TRAFFIC } from '../sim/traffic';
import type { Traffic } from '../sim/traffic';
import type { KindSpec } from '../config/traffic';
import { LAMP_ID, SHAPES, drawSkins, loftCar } from './carShapes';
import type { Skins } from './carShapes';
import { HEAVY_AXLES, HEAVY_LAMPS, heavyGeometry, heavySkins, heavyWheel } from './heavyShapes';
import { roadMatrix } from './builder';
import { patchRoad, shared } from './glsl';
import type { LampShadows, SunShadows } from './shadows';

const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);
/** Common road-car colours, quiet ones first and most often. Index 0 is the opening silver sedan, 1 the white van. */
const PAINT = [
  C(0.50, 0.52, 0.54), C(0.62, 0.62, 0.60), C(0.045, 0.075, 0.13), C(0.018, 0.019, 0.022), C(0.13, 0.135, 0.14), C(0.32, 0.016, 0.014), C(0.32, 0.31, 0.28), C(0.02, 0.075, 0.085), C(0.09, 0.08, 0.07), C(0.30, 0.33, 0.36),
  C(0.58, 0.59, 0.60), C(0.02, 0.022, 0.028), C(0.022, 0.11, 0.42), C(0.19, 0.2, 0.21), C(0.70, 0.70, 0.68), C(0.014, 0.06, 0.03), C(0.12, 0.008, 0.02), C(0.55, 0.12, 0.01), C(0.10, 0.22, 0.34), C(0.055, 0.06, 0.066), C(0.46, 0.012, 0.012), C(0.62, 0.40, 0.03), C(0.24, 0.17, 0.10), C(0.30, 0.36, 0.30),
];
/** Types with colours of their own. */
const OWN: Partial<Record<VehicleKind, THREE.Color[]>> = {
  taxi: [C(0.78, 0.44, 0.015)], van: [PAINT[1]!, PAINT[14]!, PAINT[1]!, PAINT[0]!, PAINT[2]!, PAINT[14]!, PAINT[5]!], bus: [C(0.02, 0.20, 0.21), C(0.42, 0.02, 0.02), C(0.03, 0.08, 0.30)], truck: [C(0.55, 0.13, 0.01), C(0.02, 0.16, 0.07), C(0.03, 0.10, 0.36), PAINT[14]!],
  semi: [C(0.42, 0.016, 0.014), C(0.02, 0.09, 0.36), C(0.02, 0.022, 0.026), C(0.02, 0.17, 0.10), C(0.60, 0.33, 0.01)], m4: [C(0.02, 0.10, 0.44), C(0.62, 0.46, 0.02), C(0.03, 0.16, 0.05), C(0.018, 0.019, 0.022), C(0.68, 0.68, 0.66), C(0.55, 0.09, 0.01)],
};
const paintOf = (kind: VehicleKind, i: number): THREE.Color => { const own = OWN[kind] ?? PAINT; return own[i % own.length]!; };
const isHeavy = (k: VehicleKind): k is HeavyKind => !!KINDS[k].heavy;
/** Models that carry their own colours need no drawing: one blank skin serves them all. */
function blankSkins(): Skins { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return { albedo: t, data: t, layout: new THREE.Vector4(), axles: new THREE.Vector4(9, 9, 0, 9), words: new THREE.Vector4(9, 9, 9, 9) }; }

/** One material per body style. Panel detail comes from the drawn skins, projected in body space. */
function material(k: Skins): THREE.MeshStandardMaterial {
  const m = patchRoad(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.15 }), {
    key: 'traffic', space: 'instance', defines: { VR_MAT: '' },
    vertexPars: 'attribute float aLamp,aPart; attribute vec3 aPaint; attribute vec4 aState; varying float vLamp,vPart; varying vec3 vPaint,vObj,vObjN; varying vec4 vState;',
    vertex: 'vLamp=aLamp; vPart=aPart; vPaint=aPaint; vState=aState; vObj=position; vObjN=normal;',
    pars: 'varying float vLamp,vPart; varying vec3 vPaint,vObj,vObjN; varying vec4 vState; uniform sampler2D uSkin,uSkinData; uniform vec4 uLayout,uAxles,uWords; vec3 skinData,c0; float skinPaint;',
    color: `
      skinData=c0=vec3(0.); skinPaint=vMat.z;
      if(vPart<2.5){
        vec3 sn=normalize(vObjN); skinData=vec3(0.,0.,1.); skinPaint=1.;
        if(vPart<.5&&abs(vObj.x)>uAxles.w*.6){ float R=uAxles.z+.05; vec2 a=vObj.zy-vec2(uAxles.x,uAxles.z),b=vObj.zy-vec2(uAxles.y,uAxles.z); if(min(dot(a,a),dot(b,b))<R*R) discard; }
        vec2 sideUv=vec2(vObj.z*uLayout.x+uLayout.z,.5+vObj.y*uLayout.y), endUv=vec2(vObj.x*uLayout.x+uLayout.w,vObj.y*uLayout.y);
        // Words on the right-hand side are turned round, so both sides read properly.
        if(vObj.x>0.&&sideUv.x>uWords.x&&sideUv.x<uWords.y&&sideUv.y>uWords.z&&sideUv.y<uWords.w) sideUv.x=uWords.x+uWords.y-sideUv.x;
        if(vObj.z<0.) endUv.x=vObj.x*uLayout.x+uLayout.w*3.+6./2048.;
        vec2 gx=dFdx(vObj.zy)*uLayout.xy,gy=dFdy(vObj.zy)*uLayout.xy,ex=dFdx(vObj.xy)*uLayout.xy,ey=dFdy(vObj.xy)*uLayout.xy;
        bool side=abs(sn.x)>abs(sn.z)*.95, top=vPart>1.5||(vPart<.5&&sn.y>.80);
        if(!top){
          vec4 c=side?textureGrad(uSkin,sideUv,gx,gy):textureGrad(uSkin,endUv,ex,ey);
          skinData=side?textureGrad(uSkinData,sideUv,gx,gy).rgb:textureGrad(uSkinData,endUv,ex,ey).rgb;
          diffuseColor.rgb=c.rgb; c0=c.rgb; skinPaint=clamp((skinData.b-.53)/.47,0.,1.);
        }
      }
      { vec3 body=min(diffuseColor.rgb,vec3(skinPaint)); diffuseColor.rgb+=body*(vPaint-1.); }`,
    rough: 'if(vPart<2.5) roughnessFactor=mix(mix(.06,.62,smoothstep(.41,.49,skinData.b)),.30,skinPaint);',
    metal: 'if(vPart<2.5) metalnessFactor=.38*skinPaint;',
    emissive: `
      totalEmissiveRadiance-=diffuseColor.rgb*vMat.z*mix(uGlow,1.,vrTunnel(vRoad.z)); // This slot holds paint here, not light.
      if(vPart<2.5){
        float dusk=mix(.3,1.,min(uGlow,1.)), sign=min(skinData.r,skinData.g); vec3 lampC=vObj.z>0.?vec3(1.,.020,.012)*(.75*dusk+7.*vState.x):vec3(1.,.95,.86)*5.*dusk*dusk;
        totalEmissiveRadiance+=c0*sign*3.4*dusk+lampC*(skinData.r-sign)*smoothstep(.9,.4,skinData.b)+vec3(1.,.34,.02)*(skinData.g-sign)*smoothstep(.9,.4,skinData.b)*(vObj.x<0.?vState.y:vState.z)*6.;
      } else if(vLamp>.5){
        float dusk=mix(.3,1.,min(uGlow,1.));
        if(vLamp<1.5) totalEmissiveRadiance+=vec3(1.,.022,.012)*(.85*dusk+5.6*vState.x);
        else if(vLamp<1.9){ // A lit cover: two bright bulbs behind darker glass. vColor holds the place on the lens.
          vec2 q=(vColor.xy*2.-1.)*vec2(1.,.8); q.x=abs(q.x)-.42; diffuseColor.rgb=vec3(.10,.11,.12);
          totalEmissiveRadiance+=vec3(1.,.93,.82)*(.10+3.4*exp(-dot(q,q)*9.))*dusk;
        } else if(vLamp<2.5) totalEmissiveRadiance+=vec3(1.,.93,.82)*1.7*dusk;
        else if(vLamp<4.5) totalEmissiveRadiance+=vec3(1.,.34,.02)*(vLamp<3.5?vState.y:vState.z)*6.;
        else if(vLamp>5.5) totalEmissiveRadiance+=diffuseColor.rgb*2.6*dusk;
      }`,
  }, { on: true });
  m.shadowSide = THREE.DoubleSide; const patched = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { patched.call(m, sh, r); Object.assign(sh.uniforms, { uSkin: { value: k.albedo }, uSkinData: { value: k.data }, uLayout: { value: k.layout }, uAxles: { value: k.axles }, uWords: { value: k.words } }); };
  return m;
}

/** Turns a supplied model into the same instanced layout, using material names to find paint and lamps. */
function fromModel(gltf: GLTF, kind: VehicleKind, lod: number): THREE.BufferGeometry | null {
  const parts: { p: number[]; n: number[]; c: number[]; m: number[]; l: number[] } = { p: [], n: [], c: [], m: [], l: [] };
  gltf.scene.updateMatrixWorld(true);
  // Cars rebuilt by tools/prepare-cars.mjs already have the right size, facing and levels of detail.
  const ready = gltf.scene.getObjectByName('LOD' + lod);
  const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3()), k = KINDS[kind];
  if (!Number.isFinite(size.x) || size.y === 0) return null;
  const turn = size.x > size.z ? Math.PI / 2 : 0, scale = k.length / Math.max(size.x, size.z), mid = box.getCenter(new THREE.Vector3());
  const fix = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeScale(scale, scale, scale)).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(); if (ready) fix.identity();
  // Glass covers stand in for the lamps only on models without separate lamp units.
  let units = false; ready?.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === 'headlight') units = true; });
  const front = units ? /head/ : /head|lens|front.?l(ight|amp)/;
  (ready ?? gltf.scene).traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry, mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial, w = fix.clone().multiply(o.matrixWorld); nm.getNormalMatrix(w);
    const name = `${mat.name} ${o.name}`.toLowerCase(), count = g.index?.count ?? g.getAttribute('position').count;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const paint = /paint|body|carros|silver/.test(name) && !/glass|window|under/.test(name) ? 1 : 0;
    const lamp = /tail|brake|rear.?l(ight|amp)/.test(name) ? LAMP_ID.tail : front.test(name) ? (/lens/.test(mat.name) ? LAMP_ID.head - 0.2 : LAMP_ID.head) : 0; // A whole lit cover glows more softly than a bulb.
    for (let i = 0; i < count; i++) {
      const j = g.index ? g.index.getX(i) : i;
      v.fromBufferAttribute(g.getAttribute('position'), j).applyMatrix4(w); parts.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.getAttribute('normal'), j).applyMatrix3(nm).normalize(); parts.n.push(v.x, v.y, v.z);
      parts.c.push(paint ? 1 : mat.color?.r ?? 0.2, paint ? 1 : mat.color?.g ?? 0.2, paint ? 1 : mat.color?.b ?? 0.2); parts.m.push(mat.roughness ?? 0.5, mat.metalness ?? 0, paint); parts.l.push(lamp);
    }
  });
  // Lit covers carry their place on the lens in the colour slot, measured on the main lamp and mirrored.
  let top = -9; const lens = parts.l.flatMap((l, i) => (l > 1.5 && l < 1.9 ? [i] : [])); for (const i of lens) top = Math.max(top, parts.p[i * 3 + 1]!);
  const main = lens.filter((i) => parts.p[i * 3 + 1]! > top - 0.24), xs = main.map((i) => Math.abs(parts.p[i * 3]!)), ys = main.map((i) => parts.p[i * 3 + 1]!);
  if (main.length) { const x0 = xs.reduce((a, b) => Math.min(a, b)), x1 = xs.reduce((a, b) => Math.max(a, b)), y0 = ys.reduce((a, b) => Math.min(a, b)); for (const i of lens) { parts.c[i * 3] = (Math.abs(parts.p[i * 3]!) - x0) / (x1 - x0); parts.c[i * 3 + 1] = (parts.p[i * 3 + 1]! - y0) / (top - y0); } }
  const g = new THREE.BufferGeometry(), set = (n: string, a: number[], s: number): void => { g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); };
  set('position', parts.p, 3); set('normal', parts.n, 3); set('color', parts.c, 3); set('aMat', parts.m, 3); set('aLamp', parts.l, 1);
  return loftCar.finish(g, 3);
}

/** Cars on the far carriageway. Scenery only: they never touch the simulation. */
const ONCOMING = 34, REACH = 1000, CAP = MAX_TRAFFIC + ONCOMING;
interface Oncoming { kind: VehicleKind; spec: KindSpec; paint: number; s: number; lane: number; v: number; spin: number; }
interface Drawn { kind: VehicleKind; spec: KindSpec; paint: number; s: number; d: number; rel: number; spin: number; brake: number; left: number; right: number; /** Drives towards us. */ facing: boolean; }
interface Batch { /** How many of them, nearest first, reach the sharp shadow map and the long one. */ near: number; cast: number; mesh: THREE.InstancedMesh; where: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute; state: THREE.InstancedBufferAttribute; n: number; }

export interface TrafficCars { group: THREE.Group; update(traffic: Traffic, alpha: number, time: number, quality: Quality, hero: { pos: THREE.Vector3; rot: THREE.Quaternion; width: number; length: number; height: number; d: number }, playerS: number, /** The street lamps throw shadows. */ lit: boolean): void; }

/** Farther away than this a car's shadow falls outside the sharp map, m. */
const SHARP = 46;

export function createTrafficCars(models: Partial<Record<VehicleKind, GLTF | null>>, sun: SunShadows, lamps: LampShadows): TrafficCars {
  const group = new THREE.Group(), kinds = Object.keys(KINDS) as VehicleKind[], plain = material(blankSkins());
  const batch = (g: THREE.BufferGeometry, m: THREE.Material, cap: number, shadow = false): Batch => {
    const mesh = new THREE.InstancedMesh(g, m, cap); mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    let full = 0; mesh.onBeforeShadow = (_r, _o, _c, camera) => { full = mesh.count; mesh.count = Math.min(full, sun.isNear(camera) ? b.near : b.cast); }; mesh.onAfterShadow = () => { mesh.count = full; };
    const attr = (n: string, k: number): THREE.InstancedBufferAttribute => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    group.add(mesh); const b: Batch = { near: 0, cast: 0, mesh, where: attr('aWhere', 4), paint: attr('aPaint', 3), state: attr('aState', 4), n: 0 }; return b;
  };
  const bodies = new Map<string, Batch>(), modelled = new Set<VehicleKind>();
  for (const k of kinds) { const heavy = isHeavy(k), mat = models[k] ? plain : material(heavy ? heavySkins(k) : drawSkins(k as Exclude<VehicleKind, HeavyKind>)); for (const lod of [0, 1, 2] as const) {
    const gltf = models[k], built = !!gltf?.scene.getObjectByName('LOD0'), model = gltf && (built || lod < 2) ? fromModel(gltf, k, lod) : null; if (model && !built) modelled.add(k);
    bodies.set(k + lod, batch(model ?? (heavy ? heavyGeometry(k, lod) : loftCar.traffic(k as Exclude<VehicleKind, HeavyKind>, lod)), mat, CAP, lod < 2));
  } }
  // Two alloy designs and one lorry wheel.
  const wheels = [batch(loftCar.wheel(10), plain, CAP * 4, true), batch(loftCar.wheel(5), plain, CAP * 4, true), batch(heavyWheel(), plain, 160, true)], FIVE = new Set<VehicleKind>(['suv', 'pickup', 'hatch', 'm4', 'coupe']);

  // One soft contact shadow per car, the player included. This grounds everything at dusk.
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vU; void main(){ vec2 q=abs(vU); float d=length(max(q-vec2(.42,.62),0.)/vec2(.58,.38)); float a=pow(clamp(1.-d,0.,1.),1.7)*.86; gl_FragColor=vec4(vec3(.004,.005,.007),a); }',
  }), CAP + 1);
  shade.frustumCulled = false; shade.renderOrder = 0; shade.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(shade);

  // Lamp glows keep distant cars readable when their lamps are smaller than a pixel.
  const glowGeo = new THREE.InstancedBufferGeometry(); glowGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); glowGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const cap = CAP * 4, gp = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), gc = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  gp.setUsage(THREE.DynamicDrawUsage); gc.setUsage(THREE.DynamicDrawUsage); glowGeo.setAttribute('aPos', gp); glowGeo.setAttribute('aCol', gc);
  const glow = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uGlow: shared.uGlow },
    vertexShader: 'uniform float uGlow; attribute vec3 aPos,aCol; varying vec2 vU; varying vec3 vC; void main(){ vU=position.xy; vec4 v=viewMatrix*vec4(aPos,1.); float d=-v.z; float r=max(.16,d*.0030); v.xy+=position.xy*r; v.z+=.25; float haze=exp(-d*.0011); vC=aCol*haze*smoothstep(14.,75.,d)*uGlow; gl_Position=projectionMatrix*v; }',
    fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ float d=length(vU); float a=exp(-d*d*5.5)*smoothstep(1.,.75,d); gl_FragColor=vec4(vC*a,1.); }',
  }));
  glow.frustumCulled = false; glow.renderOrder = 6; group.add(glow);

  const m = new THREE.Matrix4(), w = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), off = new THREE.Vector3(), road = newPose(), rq: Quat = { x: 0, y: 0, z: 0, w: 1 }, spin = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  const rng = new Rng(2024), commons = (['sedan', 'hatch', 'suv', 'wagon', 'semi', 'taxi', 'van', 'sedan', 'pickup', 'truck', 'hatch', 'coupe', 'suv', 'bus', 'wagon', 'm4', 'semi'] as VehicleKind[]), others: Oncoming[] = Array.from({ length: ONCOMING }, (_, i) => { const kind = commons[i % commons.length]!, spec = KINDS[kind]; return { kind, spec, paint: rng.int(PAINT.length), s: -1, lane: spec.heavy ? 3 - (i % 2) : i % 4, v: 0, spin: 0 }; });
  /** Everything to draw this frame, nearest first. */ const line: { v: Drawn; m: THREE.Matrix4 }[] = [], spare: THREE.Matrix4[] = [];
  let last = 0, home = -1;
  return {
    group,
    update(traffic, alpha, time, quality, hero, playerS, lit) {
      for (const b of [...bodies.values(), ...wheels]) b.n = b.near = b.cast = 0; for (const l of line) spare.push(l.m); line.length = 0;
      let shades = 0, glows = 0; const dt = Math.min(0.1, Math.max(0, time - last)); last = time;
      const blink = (time * 1.45) % 1 < 0.52 ? 1 : 0;
      let away = 0, rel = 0; const add = (v: Drawn): void => { line.push({ v, m: (spare.pop() ?? new THREE.Matrix4()).copy(m) }); };
      const put = (b: Batch, matrix: THREE.Matrix4, s: number, d: number, paint: THREE.Color, brake: number, left: number, right: number): void => {
        const i = b.n++; if (away < SHARP) b.near = b.n; if (rel > -90) b.cast = b.n; b.mesh.setMatrixAt(i, matrix); b.where.setXYZW(i, s, d, Math.sin(road.heading), Math.cos(road.heading)); b.paint.setXYZ(i, paint.r, paint.g, paint.b); b.state.setXYZW(i, brake, left, right, 0);
      };
      const draw = (v: Drawn): void => {
        away = Math.abs(v.rel); rel = v.rel;
        sampleRoad(v.s, 0, road);
        const paint = paintOf(v.kind, v.paint), heavy = isHeavy(v.kind), dist = Math.abs(v.rel), lod = dist < quality.nearCars ? 0 : dist < quality.midCars ? 1 : 2;
        put(bodies.get(v.kind + lod)!, m, v.s, v.d, paint, v.brake, v.left, v.right);
        const spec = v.spec, axles = heavy ? HEAVY_AXLES[v.kind as HeavyKind] : SHAPES[v.kind as Exclude<VehicleKind, HeavyKind>].axles, tyres = wheels[heavy ? 2 : FIVE.has(v.kind) ? 1 : 0]!;
        if (lod === 0 && !modelled.has(v.kind)) for (let i = 0; i < axles.length * 2 && tyres.n < tyres.mesh.instanceMatrix.count; i++) {
          const side = i % 2 ? 1 : -1, a = v.spin;
          off.set(side * (spec.width / 2 - (heavy ? (i < 2 ? 0.17 : 0.2) : 0.118)), spec.wheelRadius, axles[i >> 1]!);
          // The wheel faces +X, so the left side is turned about and spins the other way.
          spin.setFromAxisAngle(X, side > 0 ? -a : a); if (side < 0) spin.premultiply(q0.setFromAxisAngle(Y, Math.PI));
          w.compose(off, spin, sc.set(heavy && i > 1 ? 1.25 : 1, spec.wheelRadius, spec.wheelRadius)).premultiply(m); put(tyres, w, v.s, v.d, paint, 0, 0, 0);
        }
        if (dist < 420) { w.compose(off.set(0, 0.03, 0), spin.identity(), sc.set(spec.width * 1.32, 1, spec.length * 1.16)).premultiply(m); shade.setMatrixAt(shades++, w); }
        if (dist < 120 && lit) lamps.car(m, v.s, v.d, spec, heavy, v.facing);
        const front = v.rel < 0 !== v.facing, z = (front ? -1 : 1) * (spec.length / 2 + 0.05), y = heavy ? HEAVY_LAMPS[v.kind as HeavyKind] : v.kind === 'van' ? 1.03 : SHAPES[v.kind as Exclude<VehicleKind, HeavyKind>].belt.at(-1)![1] - 0.17;
        for (const side of [-1, 1]) {
          off.set(side * (spec.width / 2 - 0.22), front ? 0.7 : y, z).applyMatrix4(m); gp.setXYZ(glows, off.x, off.y, off.z);
          const turn = side < 0 ? v.left : v.right;
          if (front) gc.setXYZ(glows, 1.7, 1.6, 1.4); else gc.setXYZ(glows, 0.42 + v.brake * 1.5 + turn * 1.3, 0.010 + v.brake * 0.03 + turn * 0.42, 0.006 + turn * 0.02);
          glows++;
        }
      };
      for (const v of traffic.vehicles) {
        if (!v.active || v.rel < -330) continue;
        pos.set(v.prev.pos.x, v.prev.pos.y, v.prev.pos.z).lerp(off.set(v.pose.pos.x, v.pose.pos.y, v.pose.pos.z), alpha);
        nlerp(v.prev.rot, v.pose.rot, alpha, rq); q.set(rq.x, rq.y, rq.z, rq.w); m.compose(pos, q, one);
        add({ kind: v.kind, spec: v.spec, paint: v.paint, s: v.s, d: v.d, rel: v.rel, spin: v.prev.spin + (v.pose.spin - v.prev.spin) * alpha, brake: v.braking ? 1 : 0, left: (v.signal < 0 || v.hazard > 0) ? blink : 0, right: (v.signal > 0 || v.hazard > 0) ? blink : 0, facing: false });
      }
      // The far carriageway. After a jump the whole stream is laid out again.
      const fresh = home < 0 || Math.abs(deltaS(home, playerS)) > 300; home = playerS;
      others.forEach((o, i) => {
        if (fresh) { o.s = wrapS(playerS - 250 + ((i + rng.next() * 0.8) / ONCOMING) * (REACH + 250)); o.v = (rng.range(96, 128) - o.lane * 5) / 3.6; }
        o.s = wrapS(o.s - o.v * dt); o.spin += (o.v * dt) / o.spec.wheelRadius; let rel = deltaS(playerS, o.s);
        if (rel < -260) { o.s = wrapS(playerS + REACH + rng.range(-60, 60)); o.lane = o.spec.heavy ? 2 + rng.int(2) : rng.int(4); o.paint = rng.int(PAINT.length); rel = REACH; }
        if (o.s > TUNNEL.start - 6 && o.s < TUNNEL.end + 6) return;
        const d = -OPPOSITE - LANE_CENTERS[o.lane]!; roadMatrix(o.s, d, 0, Math.PI, undefined, m);
        add({ kind: o.kind, spec: o.spec, paint: o.paint, s: o.s, d, rel, spin: o.spin, brake: 0, left: 0, right: 0, facing: true });
      });
      line.sort((a, b) => Math.abs(a.v.rel) - Math.abs(b.v.rel)); for (const l of line) { m.copy(l.m); draw(l.v); }
      w.compose(off.set(0, 0.022, 0.1), spin.identity(), sc.set(hero.width * 1.3, 1, hero.length * 1.137)).premultiply(m.compose(hero.pos, hero.rot, one)); shade.setMatrixAt(shades++, w); if (lit) lamps.car(m, playerS, hero.d, hero, false, false); lamps.end();
      for (const b of [...bodies.values(), ...wheels]) { b.mesh.count = b.n; b.mesh.visible = b.n > 0; if (b.n) { b.mesh.instanceMatrix.needsUpdate = b.where.needsUpdate = b.paint.needsUpdate = b.state.needsUpdate = true; } }
      shade.count = shades; shade.instanceMatrix.needsUpdate = true; glowGeo.instanceCount = glows; gp.needsUpdate = gc.needsUpdate = true;
    },
  };
}
const q0 = new THREE.Quaternion();
