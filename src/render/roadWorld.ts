import * as THREE from 'three';
import { DISTRICTS, LAMP, OPPOSITE, STRIP, TUNNEL } from '../config/graphics';
import type { Quality } from '../config/graphics';
import { EDGE, LANE_CENTERS, LENGTH, deltaS } from '../sim/road';
import { Rng, clamp } from '../sim/math';
import type { SurfaceMaps } from './assets';
import { RoadBuilder } from './builder';
import type { Profile } from './builder';
import { patchRoad } from './glsl';
import { createBuildings, createContainers, createDistantBridge, createTrees } from './scenery';
import { GANTRIES, createPosters, createSigns } from './signs';

export const SECTION = 200;
const COUNT = LENGTH / SECTION;
const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);
const STEEL = C(0.26, 0.28, 0.31), DARK = C(0.045, 0.05, 0.058), CONCRETE = C(0.30, 0.30, 0.295), AMBER = C(1, 0.5, 0.08), WHITE = C(1, 0.9, 0.74);
const inTunnel = (s: number): boolean => s >= TUNNEL.start && s < TUNNEL.end;
/** Poster faces found while the road is built: distance, side, height of the middle and which poster. */
const BOARDS: [s: number, d: number, h: number, poster: number][] = [];
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const lampTint = (s: number): THREE.Color =>
  s < DISTRICTS.freight ? C(1, 0.66, 0.34) : s < DISTRICTS.approach ? C(1, 0.53, 0.19) : s < DISTRICTS.towers ? C(1, 0.72, 0.42) : s < DISTRICTS.span ? C(1, 0.82, 0.6) : C(1, 0.64, 0.32);
const FLYOVERS = [4620, 5480, 6620, 12700, 14150, 15900, 17480];
/** Lane-signal gantries, one every 400 m where nothing else spans the road. */
const SIGNALS = Array.from({ length: COUNT / 2 }, (_, i) => i * 400 + 300).filter((s) => !(s > TUNNEL.start - 100 && s < TUNNEL.end + 100) && ![...FLYOVERS, ...GANTRIES].some((x) => Math.abs(x - s) < 90));
/** Everything the car passes under: where, and how hard the air hits back. */
export const SPANS: readonly (readonly [s: number, power: number])[] = [...SIGNALS.map((s) => [s, 0.45] as const), ...GANTRIES.map((s) => [s, 0.65] as const), ...FLYOVERS.map((s) => [s, 1.1] as const), [TUNNEL.start, 1.3], [TUNNEL.end, 1.3]];
/** Outer edge of the far carriageway. */
const FAR = -(EDGE + OPPOSITE);
/** Mirrors a lateral distance to the outer edge of the far carriageway. */
const out = (m: number, d: number): number => (m > 0 ? d : -d - OPPOSITE);

