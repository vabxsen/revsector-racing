import * as THREE from 'three';
import { NOISE, SKY, SUN_DIR, shared } from './glsl';

/** Cloud photograph, see `clouds()` in tools/prepare-assets.mjs. Without it the sky is clear. */
export const cloudMap: { value: THREE.Texture } = { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) }; cloudMap.value.needsUpdate = true;
const CLOUDS = /* glsl */ `
uniform sampler2D uClouds; float vrCover=0.;
/** Real clouds, lit for the hour. They drift once round the sky in about two hours. */
vec3 vrClouds(vec3 c,vec3 dir,float t,float time){
  vrCover=0.; if(dir.y<.004) return c;
  // Turned so that the sun of the photograph stands where ours does.
  float up=asin(min(dir.y,1.))*.63662; vec2 uv=vec2(atan(dir.z,dir.x)*.159155+.7758+t*.00014,up*.5);
  float shade=texture2D(uClouds,vec2(uv.x,clamp(uv.y+.5,.501,.999))).r, cover=texture2D(uClouds,vec2(uv.x,clamp(uv.y,.001,.499))).r;
  // The photograph is softer than the screen, so its edges get finer wisps.
  float wisp=vrFbm(dir.xz/(dir.y+.22)*7.+t*.003); cover=clamp(cover+(wisp-.5)*1.7*cover*(1.-cover),0.,1.); shade=clamp(shade+(wisp-.5)*.16,0.,1.);
  cover*=smoothstep(.012,.075,dir.y);
  float side=clamp(.5+.5*dot(normalize(vec3(dir.x,1e-5,dir.z)),VR_SUN),1e-4,1.), low=exp(-dir.y*2.4), edge=cover*(1.-cover)*4.;
  vec3 dark,lit;
  if(time>1.5){ dark=vec3(.50,.58,.70); lit=vec3(1.30,1.28,1.24); }
  else if(time>.5){ dark=vec3(.014,.017,.030); lit=vec3(.050,.050,.070)+vec3(.10,.060,.040)*low*(.5+.5*side); }
  else { float g=pow(side,2.2); dark=mix(vec3(.085,.095,.20),vec3(.36,.15,.22),g*low); lit=mix(vec3(.24,.20,.36),vec3(1.55,.62,.34),g*(.25+.75*low))+vec3(1.1,.50,.20)*edge*pow(side,9.)*low; }
  vec3 k=mix(dark,lit,shade); k=mix(k,vrHaze(dir,time),exp(-dir.y*13.)*.72);
  vrCover=cover*.94; return mix(c,k,vrCover);
}`;

