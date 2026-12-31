import * as THREE from 'three';
import { DISTRICTS, LAMP, OPPOSITE, STRIP, TUNNEL } from '../config/graphics';
import { EDGE, LENGTH } from '../sim/road';

const f = (n: number): string => (Number.isInteger(n) ? n + '.0' : String(n));

/** Direction of the last light on the horizon. */
export const SUN_DIR = new THREE.Vector3(0.42, 0, -0.91).normalize();

export const NOISE = /* glsl */ `
float vrHash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vrNoise(vec2 p){ vec2 i=floor(p),g=fract(p); g=g*g*(3.-2.*g);
  return mix(mix(vrHash(i),vrHash(i+vec2(1,0)),g.x),mix(vrHash(i+vec2(0,1)),vrHash(i+vec2(1,1)),g.x),g.y); }
float vrFbm(vec2 p){ float a=0.,w=.5; for(int i=0;i<4;i++){ a+=w*vrNoise(p); p=p*2.03+17.; w*=.5; } return a; }
`;

/**
 * Clear-sky radiance without clouds, for three times of day: 0 sunset, 1 night, 2 day.
 * Sky, haze, water and glass all read this one function.
 */
export const SKY = /* glsl */ `
const vec3 VR_SUN=vec3(${f(+SUN_DIR.x.toFixed(4))},0.,${f(+SUN_DIR.z.toFixed(4))});
vec3 vrSky(vec3 dir,float time){
  float h=max(dir.y,0.);
  float side=clamp(.5+.5*dot(normalize(vec3(dir.x,0.,dir.z)+1e-5),VR_SUN),1e-4,1.);
  if(time>1.5){ // Clear day with a pale horizon.
    vec3 c=mix(vec3(.62,.76,.92),vec3(.20,.42,.80),smoothstep(0.,.32,h)); c=mix(c,vec3(.07,.20,.52),smoothstep(.2,1.,h));
    c+=vec3(1.,.86,.62)*pow(max(dot(dir,normalize(vec3(VR_SUN.x,.62,VR_SUN.z))),0.),60.)*.9; c+=vec3(.30,.24,.14)*pow(side,5.)*exp(-h*7.);
    return c*1.05;
  }
  if(time>.5){ // Night over a big city: dark blue above, a warm dome of light along the horizon.
    vec3 c=mix(vec3(.030,.040,.072),vec3(.006,.010,.026),smoothstep(0.,.5,h)); c+=vec3(.105,.062,.036)*exp(-h*9.)*(.55+.45*side); c+=vec3(.05,.022,.045)*exp(-h*20.);
    return c;
  }
  float glow=pow(side,2.6);
  vec3 zenith=vec3(.030,.058,.17), mid=vec3(.115,.145,.34);
  vec3 low=mix(vec3(.17,.20,.36),vec3(.98,.46,.24),glow);
  vec3 c=mix(low,mix(mid,vec3(.38,.17,.27),glow*.8),smoothstep(0.,.20,h));
  c=mix(c,zenith,smoothstep(.12,.85,h));
  c+=vec3(1.5,.62,.16)*exp(-h*13.)*pow(side,8.)*1.15;
  return c;
}
vec3 vrHaze(vec3 dir,float time){ return vrSky(normalize(vec3(dir.x,.018,dir.z)),time)*(time>1.5?.94:.86); }
`;