const ROAD_COLOR = /* glsl */ `
  vec2 aa=max(fwidth(vRoad.xz),vec2(.004));
  vec2 rp=vec2(vrFold(vRoad.x),mod(vRoad.z,1200.));
  float fine=vrNoise(rp*vec2(9.,9.)), big=vrFbm(rp*vec2(.13,.035)), mid=vrFbm(rp*vec2(.9,.22)+31.);
  diffuseColor.rgb*=mix(.66,1.30,big)*mix(.86,1.12,mid);
  // Repaired rectangles, one candidate per lane and 22 m.
  float lane=floor(rp.x/3.65+2.), cell=floor(rp.y/24.); float pick=vrHash(vec2(lane,cell));
  vec2 lp=vec2(fract(rp.x/3.65+2.)*3.65,fract(rp.y/24.)*24.);
  vec4 pr=vec4(.35+pick*.5,2.+vrHash(vec2(cell,lane))*7.,3.2-pick*.4,11.+vrHash(vec2(cell+5.,lane))*9.);
  float inPatch=step(.80,pick)*smoothstep(-aa.x,aa.x,min(lp.x-pr.x,pr.z-lp.x))*smoothstep(-aa.y,aa.y,min(lp.y-pr.y,pr.w-lp.y));
  float seam=step(.80,pick)*(1.-smoothstep(.03,.03+aa.x*1.5,abs(min(min(lp.x-pr.x,pr.z-lp.x),min(lp.y-pr.y,pr.w-lp.y)))))*min(1.,.06/aa.x);
  diffuseColor.rgb*=mix(1.,.60+.25*vrHash(vec2(cell,9.)),inPatch); diffuseColor.rgb*=1.-.45*seam;
  // Darker, polished tyre paths.
  float lx=abs(abs(fract(rp.x/3.65+2.)-.5)*3.65-.82);
  float track=exp(-lx*lx*9.)*step(abs(rp.x),7.3)*(.55+.45*mid);
  diffuseColor.rgb*=1.-.30*track;
  float drip=exp(-pow((fract(rp.x/3.65+2.)-.5)*3.65,2.)*14.)*step(abs(rp.x),7.3)*vrNoise(rp*vec2(2.,.5)); diffuseColor.rgb*=1.-.22*drip;
  // Expansion joints on the bridges.
  float bridge=max(step(vRoad.z,${DISTRICTS.freight}.),step(${DISTRICTS.span}.,vRoad.z)); float jy=abs(fract(rp.y/50.+.5)-.5)*50.;
  float joint=bridge*(1.-smoothstep(.10,.10+aa.y,jy))*min(1.,.2/aa.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05),joint*.8);
  // Drains along the shoulder.
  float dr=step(9.05,abs(rp.x))*step(abs(rp.x),9.45)*step(abs(fract(rp.y/25.)-.5)*25.,.35); diffuseColor.rgb*=1.-dr*(.55+.35*step(.5,fract(rp.y*12.)));
  // Grooves cut across the shoulder, seams across the deck and rubber left by braking: close detail that rushes under the car.
  float ed=abs(rp.x); float groove=step(7.72,ed)*step(ed,8.14)*step(fract(rp.y/.9),.45); groove=mix(groove,step(7.72,ed)*step(ed,8.14)*.45,smoothstep(.25,.8,aa.y)); diffuseColor.rgb*=1.-.55*groove;
  float ty=abs(fract(rp.y/12.5+.31)-.5)*12.5; float tar=(1.-smoothstep(.045,.045+aa.y*1.2,ty+(vrNoise(vec2(rp.x*1.7,floor(rp.y/12.5+.31)*7.))-.5)*.10))*min(1.,.11/aa.y)*step(ed,9.); diffuseColor.rgb*=1.-.62*tar;
  float sc=vrHash(vec2(lane,floor(rp.y/60.)+3.)), sy=fract(rp.y/60.)*60.; float skid=step(.72,sc)*exp(-lx*lx*90.)*smoothstep(4.,9.,sy)*smoothstep(14.+sc*30.,10.+sc*26.,sy)*step(ed,7.3); diffuseColor.rgb*=1.-.5*skid;
  // Lane paint, filtered analytically so it survives grazing angles.
  float pw=0.; float ax=abs(rp.x);
  pw=clamp((.085-abs(ax-7.38))/aa.x+.5,0.,1.)*min(1.,.17/aa.x);
  float dash=step(fract(rp.y/12.),.27); float dashSoft=mix(dash,.27,smoothstep(2.,9.,aa.y));
  float dx=min(abs(rp.x),abs(ax-3.65)); pw=max(pw,clamp((.075-dx)/aa.x+.5,0.,1.)*min(1.,.15/aa.x)*dashSoft);
  float wear=smoothstep(.30,.62,vrFbm(rp*vec2(5.,1.6)+3.)*.75+fine*.32); pw*=mix(.52,1.,wear);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.60,.57),pw);
  // Reflective studs in the gaps between the dashes.
  float stud=(1.-smoothstep(.055,.055+aa.x,dx))*(1.-smoothstep(.07,.07+aa.y,abs(fract(rp.y/12.+.365)-.5)*12.))*min(1.,.13/aa.x)*min(1.,.16/aa.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.3,1.2,1.),stud);
  float damp=smoothstep(.60,.72,vrFbm(rp*vec2(.22,.045)+70.))*(1.-vrTunnel(vRoad.z))*.8;
  diffuseColor.rgb*=1.-.42*damp*(1.-pw);
`;
const ROAD_ROUGH = /* glsl */ `
  roughnessFactor=mix(roughnessFactor*1.02+.12*(fine-.5),.74,.3);
  roughnessFactor-=.10*track; roughnessFactor=mix(roughnessFactor,.50,pw); roughnessFactor=mix(roughnessFactor,.23,damp*(1.-pw*.6)); roughnessFactor=mix(roughnessFactor,.35,joint);
  roughnessFactor=clamp(roughnessFactor,.16,1.);
`;
/** Panel joints, run-off streaks and painted blocks on the walls beside the road. */
const WALL_SIDE = /* glsl */ `{ float low=step(vRoad.y,.905)*step(abs(vRoad.x),11.2); float wz=fwidth(vRoad.z); float jo=abs(fract(vRoad.z/5.)-.5)*5.; float jn=smoothstep(2.5-.035-wz,2.5-.02,jo)*min(1.,.08/wz);
  diffuseColor.rgb*=1.-low*.62*jn; float run=smoothstep(.55,.85,vrNoise(vec2(vRoad.z*2.6,1.)))*smoothstep(.1,.9,vRoad.y); diffuseColor.rgb*=1.-low*.30*run;
  float bk=smoothstep(-wz,wz,1.25-abs(fract(vRoad.z/10.+.25)-.5)*10.)*smoothstep(.40,.42,vRoad.y)*smoothstep(.80,.78,vRoad.y)*low*(.72+.28*vrNoise(vRoad.zy*vec2(3.,9.))); vec3 pc=mod(floor(vRoad.z/10.+.25),2.)<.5?vec3(.66,.65,.60):vec3(.62,.20,.05); diffuseColor.rgb=mix(diffuseColor.rgb,pc,bk*.72); }`;