/** Dome with haze, thin cloud, a far ridge line and scattered shore lights. */
export function createSky(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uTime: shared.uTime, uTimeOfDay: shared.uTimeOfDay, uClouds: cloudMap },
    vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `uniform float uTime,uTimeOfDay; varying vec3 vDir; ${NOISE} ${SKY} ${CLOUDS}
    void main(){
      vec3 d=normalize(vDir); vec3 c=vrClouds(vrSky(d,uTimeOfDay),d,uTime,uTimeOfDay);
      vec2 g=floor(d.xz/(d.y+.35)*150.); float star=step(.9975,vrHash(g))*smoothstep(.30,.7,d.y);
      c+=star*(1.-vrCover)*vec3(.35,.42,.55)*vrHash(g+3.)*(uTimeOfDay>1.5?0.:uTimeOfDay>.5?1.:.35);
      // The low sun itself, seen through haze.
      if(uTimeOfDay<.5){ float sd=distance(d,normalize(vec3(VR_SUN.x,.035,VR_SUN.z))); c+=vec3(3.2,1.7,.7)*smoothstep(.022,.017,sd)+vec3(.9,.38,.12)*exp(-sd*9.); }
      float az=atan(d.x,-d.z);
      float ridge=.012+.030*vrNoise(vec2(az*3.+4.,1.))*vrNoise(vec2(az*1.3+9.,4.))*2.+.006*vrNoise(vec2(az*22.,2.));
      float far=.006+.020*vrNoise(vec2(az*5.+40.,7.));
      vec3 haze=vrHaze(d,uTimeOfDay); float dark=uTimeOfDay>1.5?.62:.80, darker=uTimeOfDay>1.5?.44:.56;
      c=mix(c,haze*dark,smoothstep(ridge+.0012,ridge-.0012,d.y)*step(-.05,d.y));
      c=mix(c,haze*darker,smoothstep(far+.0010,far-.0010,d.y)*step(-.05,d.y));
      vec2 q=vec2(az*420.,d.y*420.); float h=vrHash(floor(q)); vec2 r=fract(q)-.5;
      float town=smoothstep(.42,.75,vrNoise(vec2(az*7.,12.)));
      c+=step(.86,h)*town*smoothstep(.34,.0,length(r))*step(d.y,far*.7)*step(.0008,d.y)*vec3(1.,.66,.34)*(uTimeOfDay>1.5?0.:uTimeOfDay>.5?1.6:1.1);
      if(d.y<0.) c=haze*.8;
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), m);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  mesh.onBeforeRender = (_r, _s, cam) => { mesh.position.setFromMatrixPosition(cam.matrixWorld); mesh.updateMatrixWorld(); };
  return mesh;
}

export const WATER_Y = -17;
export function createWater(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uTimeOfDay: shared.uTimeOfDay, uClouds: cloudMap }, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float uTime,uTimeOfDay; varying vec3 vW; ${NOISE} ${SKY} ${CLOUDS}
    vec2 slope(vec2 p,float t){ const float e=.35; float a=vrNoise(p+t),b=vrNoise(p+vec2(e,0.)+t),c=vrNoise(p+vec2(0.,e)+t); return vec2(a-b,a-c)/e; }
    void main(){
      vec3 v=vW-cameraPosition; float dist=length(v); v/=dist;
      float fade=1./(1.+dist*.0035);
      vec2 s=slope(vW.xz*.16,uTime*.35)*.30+slope(vW.xz*.045+7.,uTime*.13)*.38*(.4+fade)+slope(vW.xz*.7,uTime*.8)*.16*fade;
      vec3 n=normalize(vec3(s.x*(.35+fade),1.,s.y*(.35+fade)));
      vec3 r=reflect(v,n); r.y=abs(r.y)+.015; r=normalize(r);
      float f=.02+.98*pow(1.-max(dot(-v,n),0.),5.); f=min(f,.86);
      vec3 c=mix(uTimeOfDay>1.5?vec3(.020,.085,.12):vec3(.006,.014,.024),vrClouds(vrSky(r,uTimeOfDay),r,uTime,uTimeOfDay),f);
      c=mix(c,vrHaze(v,uTimeOfDay),(1.-exp(-pow(dist*.00042,1.35)))*.92);
      gl_FragColor=vec4(c,0.); // Alpha 0: the water passes by at full speed, see speed.ts.
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), m);
  mesh.position.y = WATER_Y; mesh.renderOrder = -5;
  return mesh;
}

export interface Probes { open: THREE.Texture; tunnel: THREE.Texture; menu: THREE.Texture; dispose(): void; }

/** The same evening sky with one long soft light beside the menu car, so its paint shows a clean band. Same size as the others, so no shader changes. */
function addStrip(scene: THREE.Scene, heading: number): () => void {
  const g = new THREE.Group(), box = (w: number, h: number, x: number, y: number, z: number, v: number): void => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v * 0.95, v * 0.88) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); g.add(m); };
  box(44, 2.6, -19, 13, 6, 9); box(16, 1.6, -2, 9, 26, 5);
  g.rotation.y = -heading; scene.add(g);
  return () => { scene.remove(g); g.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); };
}

/** Pre-filtered reflections: open sky (with the scanned HDR when present), the tunnel and the menu. */
export function createProbes(renderer: THREE.WebGLRenderer, hdr: THREE.DataTexture | null, menuHeading: number, time: number): Probes {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uHdr: { value: hdr }, uMix: { value: hdr ? 1 : 0 }, uTimeOfDay: { value: time }, uClouds: cloudMap },
    vertexShader: 'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D uHdr; uniform float uMix,uTimeOfDay; varying vec3 vDir; ${NOISE} ${SKY} ${CLOUDS}
    void main(){
      vec3 d=normalize(vDir); vec3 c=vrClouds(vrSky(d,uTimeOfDay),d,0.,uTimeOfDay);
      if(uMix>.5){
        // Real cloud structure from the capture, normalised and tinted by our own sky.
        vec2 uv=vec2(atan(d.z,d.x)*.15915+.5,asin(clamp(d.y,-1.,1.))*.31831+.5);
        vec3 h=min(texture2D(uHdr,uv).rgb,vec3(14.)); float l=dot(h,vec3(.25,.55,.2));
        if(d.y>0.) c=mix(c,c*clamp(l/1.25,.12,2.4),.75*smoothstep(0.,.12,d.y))+max(h-4.,0.)*vec3(.5,.36,.2)*(uTimeOfDay>1.5?0.:.25);
        else c=uTimeOfDay>1.5?vec3(.16,.165,.17):h*vec3(.10,.105,.12);
      } else if(d.y<0.) c=vec3(.018,.021,.027);
      float az=atan(d.x,-d.z); float city=step(.62,vrHash(floor(vec2(az*26.,d.y*70.))))*step(0.,d.y)*step(d.y,.05+.05*vrNoise(vec2(az*9.,3.)));
      c+=city*vec3(1.,.62,.32)*(uTimeOfDay>1.5?0.:uTimeOfDay>.5?1.5:.55);
      // Rows of street lamps overhead give the paint something to reflect at night.
      if(uTimeOfDay>.5&&uTimeOfDay<1.5&&d.y>.2) c+=vec3(1.6,1.1,.62)*step(.90,fract(az*4.))*smoothstep(.62,.66,d.y)*smoothstep(.80,.76,d.y)*2.2;
      gl_FragColor=vec4(c,1.);
    }`,
  }));
  scene.add(dome);
  const open = pmrem.fromScene(scene, 0, 0.1, 100), done = addStrip(scene, menuHeading), menu = pmrem.fromScene(scene, 0, 0.1, 100); done();

  const tube = new THREE.Scene();
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, c: THREE.Color, side: THREE.Side = THREE.FrontSide): void => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshBasicMaterial({ color: c, side })); b.position.set(x, y, z); tube.add(b);
  };
  box(20.7, 6.4, 180, 0, 2.4, 0, new THREE.Color(0.15, 0.135, 0.11), THREE.BackSide);
  box(20.6, 0.05, 178, 0, -0.75, 0, new THREE.Color(0.03, 0.028, 0.025));
  for (let z = -85; z <= 85; z += 10) for (const x of [-4.2, 4.2]) box(0.5, 0.1, 5, x, 5.4, z, new THREE.Color(9, 8.1, 6.6));
  const tunnel = pmrem.fromScene(tube, 0, 0.1, 200);
  pmrem.dispose();
  dome.geometry.dispose(); (dome.material as THREE.Material).dispose();
  tube.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  // The targets own the graphics memory, so they are what must be given back.
  return { open: open.texture, tunnel: tunnel.texture, menu: menu.texture, dispose: () => { open.dispose(); tunnel.dispose(); menu.dispose(); } };
}

/** Cool overhead key. Mostly shapes and shadows rather than bright sunlight. */
export function createKeyLight(size: number): THREE.DirectionalLight {
  const l = new THREE.DirectionalLight(new THREE.Color(0.72, 0.80, 1), 0.55);
  l.position.copy(SUN_DIR).multiplyScalar(14).setY(30);
  l.castShadow = size > 0;
  if (size) l.shadow.mapSize.set(size, size);
  const c = l.shadow.camera; c.left = -13; c.right = 13; c.top = 13; c.bottom = -13; c.near = 5; c.far = 60;
  l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; l.shadow.radius = 5; l.shadow.intensity = 0.8;
  return l;
}
