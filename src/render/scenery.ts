import * as THREE from 'three';
import { DISTRICTS, OPPOSITE, TUNNEL } from '../config/graphics';
import { Rng } from '../sim/math';
import { sampleRoad } from '../sim/road';
import { RoadBuilder, roadMatrix } from './builder';
import { NOISE, SUN_DIR, patchRoad, shared } from './glsl';
import { WATER_Y } from './sky';

export interface SceneryItem { mesh: THREE.Object3D; s: number; reach: number; }
const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);

/** What a building is. The whole part of its seed carries this to the shader. */
const TOWER = 0, PODIUM = 1, SHED = 2, PLANT = 3;

/**
 * Facades drawn in the shader from real metres: curtain walls of mirrored glass, window grids set deep in stone, long ribbons of
 * glass between floor slabs, flats with balconies, shop podiums and corrugated sheds. Glass mirrors the same sky the player sees.
 */
function facadeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, envMapIntensity: 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = shared.uGlow; sh.uniforms.uTimeOfDay = shared.uTimeOfDay;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSize; varying vec3 vF; flat varying vec3 vN2; flat varying vec4 vS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=(position+vec3(.5,0.,.5))*aSize.xyz; vN2=normal; vS=aSize;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vF; flat varying vec3 vN2; flat varying vec4 vS; uniform float uGlow,uTimeOfDay;\n${NOISE}\nfloat fGlass,fClear; vec2 fPane; vec3 fGlow,fTint;
      /** A bar from a to b on one axis, filtered so it never flickers. */
      float fBar(float x,float a,float b,float w){ return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.); }`)
      .replace('#include <color_fragment>', `
        float kind=floor(vS.w), seed=fract(vS.w), H=vS.y; float side=step(abs(vN2.y),.5);
        float turned=step(.5,abs(vN2.x)); float u=mix(vF.x,vF.z,turned), W=mix(vS.x,vS.z,turned), v=vF.y;
        vec2 px=max(fwidth(vec2(u,v)),1e-4); float style=fract(seed*7.31), shade=fract(seed*31.7);
        fGlass=0.; fClear=0.; fPane=vec2(0.); fGlow=vec3(0.); fTint=vec3(1.); vec3 shell=vec3(.3);
        // Cladding: limestone, sand, brick, white, slate and dark metal.
        float pick=fract(seed*53.9)*6.; vec3 stone=pick<1.?vec3(.46,.42,.36):pick<2.?vec3(.52,.47,.38):pick<3.?vec3(.27,.13,.09):pick<4.?vec3(.60,.60,.58):pick<5.?vec3(.20,.23,.27):vec3(.10,.11,.12);
        stone*=.85+.3*shade; float dirt=vrFbm(vec2(u*.10+seed*40.,v*.045)); float drips=vrNoise(vec2(u*1.3+seed*90.,v*.05));
        if(kind<.5){
          float glassy=step(style,.42), ribbon=step(.42,style)*step(style,.62), flats=step(.80,style);
          vec2 cell=glassy>.5?vec2(1.55,3.8):ribbon>.5?vec2(3.1,3.7):flats>.5?vec2(4.2,3.1):vec2(3.0,3.5);
          // Whole bays, centred, with a solid corner at each end.
          float edgeW=glassy>.5?.35:.9, bays=max(1.,floor((W-2.*edgeW)/cell.x)); cell.x=(W-2.*edgeW)/bays; float uu=u-edgeW, inside=fBar(uu,0.,W-2.*edgeW,px.x);
          vec2 q=vec2(uu,v)/cell, id=floor(q), f=(q-id)*cell; vec2 w=px*1.15;
          vec4 r=glassy>.5?vec4(.05,cell.x-.05,.62,3.72):ribbon>.5?vec4(-.1,cell.x+.1,1.05,3.05):flats>.5?vec4(.35,cell.x-.35,.12,2.5):vec4(.55,cell.x-.55,.8,2.95);
          float pane=fBar(f.x,r.x,r.y,w.x)*fBar(f.y,r.z,r.w,w.y); float cover=clamp((min(r.y,cell.x)-max(r.x,0.))/cell.x,0.,1.)*(r.w-r.z)/cell.y;
          float blur=smoothstep(.35,1.1,max(w.x/cell.x,w.y/cell.y)); pane=mix(pane,cover,blur); float roofline=smoothstep(H-1.6,H-1.5,v), ground=1.-smoothstep(12.,12.4,v);
          float win=pane*inside*side*(1.-roofline);
          // The window sits back in the wall: its top and one side lie in shade. The frame catches the light.
          float deep=glassy>.5?.10:ribbon>.5?.45:.38; float reveal=1.-.62*(1.-blur)*max(1.-smoothstep(0.,deep*1.6,r.w-f.y),(1.-glassy)*(1.-ribbon)*(1.-smoothstep(0.,deep,f.x-r.x)));
          float mid=(1.-glassy)*(1.-blur)*(1.-fBar(abs(f.x-cell.x*.5),.045,99.,w.x)); float frame=win*(1.-fBar(min(min(f.x-r.x,r.y-f.x),min(f.y-r.z,r.w-f.y)),.07,99.,min(w.x,w.y)))*(1.-blur); frame=max(frame,win*mid);
          vec3 metal=glassy>.5?mix(vec3(.30,.32,.34),vec3(.06,.065,.07),step(.5,shade)):vec3(.10,.10,.105);
          shell=glassy>.5?mix(stone,vec3(.16,.19,.22),.75):stone;
          // Slabs, storey lines and panel joints.
          float slab=fBar(f.y,-.02,.16,w.y)*(1.-blur); shell*=1.+(ribbon*.18-.22*(1.-ribbon))*slab; shell*=1.-.30*(1.-glassy)*(1.-blur)*fBar(f.y,3.42,3.52,w.y);
          if(flats>.5){ // Balconies: a pale slab, a glass rail and the shade they throw below.
            float bay=step(.5,fract((id.x+floor(shade*2.))*.5+.25)); float rail=bay*fBar(f.x,.15,cell.x-.15,w.x)*fBar(f.y,.0,1.05,w.y)*(1.-blur)*side*inside, ledge=bay*fBar(f.y,-.05,.17,w.y)*(1.-blur)*side; win*=1.-.72*rail; shell=mix(shell,vec3(.62,.62,.60),ledge); shell=mix(shell,vec3(.34,.42,.44),rail*.55*(1.-ledge)); reveal*=1.-.45*bay*(1.-blur)*smoothstep(1.5,3.,f.y); }
          shell*=mix(.80,1.08,dirt)*(1.-.16*smoothstep(.55,.9,drips)*(1.-glassy)); shell=mix(shell,shell*1.18+.02,roofline*fBar(v,H-1.6,H-1.1,px.y));
          // Lower floors: a taller lobby behind big panes.
          if(ground>.5){ float bw=W/max(1.,floor(W/6.)); float pf=mod(u,bw); float g=fBar(pf,.45,bw-.45,px.x)*fBar(v,0.,11.,px.y)*side; win=g; frame=g*(1.-fBar(abs(pf-bw*.5),.06,99.,px.x)); reveal=1.; fGlow+=g*vec3(1.,.72,.44)*(.20+.25*vrHash(vec2(floor(u/bw),seed*9.)))*(1.-frame); shell=stone*.8; id=vec2(floor(u/bw),0.); }
          // Behind the glass: blinds at different heights, people working late along a floor, screens.
          float one=vrHash(id+seed*53.), two=vrHash(id*1.7+seed*19.); float blind=step(.52,one)*step(1.-(two*.75),(f.y-r.z)/(r.w-r.z))*(1.-blur)+blur*.18;
          float run=vrHash(vec2(floor(id.x/5.)+seed*91.,id.y)), floorOn=vrHash(vec2(id.y,seed*17.)); float lit=mix(step(flats>.5?.62:.68,flats>.5?one*.9+.08:run*.6+floorOn*.4+(one-.5)*.25),.24,blur)*(1.-ground);
          vec3 lampc=mix(vec3(1.,.70,.42),vec3(.80,.90,1.),step(flats>.5?.9:.55,vrHash(vec2(floorOn*77.,seed))));
          fGlow+=lampc*win*(1.-frame)*lit*(.30+.70*two)*(.50+.45*clamp((f.y-r.z)/(r.w-r.z),0.,1.))*(1.-.45*blind)*.62;
          fTint=glassy>.5?(shade<.3?vec3(.62,.86,1.):shade<.55?vec3(.66,.95,.88):shade<.75?vec3(1.,.84,.66):vec3(.80,.88,.96)):vec3(.82,.90,.96);
          fGlass=win*(1.-frame); fClear=glassy>.5?.30:.10; fPane=(vec2(one,two)-.5)*(1.-blur)*(glassy>.5?.030:.018);
          vec3 room=mix(vec3(.022,.026,.030),vec3(.34,.33,.30),blind*(glassy>.5?.35:.7)); shell=mix(shell*mix(1.,reveal,.35*(1.-win)),mix(room*reveal,metal,frame/max(win,.001)),win);
          // A few coloured crowns, as on a modern waterfront.
          float crown=step(.74,fract(seed*13.7))*step(44.,H)*fBar(v,H-1.0,H-.55,px.y)*side; fGlow+=crown*mix(vec3(.1,.7,1.),mix(vec3(1.,.15,.45),vec3(1.,.75,.35),step(.66,fract(seed*5.1))),step(.33,fract(seed*5.1)))*2.4;
        } else if(kind<1.5){ // Shops and car parks along the street.
          float park=step(.62,style); float bw=W/max(1.,floor(W/(park>.5?8.:5.))); vec2 f=vec2(mod(u,bw),mod(v,3.4)); vec2 id=vec2(floor(u/bw),floor(v/3.4)); float top=fBar(v,H-1.1,H+1.,px.y);
          float open=park>.5?fBar(f.x,.25,bw-.25,px.x)*fBar(f.y,1.15,2.95,px.y):fBar(f.x,.5,bw-.5,px.x)*fBar(f.y,.7,2.9,px.y); open*=side*(1.-top);
          shell=stone*mix(.82,1.08,dirt)*(1.-.18*smoothstep(.55,.9,drips)); shell*=1.-.35*fBar(f.y,3.32,3.5,px.y)*side; shell=mix(shell,vec3(.55,.55,.53),top*.6);
          float frame=open*(1.-park)*(1.-fBar(abs(f.x-bw*.5),.05,99.,px.x)); if(park>.5) shell=mix(shell,vec3(.03)*(1.+f.y*.5),open); else { shell=mix(shell,mix(vec3(.03,.034,.038),vec3(.08),frame),open); fGlass=open*(1.-frame); fClear=.12; fPane=(vec2(vrHash(id+seed),vrHash(id+seed*3.))-.5)*.02; fTint=vec3(.84,.92,.98); }
          fGlow+=open*(park>.5?vec3(.75,.85,.80)*(.03+.15*smoothstep(1.9,2.9,f.y))*(.7+.6*vrHash(id+seed*3.)):vec3(1.,.74,.48)*(.16+.30*vrHash(id+seed*2.))*(.45+.55*smoothstep(.4,2.7,f.y))*step(.35,vrHash(id+seed*7.)));
          float sign=step(.35,shade)*fBar(u,W*.5-W*.17,W*.5+W*.17,px.x)*fBar(v,H-.92,H-.30,px.y)*side; float glyph=step(.32,vrHash(vec2(floor(u*2.2),seed*9.)))*fBar(fract(u*2.2),.14,.82,px.x*2.2); vec3 sc=shade<.55?vec3(1.,.22,.12):shade<.75?vec3(.2,.75,1.):vec3(1.,.85,.6); fGlow+=sign*glyph*sc*1.7; shell=mix(shell,sc*.5,sign*glyph);
        } else if(kind<2.5){ // Harbour sheds: ribbed steel, roller doors, a painted band and a strip of roof lights.
          vec3 paint=pick<1.5?vec3(.36,.40,.42):pick<3.?vec3(.44,.42,.37):pick<4.5?vec3(.16,.25,.33):vec3(.30,.33,.30); float rib=mix(.5+.5*sin(u*15.7),.5,clamp(px.x*3.,0.,1.)); shell=paint*(.80+.28*rib)*mix(.72,1.08,dirt)*(1.-.24*smoothstep(.6,.95,drips));
          float bay=W/max(1.,floor(W/11.)), bx=mod(u,bay); float door=step(.3,vrHash(vec2(floor(u/bay),seed*5.)))*fBar(bx,bay*.5-2.3,bay*.5+2.3,px.x)*(1.-smoothstep(5.3,5.4,v))*side; float slat=mix(step(.12,fract(v*2.8)),.88,clamp(px.y*5.,0.,1.)); shell=mix(shell,vec3(.52,.53,.52)*slat*(.8+.2*dirt),door);
          shell=mix(shell,vec3(.50,.10,.05)*step(.4,shade)+vec3(.05,.16,.34)*step(shade,.4),fBar(v,H-1.9,H-1.1,px.y)*side*.85); float strip=fBar(v,H-3.5,H-2.5,px.y)*fBar(fract(u/3.6),.06,.94,px.x/3.6)*side; shell=mix(shell,vec3(.10,.12,.13),strip); fGlow+=strip*vec3(1.,.74,.46)*.30; fGlass=strip; fClear=.1;
          fGlow+=side*vec3(1.,.58,.24)*.34*exp(-length(vec2(bx-bay*.5,(v-6.2)*.8))*.75)*step(v,6.4)*paint;
        } else { float lou=mix(step(.4,fract(v*2.5)),.6,clamp(px.y*4.,0.,1.)); shell=mix(vec3(.24,.25,.26),vec3(.09),lou*side*.8)*(.8+.4*shade); }
        // Roofs: gravel, with a paler kerb.
        shell=mix(vec3(.17,.17,.165)*(.7+.5*vrFbm(vF.xz*.6)),shell,side);
        fGlow+=(vec3(.040,.027,.017)*exp(-v/14.)+vec3(.004,.006,.011))*side*step(uTimeOfDay,1.5); shell*=mix(.72,1.,smoothstep(4.,26.,v)); if(uTimeOfDay<.5) shell*=.72;
        diffuseColor.rgb=shell;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.86,.22,fGlass);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=0.;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=fGlow*uGlow;
        if(fGlass>.01){ // Every pane hangs a little differently, so the mirrored sky breaks from one to the next.
          vec3 n=inverseTransformDirection(normal,viewMatrix), e=normalize(vVrView); vec3 t=normalize(cross(n,vec3(0.,1.,0.))+1e-5); n=normalize(n+t*fPane.x+vec3(0.,fPane.y,0.)); vec3 r=reflect(e,n);
          float F=mix(fClear,1.,pow(1.-clamp(abs(dot(n,e)),0.,1.),4.)*.85); float az=atan(r.x,r.z)*9.; float line=.05+.17*vrHash(vec2(floor(az),3.))+.06*vrHash(vec2(floor(az*2.7),5.)); float open=smoothstep(line-.012,line+.012,r.y+.02);
          vec3 sky=vrSky(normalize(vec3(r.x,max(r.y,.02),r.z)),uTimeOfDay); if(uTimeOfDay<.5) sky*=.8; float cl=smoothstep(.48,.78,vrFbm(r.xz/max(r.y,.06)*.55+7.)); sky=mix(sky,sky*1.25+.10*step(1.5,uTimeOfDay),cl*.6);
          totalEmissiveRadiance+=mix(vrHaze(r,uTimeOfDay)*.30,sky,open)*fTint*F*fGlass; diffuseColor.rgb*=1.-F*fGlass*.8;
        }`);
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
    const put = (s: number, d: number, w: number, h: number, l: number, kind: number = TOWER): void => {
      const size = new THREE.Vector3(w, h, l);
      const turn = rng.range(-0.12, 0.12), seed = rng.next(); list.push({ matrix: roadMatrix(s, d, -7.5, turn, size), size, seed: kind + Math.min(0.999, seed) });
      // Lift housings and cooling plant break the flat roofs.
      const roof = (along: number, ww: number, hh: number, ll: number): void => { const z = new THREE.Vector3(ww, hh, ll); list.push({ matrix: roadMatrix(s + along, d, h - 7.55, turn, z), size: z, seed: PLANT + seed * 0.99 }); };
      if (kind === TOWER) { roof(l * (seed - 0.5) * 0.4, w * (0.34 + seed * 0.2), 3 + seed * 3, l * 0.36); if (seed > 0.4) roof(l * (seed > 0.7 ? -0.3 : 0.3), w * 0.2, 1.7, l * 0.16); if (h > 110) roof(0, 0.7, 16 + seed * 22, 0.7); }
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
        if (rng.next() < 0.5) { const b = d0 + w / 2 - 3; put(s + rng.range(-6, 6), m > 0 ? b : left(b), w + 6, rng.range(12, 17), l + 6, PODIUM); }
      }
    } else for (const m of [-1, 1]) for (let s = s0 + rng.range(5, 50); s < s0 + 200; s += rng.range(62, 105)) { const a = rng.range(70, 150); put(s, m > 0 ? a : left(a), rng.range(28, 55), rng.range(11, 17), rng.range(38, 70), SHED); }
    if (list.length) out.push({ mesh: instanced(unitBox(), mat, list), s: s0 + 100, reach: 3800 });
    if (tops.length) { const t = new THREE.InstancedMesh(unitBox(), beacon, tops.length); tops.forEach((q, i) => t.setMatrixAt(i, q)); t.computeBoundingSphere(); out.push({ mesh: t, s: s0 + 100, reach: 3800 }); }
  }
  return out;
}

/** Corrugated steel with frames, door ends, faded lettering and rust, worked out from the place in the stack. */
const CARGO = /* glsl */ `{
  float z=mod(vRoad.z,200.)-10.+6.1, n=floor(z/13.4), a=z-n*13.4, h=vRoad.y+7.2, lv=floor(h/2.6), b=h-lv*2.6; vec2 w=max(vec2(fwidth(a+vRoad.x),fwidth(h)),1e-4);
  float id=vrHash(vec2(n+floor(vRoad.z/200.)*17.,lv+floor(vRoad.x/3.)*7.)); float wave=mix(.5+.5*sin((a+vRoad.x)*22.4),.5,clamp(w.x*4.5-.2,0.,1.));
  float frame=1.-smoothstep(.10,.10+w.y,min(b,2.5-b))*smoothstep(.13,.13+w.x,min(a,12.2-a)); diffuseColor.rgb*=mix(.70+.42*wave,.72,frame)*(.8+.45*id);
  float old=vrFbm(vec2(a*.7+id*50.,b*1.3)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.5+vec3(.05,.02,.008),smoothstep(.58,.80,old)*.75);
  float t=step(.45,id)*step(1.05,b)*step(b,1.72)*step(7.4,a)*step(a,11.4); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.55,.52),t*step(.30,vrHash(vec2(floor(a*1.7),id*90.)))*step(.16,fract(a*1.7))*.62*(1.-clamp(w.x*2.,0.,1.)*.5)); }`;

/** Container stacks and quay cranes. Uses the shared vertex-colour material. */
export function createContainers(mat: THREE.Material): SceneryItem[] {
  const rng = new Rng(77), out: SceneryItem[] = [], cargo = patchRoad(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'cargo', defines: { VR_MAT: '' }, color: CARGO }, { on: false });
  const paint = [C(0.34, 0.07, 0.04), C(0.04, 0.13, 0.27), C(0.06, 0.19, 0.14), C(0.42, 0.19, 0.04), C(0.34, 0.34, 0.33), C(0.17, 0.04, 0.05), C(0.03, 0.08, 0.15)];
  for (let s0 = DISTRICTS.freight; s0 < DISTRICTS.approach - 200; s0 += 200) {
    const b = new RoadBuilder(), boxes = new RoadBuilder(), at = (m: number, d: number): number => (m > 0 ? d : -d - OPPOSITE);
    for (const m of [-1, 1]) for (let s = s0 + 10; s < s0 + 195; s += 13.4) for (const d0 of [21, 24.2, 33, 36.2]) {
      const n = Math.floor(rng.next() * (d0 < 30 ? 4.4 : 6)) - (rng.next() < 0.2 ? 3 : 0);
      for (let k = 0; k < n; k++) boxes.box(s, at(m, d0), -7.2 + k * 2.6, 12.2, 2.44, 2.55, paint[rng.int(paint.length)]!, 0.62, 0.25, 0, false);
    }
    // Yard masts light the stacks.
    for (const m of [-1, 1]) { const s = s0 + 100, d = at(m, 29); b.tube([s, d, -8], [s, d, 24], 0.35, 0.2, 6, C(0.12, 0.13, 0.14)); for (const e of [-1.2, 0, 1.2]) b.box(s + e, d - m * 0.6, 23.6, 0.9, 0.5, 0.5, C(1, 0.62, 0.27), 0.5, 0, 9); }
    if ((s0 / 200) % 2 === 0) crane(b, s0 + 60, 92, rng); else crane(b, s0 + 120, -104 - OPPOSITE, rng);
    out.push({ mesh: new THREE.Mesh(b.build(), mat), s: s0 + 100, reach: 2600 }); if (!boxes.empty) out.push({ mesh: new THREE.Mesh(boxes.build(), cargo), s: s0 + 100, reach: 2600 });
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

/** One spray of leaves, and a strip of bark beside it. Drawn once, so nothing has to be downloaded. */
function treeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), rng = new Rng(314); c.width = 512; c.height = 256; const g = c.getContext('2d')!;
  g.strokeStyle = '#2c2419'; for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.3; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); g.stroke(); }
  // Dark leaves first, light ones on top, thinning out towards the rim so that the sky shows through.
  for (let i = 0; i < 950; i++) {
    const t = i / 950, a = rng.next() * Math.PI * 2, q = rng.next() ** 0.62, rim = 100 + 16 * Math.sin(a * 5 + 1) + 10 * Math.sin(a * 11), x = 128 + Math.cos(a) * q * rim, y = 128 + Math.sin(a) * q * rim, light = 0.42 + 0.58 * t + rng.range(-0.1, 0.1), warm = rng.range(-8, 14);
    g.save(); g.translate(x, y); g.rotate(a + rng.range(-1.1, 1.1)); g.fillStyle = `rgb(${Math.round(84 * light + warm)},${Math.round(104 * light + 6)},${Math.round(46 * light)})`; g.beginPath(); g.moveTo(-9, 0); g.quadraticCurveTo(0, -5.5, 9, 0); g.quadraticCurveTo(0, 5.5, -9, 0); g.fill(); g.restore();
  }
  g.fillStyle = '#4b4032'; g.fillRect(272, 0, 240, 256); for (let i = 0; i < 420; i++) { const l = rng.range(28, 92); g.fillStyle = `rgba(${l + 12},${l},${l - 12},.5)`; g.fillRect(272 + rng.next() * 240, rng.next() * 256, rng.range(2, 6), rng.range(12, 60)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** A trunk and a crown of leaf sprays set on a rounded body. Height is 1. `slim` makes a tall narrow tree. */
function treeShape(rng: Rng, slim: boolean): THREE.BufferGeometry {
  const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], mid = slim ? 0.58 : 0.64, rx = slim ? 0.15 : 0.31, ry = slim ? 0.36 : 0.24, R = slim ? 0.028 : 0.026;
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); P.push(x * R * 1.3, 0, z * R * 1.3, x * R * 0.6, mid, z * R * 0.6); N.push(x, 0, z, x, 0, z); U.push(0.55 + k * 0.08, 0, 0.55 + k * 0.08, 1); const i = k * 2, j = ((k + 1) % 5) * 2; I.push(i, i + 1, j + 1, i, j + 1, j); }
  const out = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), count = slim ? 15 : 19;
  for (let k = 0; k < count; k++) {
    // Evenly spread directions, then a card that faces roughly outwards and leans at random.
    const y = 1 - (2 * (k + 0.5)) / count, a = k * 2.39996 + rng.range(-0.3, 0.3), q = Math.sqrt(1 - y * y); out.set(Math.cos(a) * q, y, Math.sin(a) * q); const cx = out.x * rx * 0.72, cy = mid + out.y * ry * 0.74, cz = out.z * rx * 0.72, size = (slim ? 0.135 : 0.185) * rng.range(0.85, 1.2);
    u.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).cross(out).normalize(); v.copy(out).cross(u).normalize().addScaledVector(out, rng.range(-0.55, 0.55)).normalize(); const i = P.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const x = cx + (u.x * sx + v.x * sy) * size, yy = cy + (u.y * sx + v.y * sy) * size, z = cz + (u.z * sx + v.z * sy) * size; P.push(x, yy, z); const nx = x / rx, ny = (yy - mid) / ry + 0.35, nz = z / rx, l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l); U.push(sx > 0 ? 0.498 : 0.002, sy > 0 ? 1 : 0); }
    I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
/** Roadside trees on the hill, along the docks and through the city. */
export function createTrees(): SceneryItem[] {
  const shapes = [treeShape(new Rng(5), false), treeShape(new Rng(9), true)];
  // Lit from all round like a soft body, never like a flat card. The inside and underside of the crown are darker, and every tree has its own green.
  const mat = patchRoad(new THREE.MeshStandardMaterial({ map: treeTexture(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95 }), { key: 'tree', space: 'instance', vertexPars: 'varying float vDeep;', vertex: 'vDeep=mix(.42,1.,clamp(length(position-vec3(0.,.6,0.))*2.6+normal.y*.35,0.,1.));', pars: 'varying float vDeep;', color: 'if(vMapUv.x<.5){ float own=vrHash(floor(vHead*4096.)); diffuseColor.rgb*=vDeep*mix(vec3(.78,.86,.70),vec3(1.12,1.,.72),own); }', normal: 'normal=normalize(vNormal);' }, { on: false });
  const rng = new Rng(808), out: SceneryItem[] = [], left = (d: number): number => -d - OPPOSITE;
  for (let s0 = DISTRICTS.freight; s0 < DISTRICTS.span - 100; s0 += 200) {
    const hill = s0 >= DISTRICTS.approach && s0 < DISTRICTS.towers, spots: [number, number, number, number][] = [];
    if (hill) for (let i = 0; i < 90; i++) { const s = s0 + rng.next() * 200, a = 15 + rng.next() ** 1.6 * 130; if (s > TUNNEL.start - 620 && s < TUNNEL.end + 460) continue; const rise = 1; spots.push([s, rng.next() < 0.5 ? a : left(a), -1.6 + Math.min(1, (a - 12) / 150) * 13 * rise - 1, rng.range(6, 12)]); }
    else for (let s = s0 + 8; s < s0 + 200; s += s0 >= DISTRICTS.towers ? 16 : 33) for (const m of [-1, 1]) if (rng.next() < 0.85) spots.push([s + rng.range(-2, 2), m > 0 ? 14.6 : left(14.6), -3.4, rng.range(6.5, 9)]);
    if (!spots.length) continue;
    const g = shapes[hill ? (s0 / 200) % 2 : Math.floor(s0 / 1000) % 2]!.clone(), where = new Float32Array(spots.length * 4), mesh = new THREE.InstancedMesh(g, mat, spots.length);
    spots.forEach(([s, d, h, size], i) => { mesh.setMatrixAt(i, roadMatrix(s, d, h, rng.next() * 3, new THREE.Vector3(size, size, size))); const p = sampleRoad(s, d); where.set([s, d, Math.sin(p.heading), Math.cos(p.heading)], i * 4); });
    g.setAttribute('aWhere', new THREE.InstancedBufferAttribute(where, 4)); mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; out.push({ mesh, s: s0 + 100, reach: 1500 });
  }
  return out;
}