const LAND = /* glsl */ `{ vec2 g=vRoad.xz; float big=vrFbm(g*vec2(.021,.013)), mid=vrFbm(g*.11+9.), fine=vrNoise(g*vec2(2.3,1.9)); float near=1.-smoothstep(.15,1.2,max(fwidth(g.x),fwidth(g.y)));
  vec3 grass=mix(vec3(.060,.085,.028),vec3(.115,.125,.045),smoothstep(.35,.65,mid)); grass=mix(grass,vec3(.19,.165,.080),smoothstep(.52,.72,big)*.7); grass=mix(grass,vec3(.13,.10,.07),smoothstep(.66,.80,mid)*.8);
  diffuseColor.rgb=grass*(1.-.45*near*(fine-.35))*(.85+.3*vrNoise(g*.5)); }`;
const TILES = /* glsl */ `
  float hh=vRoad.y; vec2 tq=vec2(vRoad.z/.6,hh/.3); vec2 tw=fwidth(tq); vec2 tg=abs(fract(tq)-.5);
  float line=max(smoothstep(.5-.03-tw.x,.5-.02,tg.x)*clamp(1.-tw.x*2.,0.,1.),smoothstep(.5-.05-tw.y,.5-.03,tg.y)*clamp(1.-tw.y*2.,0.,1.));
  float tiled=step(hh,3.6)*step(9.4,abs(vRoad.x));
  vec3 tile=mix(vec3(.62,.60,.54),vec3(.10,.17,.20),step(1.0,hh)*step(hh,1.6)); tile*=.86+.2*vrHash(floor(tq));
  tile*=mix(.62,1.,smoothstep(.0,2.2,hh))*(.8+.3*vrNoise(vec2(vRoad.z*.12,hh)));
  diffuseColor.rgb=mix(vec3(.16,.155,.145)*(.7+.5*vrFbm(vec2(vRoad.z*.3,vRoad.x+hh))),tile*(1.-.45*line),tiled);
`;

export interface RoadWorld { group: THREE.Group; update(s: number, quality: Quality): void; setAnisotropy(n: number): void; /** Lamp reflections on the road and tunnel tiles. */ setReflections(on: boolean): void; }