/** Sunlight with its two shadow maps: sharp near the player, long down the road, gone in the far distance. */
const SUN_LIGHT = /* glsl */ `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
{
  DirectionalLight sun = directionalLights[ 0 ]; getDirectionalLightInfo( sun, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if ( directLight.visible && receiveShadow ) directLight.color *= vrSun();
  #endif
  #ifdef VR_ROUTE
  // Damp asphalt under a low sun would burn out to a white hole. The glare is held to what an eye or a camera would show.
  vec3 before = reflectedLight.directSpecular;
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #ifdef VR_ROUTE
  vec3 glare = reflectedLight.directSpecular - before; reflectedLight.directSpecular = before + glare / ( 1. + max( glare.r, max( glare.g, glare.b ) ) * 1.15 );
  #endif
}
#endif
`;
const SUN_SHADOW = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
float vrSun(){
  if(directionalLightShadows[0].shadowIntensity<=0.) return 1.;
  vec2 a=abs(vDirectionalShadowCoord[0].xy-.5)*2., b=abs(vDirectionalShadowCoord[1].xy-.5)*2.;
  float k=smoothstep(.8,.96,max(a.x,a.y)), gone=smoothstep(.8,.98,max(b.x,b.y)), s=1.;
  if(k<1.) s=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
  if(k>0.&&gone<1.) s=mix(s,mix(getShadow(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,directionalLightShadows[1].shadowIntensity,directionalLightShadows[1].shadowBias,directionalLightShadows[1].shadowRadius,vDirectionalShadowCoord[1]),1.,gone),k); else if(k>0.) s=mix(s,1.,k);
  return s;
}
#endif
`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/#if \( NUM_DIR_LIGHTS > 0 \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, SUN_LIGHT);

/** Makes fog take the colour of the sky behind it, for every built-in material. The fog colour's green channel carries the time of day. */
export function installHaze(): void {
  const C = THREE.ShaderChunk as Record<string, string>;
  C.lights_fragment_begin = LIGHTS; C.shadowmap_pars_fragment += SUN_SHADOW;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vVrView;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vVrView=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vVrView;\n${SKY}\n#endif`;
  C.fog_fragment = `#ifdef USE_FOG
    float vrDist=length(vVrView);
    float fogFactor=1.-exp(-pow(vrDist*fogDensity,1.35));
    #ifdef VR_FOG_SCALE
      fogFactor*=VR_FOG_SCALE;
    #endif
    gl_FragColor.rgb=mix(gl_FragColor.rgb,vrHaze(vVrView/max(vrDist,.001),fogColor.g)*fogColor.r,fogFactor);
  #endif`;
}

/**
 * Every fixed lamp lights every road surface analytically. The lamps repeat along the route,
 * so only the nearest few matter and no per-lamp light objects are needed.
 * Coordinates are (lateral, height, distance along the road).
 */