export function createRoadWorld3D(road: SurfaceMaps, wall: SurfaceMaps, quality: Quality): RoadWorld {
  const spec = { on: quality.lampSpecular };
  const roadMat = patchRoad(new THREE.MeshStandardMaterial({ map: road.map, normalMap: road.normalMap, roughnessMap: road.roughnessMap, normalScale: new THREE.Vector2(0.9, 0.9), color: C(1.25, 1.27, 1.32) }),
    { key: 'road', color: ROAD_COLOR, rough: ROAD_ROUGH }, spec);
  const wallMat = patchRoad(new THREE.MeshStandardMaterial({ map: wall.map, normalMap: wall.normalMap, roughnessMap: wall.roughnessMap }), {
    key: 'wall', color: 'float g=dot(diffuseColor.rgb,vec3(.33)); diffuseColor.rgb=mix(vec3(g),diffuseColor.rgb,.22)*vec3(.95,.97,1.); diffuseColor.rgb*=.62+.5*vrFbm(vec2(vRoad.z*.21,vRoad.y*1.3+vRoad.x)); diffuseColor.rgb*=1.-.45*exp(-max(vRoad.y,0.)*6.)*step(abs(vRoad.x),10.2); { float high=step(1.6,vRoad.y); vec2 b=vec2(vRoad.z/6.,vRoad.y/2.4); b.x+=.5*mod(floor(b.y),2.); vec2 e=abs(fract(b)-.5),w=fwidth(b)*1.2; float joint=max(smoothstep(.5-.012-w.x,.5-.006,e.x)*clamp(1.-w.x*3.,0.,1.),smoothstep(.5-.03-w.y,.5-.015,e.y)*clamp(1.-w.y*3.,0.,1.)); diffuseColor.rgb*=mix(1.,(.80+.34*vrHash(floor(b)))*(1.-.55*joint),high); }' + WALL_SIDE,
  }, { on: false });
  const partMat = patchRoad(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'part', defines: { VR_MAT: '' } }, { on: false });
  const tileMat = patchRoad(new THREE.MeshStandardMaterial({ roughness: 0.38 }), { key: 'tile', color: TILES, rough: 'roughnessFactor=mix(.85,.30+.4*line,tiled);' }, spec);
  // Grass with dry patches and bare soil. It has no gloss, or a low sun would turn whole hills to sand.
  const landMat = patchRoad(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.6 }), { key: 'land', color: LAND, normal: 'normal=normalize(normal+(viewMatrix*vec4(vrNoise(vRoad.xz*1.7)-.5,0.,vrNoise(vRoad.zx*1.9)-.5,0.)).xyz*.55*(1.-smoothstep(.2,1.4,fwidth(vRoad.z))));' }, { on: false });

  const group = new THREE.Group();
  const sections: { near: THREE.Mesh[]; far: THREE.Mesh[] }[] = [];
  for (let i = 0; i < COUNT; i++) {
    const s0 = i * SECTION, s1 = s0 + SECTION;
    const near: THREE.Mesh[] = [], far: THREE.Mesh[] = [];
    const add = (b: RoadBuilder, m: THREE.Material, list: THREE.Mesh[], cast = true): void => {
      if (b.empty) return;
      const mesh = new THREE.Mesh(b.build(), m); mesh.receiveShadow = true; mesh.castShadow = cast; mesh.matrixAutoUpdate = false; group.add(mesh); list.push(mesh);
    };
    const surface = new RoadBuilder(false);
    surface.sweep([[-EDGE - 0.02, 0], [-3.65, 0], [3.65, 0], [EDGE + 0.02, 0]], s0, s1, 5);
    for (const [a, b] of [[s0, Math.min(s1, TUNNEL.start)], [Math.max(s0, TUNNEL.end), s1]] as const) if (b > a && !(a >= TUNNEL.start && b <= TUNNEL.end)) surface.sweep([[FAR - 0.02, 0], [-OPPOSITE - 3.65, 0], [-OPPOSITE + 3.65, 0], [EDGE - OPPOSITE + 0.02, 0]], a, b, 10);
    add(surface, roadMat, far, false);
    const walls = new RoadBuilder(false), parts = new RoadBuilder(), tiles = new RoadBuilder(false);
    // Portals fall inside a section, so those sections are built in two halves.
    const cuts = [s0, ...[TUNNEL.start, TUNNEL.end].filter((t) => t > s0 && t < s1), s1];
    for (let k = 0; k + 1 < cuts.length; k++) buildSection(i, cuts[k]!, cuts[k + 1]!, walls, parts, tiles);
    add(walls, wallMat, far); add(tiles, tileMat, far); add(parts, partMat, near);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const land = buildLand(cuts[k]!, cuts[k + 1]!); if (!land) continue;
      const mesh = new THREE.Mesh(land, landMat); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; group.add(mesh); far.push(mesh); }
    sections.push({ near, far });
  }
  const scenery: { mesh: THREE.Object3D; s: number; reach: number }[] = [...createBuildings(), ...createContainers(partMat), ...createSigns(), ...createPosters(BOARDS), ...createTrees()];
  for (const e of scenery) { group.add(e.mesh); e.mesh.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material instanceof THREE.MeshBasicMaterial)) o.castShadow = o.receiveShadow = true; }); }
  // Walls are open shells, so both of their sides must stop the light.
  for (const m of [wallMat, tileMat]) m.shadowSide = THREE.DoubleSide;
  group.add(createDistantBridge());

  return {
    group,
    setReflections(on) {
      if (spec.on === on) return; spec.on = on;
      for (const m of [roadMat, tileMat]) { const { VR_LAMP_SPEC: _, ...rest } = (m.defines ?? {}) as Record<string, string>; m.defines = on ? { ...rest, VR_LAMP_SPEC: '' } : rest; m.needsUpdate = true; }
    },
    setAnisotropy(n) { for (const t of [...Object.values(road), ...Object.values(wall)] as THREE.Texture[]) if (t.anisotropy !== n) { t.anisotropy = n; t.needsUpdate = true; } },
    update(s, q) {
      const inside = s > TUNNEL.start + 60 && s < TUNNEL.end - 420;
      sections.forEach((sec, i) => {
        const rel = deltaS(s, i * SECTION + SECTION / 2);
        // Bends in the tunnel hide everything past the far portal.
        const reach = inside ? 700 : 1e9;
        const n = rel > -260 && rel < Math.min(q.furniture, reach), f = rel > -320 && rel < Math.min(q.scenery, reach);
        for (const m of sec.near) m.visible = n;
        for (const m of sec.far) m.visible = f;
      });
      for (const e of scenery) { const rel = deltaS(s, e.s); e.mesh.visible = !inside && rel > -320 && rel < Math.min(e.reach, q.scenery); }
    },
  };
}

function buildSection(index: number, s0: number, s1: number, walls: RoadBuilder, parts: RoadBuilder, tiles: RoadBuilder): void {
  const mid = (s0 + s1) / 2, tunnel = mid > TUNNEL.start && mid < TUNNEL.end, water = mid < DISTRICTS.freight || mid > DISTRICTS.span, city = mid > DISTRICTS.towers && mid < DISTRICTS.span;
  const rng = new Rng(9000 + index);
  const barrier: Profile = [[EDGE, -0.02], [EDGE + 0.05, 0.08], [EDGE + 0.2, 0.34], [EDGE + 0.27, 0.9], [EDGE + 0.5, 0.9], [EDGE + 0.62, -0.1]];
  const fascia: Profile = [[EDGE + 0.62, -0.1], [EDGE + 0.75, -0.35], [EDGE + 0.72, -1.7], [EDGE - 1.6, -2.3]];
  const far = (p: Profile): Profile => p.map(([d, h]) => [out(-1, d), h] as const).reverse();
  walls.sweep(barrier, s0, s1, 10);
  // The median: one solid concrete wall between the carriageways, lower than a car's roof so oncoming lamps show over it.
  const M0 = -EDGE, M1 = EDGE - OPPOSITE; walls.sweep([[M1, -0.02], [M1 + 0.06, 0.1], [M1 + 0.22, 0.36], [M1 + 0.32, 0.9], [M0 - 0.32, 0.9], [M0 - 0.22, 0.36], [M0 - 0.06, 0.1], [M0, -0.02]], s0, s1, 10);
  if (!tunnel) { walls.sweep(far(barrier), s0, s1, 20); if (water) { walls.sweep(fascia, s0, s1, 20); walls.sweep(far(fascia), s0, s1, 20); } }

  // Reflectors every 10 m mark both edges. They are what makes speed readable at night.
  for (let s = s0 + 5; s < s1; s += 10) { parts.box(s, EDGE + 0.225, 0.62, 0.12, 0.05, 0.1, AMBER, 0.4, 0, 2.6, false); parts.box(s, M0 - 0.29, 0.62, 0.12, 0.05, 0.1, C(1, 0.36, 0.06), 0.4, 0, 2.6, false); }

  if (tunnel) {
    const W = TUNNEL.halfWidth, H = TUNNEL.height;
    const from = Math.max(s0, TUNNEL.start), to = Math.min(s1, TUNNEL.end);
    tiles.sweep([[W, 0], [W, 4.5], [W - 1.1, 5.9], [W - 3.2, H], [-W + 3.2, H], [-W + 1.1, 5.9], [-W, 4.5], [-W, 0]], from, to, 10);
    for (let s = Math.ceil(from / STRIP.spacing) * STRIP.spacing; s < to; s += STRIP.spacing) for (const m of [-1, 1]) {
      parts.box(s, m * STRIP.offset, STRIP.height + 0.12, 5.4, 0.46, 0.16, DARK, 0.5, 0.4);
      parts.box(s, m * STRIP.offset, STRIP.height + 0.06, 5.1, 0.3, 0.07, WHITE, 0.4, 0, 4.2);
    }
    for (const m of [-1, 1]) { parts.sweep(m > 0 ? [[W - 0.35, 4.1], [W - 0.05, 4.1]] : [[-W + 0.05, 4.1], [-W + 0.35, 4.1]], from, to, 25, 4, STEEL, 0.5, 0.6); }
    // Emergency bay: recessed door, phone cabinet and a lit sign.
    const e = s0 + 70;
    if (e < to && e > from) {
      parts.box(e, W - 0.04, 0.9, 5.2, 0.16, 3, C(0.05, 0.30, 0.17), 0.5);
      parts.box(e, W - 0.12, 0.9, 1.3, 0.12, 2.2, C(0.55, 0.56, 0.52), 0.5);
      parts.box(e + 1.9, W - 0.2, 1.3, 0.6, 0.25, 0.9, C(0.75, 0.22, 0.02), 0.5);
      parts.box(e, W - 0.22, 4.0, 1.5, 0.3, 0.55, C(0.10, 1, 0.42), 0.5, 0, 2.2);
    }
    if (s1 - s0 > 60) for (const m of [-1.6, 1.6]) { parts.tube([s0 + 30, m, 5.55], [s0 + 34.5, m, 5.55], 0.55, 0.55, 14, C(0.42, 0.43, 0.44), 0.4, 0.7); parts.tube([s0 + 30.3, m, 5.55], [s0 + 34.2, m, 5.55], 0.42, 0.42, 10, DARK, 0.9, 0); }
    return;
  }

  // Safety rail and posts above the outer parapets.
  for (const m of [-1, 1]) {
    const d = out(m, EDGE + 0.4), step = m > 0 ? 2.5 : 5;
    for (const h of [1.12, 1.36]) for (let s = s0; s < s1 - 1; s += 100) parts.tube([s, d, h], [Math.min(s1, s + 100), d, h], 0.045, 0.045, m > 0 ? 5 : 3, STEEL);
    for (let s = s0 + 1.25; s < s1; s += step) parts.box(s, d, 0.88, 0.08, 0.1, 0.52, STEEL, 0.5, 0.7, 0, false);
  }
  // Lamps: single arms on the right, double arms from the median half a spacing on.
  const POST = C(0.16, 0.17, 0.19), H = LAMP.height, half = LAMP.spacing / 2, med = -OPPOSITE / 2;
  const arm = (s: number, from: number, to: number): void => {
    const m = Math.sign(to - from); parts.tube([s, from, H - 1.2], [s, to - m * 1.6, H + 0.12], 0.07, 0.06, 6, POST); parts.tube([s, to - m * 1.6, H + 0.12], [s, to - m * 0.4, H + 0.2], 0.06, 0.05, 6, POST);
    parts.box(s, to, H + 0.1, 0.34, 1.05, 0.15, C(0.10, 0.105, 0.12), 0.4, 0.5); parts.box(s, to, H + 0.05, 0.24, 0.85, 0.055, lampTint(s), 0.4, 0, 11);
  };
  for (let k = Math.ceil(s0 / half); k * half < s1; k++) {
    const s = k * half; if (inTunnel(s)) continue;
    if (k % 2 === 0) { parts.tube([s, EDGE + 0.42, 0.6], [s, EDGE + 0.42, H - 1.2], 0.12, 0.075, 7, POST); arm(s, EDGE + 0.42, LAMP.offset); }
    else { parts.tube([s, med, 0.8], [s, med, H - 1.2], 0.14, 0.09, 7, POST); arm(s, med, -LAMP.offset); arm(s, med, LAMP.offset - OPPOSITE); }
  }
  // Anti-dazzle blades along the median. Their flicker is the strongest measure of speed on a real motorway.
  for (let s = Math.ceil(s0 / 4) * 4; s < s1; s += 4) parts.box(s, med, 0.88, 0.05, 0.34, 0.62, C(0.05, 0.16, 0.10), 0.6, 0, 0, false);
  // Marker posts on the outer wall, one every 20 m.
  for (let s = Math.ceil(s0 / 20) * 20 + 7; s < s1; s += 20) { parts.box(s, EDGE + 0.3, 0.88, 0.07, 0.12, 0.62, C(0.62, 0.62, 0.58), 0.5, 0, 0, false); parts.box(s, EDGE + 0.26, 1.32, 0.09, 0.14, 0.12, AMBER, 0.4, 0, 3.2, false); }
  // Lane-signal gantries. Passing under something is felt as much as seen.
  for (const s of SIGNALS) if (s >= s0 && s < s1) {
    const y = 6.7; for (const d of [med, EDGE + 0.42]) parts.box(s, d, 0.6, 0.32, 0.32, y + 0.4, POST, 0.5, 0.5);
    for (const h of [0, 0.7]) parts.box(s, (med + EDGE + 0.42) / 2, y + h, 0.16, EDGE + 0.42 - med, 0.14, POST, 0.5, 0.5);
    for (const d of LANE_CENTERS) { parts.box(s - 0.12, d, y - 0.16, 0.2, 1.0, 1.0, DARK, 0.5, 0.3); parts.box(s - 0.24, d, y + 0.02, 0.05, 0.16, 0.62, C(0.10, 1, 0.42), 0.4, 0, 2.6); for (const e of [-0.17, 0.17]) parts.box(s - 0.24, d + e, y + 0.06, 0.05, 0.16, 0.2, C(0.10, 1, 0.42), 0.4, 0, 2.6); }
  }
  // Piers under the deck.
  if (water) for (let s = s0 + 25; s < s1; s += 50) for (const d of [5.2, -5.2, -16, -26]) parts.box(s, d, -34, 2.2, 2.6, 32, CONCRETE, 0.95, 0, 0, false);

  // Cut stone climbs towards the portals.
  const cut = (s: number): number => Math.max(smooth(TUNNEL.start - 520, TUNNEL.start, s) * 10.5, smooth(TUNNEL.end + 320, TUNNEL.end, s) * 10.5);
  if (s1 > TUNNEL.start - 520 && s0 < TUNNEL.end + 330) {
    const a = Math.max(s0, TUNNEL.start - 520), b = Math.min(s1, TUNNEL.end + 320);
    const shape = (m: number) => (s: number): Profile => { const h = cut(s); const p: Profile = [[EDGE + 0.62, -0.3], [EDGE + 0.95, h * 0.5], [EDGE + 1.3, h], [EDGE + 1.95, h + 0.05]]; return m > 0 ? p : far(p); };
    if (b > a) for (const [x, y] of [[a, Math.min(b, TUNNEL.start)], [Math.max(a, TUNNEL.end), b]] as const) if (y - x > 1) for (const m of [-1, 1]) walls.sweep(shape(m), x, y, 10);
  }
  for (const [ps, dir] of [[TUNNEL.start, -1], [TUNNEL.end, 1]] as const) if (dir < 0 ? ps === s1 : ps === s0) portal(walls, parts, ps, dir);

  // Flyovers cross the docks and the city.
  for (const x of FLYOVERS) if (x >= s0 && x < s1) flyover(walls, parts, x);
  if (mid > DISTRICTS.freight && mid < DISTRICTS.approach && index % 5 < 2) for (let s = s0 + 2; s < s1; s += 4) { const d = out(-1, EDGE + 0.45); parts.box(s, d, 0.9, 0.14, 0.14, 3.1, DARK, 0.5, 0.6); parts.box(s + 2, d, 1.45, 3.8, 0.05, 2.5, rng.next() < 0.1 ? C(0.12, 0.10, 0.09) : C(0.075, 0.10, 0.115), 0.35, 0.2); }
  if (city && index % 4 === 1) for (let s = s0 + 2; s < s1; s += 4) { parts.box(s, EDGE + 0.45, 0.9, 0.12, 0.12, 2.3, STEEL, 0.4, 0.8); parts.box(s + 2, EDGE + 0.45, 1.5, 3.8, 0.04, 1.6, C(0.05, 0.10, 0.12), 0.08, 0.4); }
  // Lit posters in the city. The faces are hung by createPosters.
  if (city) for (const m of [-1, 1]) if (rng.next() < 0.8) {
    const s = s0 + rng.range(20, 180), d = out(m, EDGE + 7), poster = rng.int(5); BOARDS.push([s - 0.32, d, 13, poster]);
    for (const x of [-3.4, -1.1, 1.1, 3.4]) parts.box(s - 0.9, d + x, 15.7, 1.3, 0.12, 0.1, DARK, 0.5, 0.4);
    parts.tube([s, d, -7], [s, d, 11], 0.35, 0.3, 6, POST); parts.box(s, d, 10.5, 0.5, 9, 5, DARK, 0.5, 0.3); 
  }
  if (mid > DISTRICTS.span) for (const y of [20700, 22400]) pylon(parts, y, s0, s1);
  if (mid < DISTRICTS.freight && index % 2 === 0) parts.box(s0 + 40, EDGE + 0.5, 1.4, 0.7, 0.5, 1.2, C(0.35, 0.36, 0.34), 0.6, 0.3); // service cabinet
}