export const LAMPS = /* glsl */ `
uniform float uLampPower;
float vrTunnel(float s){ return step(${f(TUNNEL.start)},s)*step(s,${f(TUNNEL.end)}); }
vec3 vrLampColor(float s){
  if(s<${f(DISTRICTS.freight)}) return vec3(1.,.66,.34);
  if(s<${f(DISTRICTS.approach)}) return vec3(1.,.53,.19);
  if(s<${f(DISTRICTS.towers)}) return vec3(1.,.72,.42);
  if(s<${f(DISTRICTS.span)}) return vec3(1.,.82,.60);
  return vec3(1.,.64,.32);
}
/** Folds the opposite carriageway onto ours, so both share one set of lane marks and lamps. */
float vrFold(float x){ return x<${f(-EDGE-0.8)}?x+${f(OPPOSITE)}:x; }
void vrLamp(vec3 p,vec3 n,vec3 v,float a2,vec3 lp,vec3 col,inout vec3 diff,inout vec3 spec){
  vec3 L=lp-p; float d2=dot(L,L); L*=inversesqrt(d2);
  float nl=max(dot(n,L),0.); float e=nl*smoothstep(.12,.8,L.y)/d2;
  diff+=col*e;
  #ifdef VR_LAMP_SPEC
    vec3 h=normalize(L+v); float nh=max(dot(n,h),0.),nv=max(dot(n,v),.04),vh=max(dot(v,h),0.);
    float q=nh*nh*(a2-1.)+1.; float D=a2/(3.14159*q*q);
    float k=sqrt(a2)*.5; float G=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k));
    float F=.04+.96*pow(1.-vh,5.);
    spec+=col*e*min(D*G*F,6.)*3.14159;
  #endif
}
uniform vec4 uHero; uniform vec2 uBeam;
/** Low-beam pattern in route space: wide, flat, brightest just under the cut-off. */
float vrBeam(vec3 p,vec3 n){
  if(uBeam.x<=0.) return 0.;
  float e=0.; vec2 q=vec2(p.x-uHero.y,mod(p.z-uHero.x+${f(LENGTH / 2)},${f(LENGTH)})-${f(LENGTH / 2)}); float c=cos(uBeam.y),s=sin(uBeam.y);
  q=vec2(q.x*c-q.y*s,q.x*s+q.y*c);
  for(int i=0;i<2;i++){
    vec3 r=vec3(q.x-(i==0?-.66:.66),p.y-.68,q.y-2.2); if(r.z<.15) continue;
    float d2=dot(r,r), a=r.y/r.z, w=r.x/r.z;
    float cut=smoothstep(.016,-.012,a)+.018, g=a/.022;
    float I=uBeam.x*cut*exp(-w*w*7.5)/(1.+g*g);
    vec3 L=-r*inversesqrt(d2); vec3 ln=vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);
    e+=I*max(dot(ln,L),0.)/d2;
  }
  return e/(1.+e*.55);
}
/** Radiance leaving the surface from all fixed lamps. */
vec3 vrRoadLight(vec3 p,vec3 n,vec3 v,vec3 albedo,float rough){
  vec3 q=p;
  vec3 diff=vec3(0.),spec=vec3(0.); float a=max(rough*rough,.02),a2=a*a;
  if(vrTunnel(p.z)>.5){
    float k=floor(p.z/${f(STRIP.spacing)}+.5);
    for(int i=-1;i<=1;i++){ float z=(k+float(i))*${f(STRIP.spacing)};
      vrLamp(p,n,v,a2,vec3(-${f(STRIP.offset)},${f(STRIP.height)},z),vec3(1.,.90,.74)*36.,diff,spec);
      vrLamp(p,n,v,a2,vec3(${f(STRIP.offset)},${f(STRIP.height)},z),vec3(1.,.90,.74)*36.,diff,spec); }
    diff+=vec3(1.,.9,.74)*.32;
  } else {
    p.x=vrFold(p.x); float k=floor(p.z/${f(LAMP.spacing)}+.5), j=floor(p.z/${f(LAMP.spacing)});
    for(int i=-1;i<=1;i++){ float zr=(k+float(i))*${f(LAMP.spacing)}, zl=(j+float(i)+.5)*${f(LAMP.spacing)};
      float wr=1.-vrTunnel(mod(zr,${f(LENGTH)})), wl=1.-vrTunnel(mod(zl,${f(LENGTH)}));
      vrLamp(p,n,v,a2,vec3(${f(LAMP.offset)},${f(LAMP.height)},zr),vrLampColor(mod(zr,${f(LENGTH)}))*225.*wr,diff,spec);
      vrLamp(p,n,v,a2,vec3(-${f(LAMP.offset)},${f(LAMP.height)},zl),vrLampColor(mod(zl,${f(LENGTH)}))*225.*wl,diff,spec); }
  }
  float inside=vrTunnel(p.z);
  return ((diff*albedo+spec)*mix(uLampPower,1.,inside)+vrBeam(q,n)*vec3(.86,.93,1.)*albedo)*.3183;
}
`;

export const shared = {
  uTime: { value: 0 },
  uLampPower: { value: 1 },
  /** Brightness of lit things: lamp heads, windows, signs. */
  uGlow: { value: 1 },
  /** 0 sunset, 1 night, 2 day. */
  uTimeOfDay: { value: 0 },
  /** 0 in the open, 1 inside the tunnel. */
  uInside: { value: 0 },
  /** Player route position: distance, lateral offset, sine and cosine of the road heading. */
  uHero: { value: new THREE.Vector4(0, 0, 0, 1) },
  /** Headlight power, and hero yaw relative to the road. */
  uBeam: { value: new THREE.Vector2(0, 0) },
  /** World position of the road surface under the player. */
  uHeroPos: { value: new THREE.Vector3() },
};

const VERTEX_PARS = {
  vertex: 'attribute vec3 aRoad; attribute vec2 aHead;',
  instance: 'attribute vec4 aWhere;',
  hero: 'uniform vec4 uHero; uniform vec3 uHeroPos;',
};
const VERTEX_MAIN = {
  vertex: 'vRoad=aRoad; vHead=aHead;',
  instance: 'vHead=aWhere.zw; vRoad=vec3(aWhere.y+transformed.x,transformed.y,aWhere.x-transformed.z);',
  hero: 'vHead=uHero.zw; { vec3 q=(modelMatrix*vec4(transformed,1.)).xyz-uHeroPos; vRoad=vec3(uHero.y+dot(q,vec3(vHead.y,0.,vHead.x)),q.y,uHero.x+dot(q,vec3(vHead.x,0.,-vHead.y))); }',
};