function flyover(walls: RoadBuilder, parts: RoadBuilder, f: number): void {
  const c = -OPPOSITE / 2; walls.box(f, c, 7.6, 12, 150, 1.5, CONCRETE, 0.9); for (const e of [-5.9, 5.9]) walls.box(f + e, c, 9.1, 0.3, 150, 1, CONCRETE);
  for (const d of [EDGE + 3.4, out(-1, EDGE + 3.4)]) { walls.box(f, d, -14, 3, 2, 21.6, CONCRETE); parts.box(f, d, 6.9, 10.5, 3, 0.7, CONCRETE, 0.9); }
  for (const d of [-6, 0, 6, -OPPOSITE - 6, -OPPOSITE + 6]) parts.box(f, d, 7.5, 0.35, 1.2, 0.1, C(1, 0.55, 0.2), 0.4, 0, 6);
  for (let k = -70; k <= 60; k += 10) { parts.box(f - 6.1, c + k, 9.7, 0.06, 0.3, 0.14, AMBER, 0.4, 0, 2); if (k % 30 === 10) { parts.tube([f, c + k, 9], [f, c + k, 17], 0.1, 0.07, 5, STEEL); parts.box(f, c + k, 17, 1.4, 0.3, 0.12, C(1, 0.7, 0.4), 0.4, 0, 9); } }
}

function portal(walls: RoadBuilder, parts: RoadBuilder, s: number, dir: number): void {
  const at = s + dir * 0.6, W = TUNNEL.halfWidth, H = TUNNEL.height, c = -OPPOSITE / 2, wide = 2 * W + OPPOSITE + 16;
  walls.box(at, c, H, 1.6, wide, 5.6, CONCRETE); walls.box(at + dir * 0.5, c, H + 4.9, 2.4, wide + 1, 0.8, CONCRETE);
  for (const m of [-1, 1]) { walls.box(at, out(m, W + 4.02), -1, 1.6, 8, H + 1, CONCRETE); walls.box(at + dir * 0.4, out(m, W + 0.55), -1, 1.4, 1, H + 1.6, CONCRETE); }
  walls.box(at, c, -1, 1.6, OPPOSITE - 2 * W, H + 1.2, CONCRETE);
  // The far bore: a dark mouth with its own lit frame.
  parts.box(at - dir * 0.6, -OPPOSITE, 0, 0.4, 2 * W, H, C(0.03, 0.028, 0.024), 1, 0, 0.6);
  for (const d of [0, -OPPOSITE]) { parts.box(at + dir * 0.95, d, H + 0.05, 0.12, 2 * W, 0.12, WHITE, 0.4, 0, 3.2); for (const m of [-1, 1]) parts.box(at + dir * 0.95, d + m * (W + 0.02), 0.9, 0.12, 0.1, H - 0.9, WHITE, 0.4, 0, 2.4); }
}