/** Removes pooled point lights from a material that already receives every lamp analytically. */
const LIGHTS_NO_POINTS = LIGHTS.replace(/#if \( NUM_POINT_LIGHTS > 0 \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, '');

export interface RoadPatch { key: string; /** Where route coordinates come from. */ space?: 'vertex' | 'instance' | 'hero'; clearcoat?: boolean; defines?: Record<string, string>; pars?: string; vertexPars?: string; vertex?: string; color?: string; rough?: string; metal?: string; normal?: string; emissive?: string; }

/** Adds route coordinates and fixed-lamp lighting to a standard material. */
export function patchRoad<T extends THREE.MeshStandardMaterial>(material: T, patch: RoadPatch, specular: { on: boolean }): T {
  const space = patch.space ?? 'vertex';
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS[space]} varying vec3 vRoad; varying vec2 vHead;\n#ifdef VR_MAT\nattribute vec3 aMat; varying vec3 vMat;\n#endif\n${patch.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN[space]}\n#ifdef VR_MAT\nvMat=aMat;\n#endif\n${patch.vertex ?? ''}`)
      // Thin round things look 1.5 m past themselves, or the coarse shadow map draws stripes up every pole.
      .replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n#if defined(VR_MAT) && defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1\nif(aMat.x>=2.){ vDirectionalShadowCoord[0].z-=.00121; vDirectionalShadowCoord[1].z-=.00121; }\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoad; varying vec2 vHead; uniform float uTime;\n#ifdef VR_MAT\nvarying vec3 vMat;\n#endif\n${NOISE}\n${LAMPS}\n${patch.pars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patch.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n#ifdef VR_MAT\nroughnessFactor=mod(vMat.x,2.);\n#endif\n${patch.rough ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n#ifdef VR_MAT\nmetalnessFactor=vMat.y;\n#endif\n${patch.metal ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${patch.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n#ifdef VR_MAT\ntotalEmissiveRadiance+=diffuseColor.rgb*vMat.z*mix(uGlow,1.,vrTunnel(vRoad.z));\n#endif\n${patch.emissive ?? ''}
        { vec3 wn=inverseTransformDirection(normal,viewMatrix), wv=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
          vec3 R=vec3(vHead.y,0.,vHead.x),Fw=vec3(vHead.x,0.,-vHead.y);
          vec3 rn=vec3(dot(wn,R),wn.y,dot(wn,Fw)), rv=vec3(dot(wv,R),wv.y,dot(wv,Fw));
          totalEmissiveRadiance+=vrRoadLight(vRoad,rn,rv,diffuseColor.rgb*(1.-metalnessFactor*.7),roughnessFactor);
          ${patch.clearcoat ? 'totalEmissiveRadiance+=vrRoadLight(vRoad,rn,rv,vec3(0.),.2)*.7*clearcoat;' : ''} }`)
      .replace('#include <lights_fragment_begin>', LIGHTS_NO_POINTS)
      // Open-sky ambient does not reach inside the tunnel.
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float t=vrTunnel(vRoad.z); float edge=min(vRoad.z-${f(TUNNEL.start)},${f(TUNNEL.end)}-vRoad.z);
          float open=mix(1.,exp(-max(edge,0.)/14.)*.8+.06,t);
          reflectedLight.indirectDiffuse*=open; reflectedLight.indirectSpecular*=mix(open,1.,uInside*t*.5); reflectedLight.directDiffuse*=1.; }`)
      .replace('uniform float uTime;', 'uniform float uTime; uniform float uInside; uniform float uGlow;');
  };
  material.defines = { ...material.defines, ...patch.defines, VR_ROUTE: '', VR_FOG_SCALE: `mix(1.,.18,vrTunnel(vRoad.z))`, ...(specular.on ? { VR_LAMP_SPEC: '' } : {}) };
  material.customProgramCacheKey = () => patch.key + (specular.on ? 's' : '');
  return material;
}