/** Cable-stayed tower. Each section only adds the cables anchored inside it. */
function pylon(b: RoadBuilder, y: number, s0: number, s1: number): void {
  const pale = C(0.40, 0.42, 0.45), top = 92, mid = -OPPOSITE / 2;
  if (y >= s0 && y < s1) {
    for (const m of [-1, 1]) {
      b.tube([y, mid + m * 24.5, -30], [y, mid + m * 23, 34], 2.3, 1.8, 8, pale, 0.7, 0.1); b.tube([y, mid + m * 23, 34], [y, mid + m * 6, top], 1.8, 1.1, 8, pale, 0.7, 0.1);
      b.box(y, mid + m * 6, top, 0.6, 0.6, 0.8, C(1, 0.04, 0.02), 0.5, 0, 9); b.box(y, mid + m * 21.6, 2.2, 1.2, 0.3, 0.3, C(0.7, 0.85, 1), 0.5, 0, 5);
    }
    b.box(y, mid, 10.4, 2.4, 46, 2.2, pale, 0.7, 0.1); b.box(y, mid, 46, 2.2, 38, 2, pale, 0.7, 0.1); b.box(y, mid, top - 5, 2, 13, 3, pale, 0.7, 0.1);
  }
  for (let k = 1; k <= 20; k++) for (const e of [-1, 1]) {
    const s = y + e * (18 + k * 17); if (s < s0 || s >= s1) continue;
    for (const m of [-1, 1]) b.tube([s, out(m, EDGE + 0.9), 0.4], [y, mid + m * (9 - k * 0.12), 42 + k * 2.3], 0.1, 0.1, 4, C(0.55, 0.58, 0.62), 0.5, 0.3);
  }
}

/** Ground either side of the deck, in road space. Null over open water. */
function buildLand(s0: number, s1: number): THREE.BufferGeometry | null {
  if (s1 <= DISTRICTS.freight - 200 || s0 >= DISTRICTS.span + 100) return null;
  const b = new RoadBuilder(false);
  // Lateral distances on the left are measured from the far carriageway's own edge.
  const height = (s: number, d: number): number => {
    const a = d < -OPPOSITE / 2 ? -d - OPPOSITE : Math.abs(d);
    const shore = Math.max(smooth(DISTRICTS.freight, DISTRICTS.freight - 200, s), smooth(DISTRICTS.span - 120, DISTRICTS.span + 100, s));
    const hill = smooth(TUNNEL.start - 560, TUNNEL.start, s) * smooth(TUNNEL.end + 460, TUNNEL.end, s), rise = smooth(DISTRICTS.approach, TUNNEL.start - 700, s) * smooth(DISTRICTS.towers, TUNNEL.end + 300, s);
    const bump = Math.sin(s * 0.013 + d * 0.02) * 4 + Math.sin(s * 0.031 - d * 0.045 + 2) * 2.2;
    const flat = -0.9 - smooth(12, 30, a) * 5.6 * (1 - rise) - smooth(210, 460, a) * 30 * (1 - rise) + rise * smooth(16, 170, a) * (15 + bump), high = 10.2 + smooth(12, 120, a) * 26 + bump * smooth(14, 70, a) * 1.4 - smooth(260, 460, a) * 30;
    return flat + (high - flat) * hill - shore * 26;
  };
  const cover = s0 >= TUNNEL.start && s1 <= TUNNEL.end + 0.1;
  const rows = (list: number[]): void => { b.sweep((s) => list.map((d) => [d, height(s, d) + (cover && d > -36 && d < 13 ? 1.4 : 0)] as const), s0, s1, 40, 20, undefined, 1, 0, 0, true); };
  const side = [11.2, 14, 22, 40, 75, 130, 200, 300, 470], left = side.map((d) => -d - OPPOSITE).reverse();
  if (cover) rows([...left, -OPPOSITE / 2, ...side]);
  else { rows(side); rows(left); }
  const g = b.build(); g.computeVertexNormals();
  return g;
}
