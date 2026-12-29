import * as THREE from 'three';
import { LAMP, OPPOSITE, SHADOWS, TIMES, TUNNEL } from '../config/graphics';
import type { ShadowLevel, TimeOfDay } from '../config/graphics';
import { EDGE } from '../sim/road';
import { SUN_DIR } from './glsl';

/** How far back the sun stands. Tall buildings must fit between it and the road, m. */
const BACK = 620;
/** Half the width of the sharp shadow area around the player, m. */
const NEAR = 17;
/** How much of the sunlight a shadow takes away. */
const STRENGTH = 0.94;

/**
 * Shadows of the sun or the moon. One light, two shadow maps: a sharp one around the player and a long one down the road.
 * The shaders blend from the first to the second and fade the second out in the distance. See `vrSun` in glsl.ts.
 */
export class SunShadows {
  /** The light itself, with the sharp map. */
  readonly key = light(1);
  /** Carries only the second map and gives no light. */
  readonly far = light(0);
  private level: ShadowLevel = 'off'; private readonly dir = new THREE.Vector3(); private readonly x = new THREE.Vector3(); private readonly y = new THREE.Vector3(); private readonly at = new THREE.Vector3();
  get on(): boolean { return this.level !== 'off'; }
  add(scene: THREE.Scene): void { scene.add(this.key, this.key.target, this.far, this.far.target); }
  set(level: ShadowLevel): void {
    if (level === this.level) return; this.level = level; const on = level !== 'off';
    // Switched off, the lights keep their place in the shaders and only stop drawing. Removing them would rebuild every material and freeze the game for seconds.
    for (const l of [this.key, this.far]) { l.shadow.autoUpdate = on; l.shadow.intensity = on ? STRENGTH : 0; if (!on) { l.shadow.map?.dispose(); l.shadow.map = null; } } if (!on) return;
    const q = SHADOWS[level]; for (const [l, size] of [[this.key, q.near], [this.far, q.far]] as const) if (l.shadow.mapSize.x !== size) { l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); l.shadow.map = null; }
    const texel = (2 * q.reach) / q.far; this.key.shadow.radius = q.near > 1024 ? 2.6 : 1.6; this.key.shadow.normalBias = 0.035; this.far.shadow.radius = 1.4; this.far.shadow.normalBias = 0.05 + texel * 1.6;
    this.key.shadow.bias = -0.03 / (2 * BACK); this.far.shadow.bias = -0.1 / (2 * BACK);
  }
  /** Puts both maps around the player. They move in whole texels, so the edges of standing shadows never crawl. */
  aim(pos: THREE.Vector3, fx: number, fz: number, time: TimeOfDay): void {
    this.dir.copy(SUN_DIR).multiplyScalar(24).setY(TIMES[time].keyHeight).normalize(); this.x.set(0, 1, 0).cross(this.dir).normalize(); this.y.copy(this.dir).cross(this.x);
    const reach = this.level === 'off' ? 0 : SHADOWS[this.level].reach, ahead = reach - 34;
    this.put(this.key, this.at.copy(pos), NEAR, NEAR); if (this.on) this.put(this.far, this.at.set(pos.x + fx * ahead, pos.y, pos.z + fz * ahead), reach, reach * this.dir.y + 14 * Math.hypot(this.dir.x, this.dir.z));
  }
  private put(l: THREE.DirectionalLight, at: THREE.Vector3, w: number, h: number): void {
    const c = l.shadow.camera, n = l.shadow.mapSize.x; if (c.right !== w || c.top !== h) { c.left = -w; c.right = w; c.top = h; c.bottom = -h; c.updateProjectionMatrix(); }
    const u = (2 * w) / n, v = (2 * h) / n, a = at.dot(this.x), b = at.dot(this.y); at.addScaledVector(this.x, Math.round(a / u) * u - a).addScaledVector(this.y, Math.round(b / v) * v - b);
    l.target.position.copy(at); l.position.copy(at).addScaledVector(this.dir, BACK); l.target.updateMatrixWorld(); l.updateMatrixWorld();
  }
  isNear(c: THREE.Camera): boolean { return c === this.key.shadow.camera; }
}
function light(intensity: number): THREE.DirectionalLight { const l = new THREE.DirectionalLight(0xffffff, intensity), c = l.shadow.camera; c.near = 1; c.far = 2 * BACK; l.castShadow = true; l.shadow.autoUpdate = false; l.shadow.intensity = 0; return l; }

const MOST = 420, LEFT = -EDGE - 0.8;
/**
 * Shadows of the cars under the street lamps, for sunset and night. The lamps are worked out in the shaders and have no shadow maps,
 * so each car lays its own: the outline of its body and cabin as seen from a lamp, as dark as that lamp is bright there. They swing round as you drive under the lamps.
 */
export class LampShadows {
  readonly mesh: THREE.Mesh; private readonly geo = new THREE.InstancedBufferGeometry(); private readonly rows: THREE.InstancedBufferAttribute[]; private n = 0;
  private readonly uniforms = { uDay: { value: 0.3 } };
  constructor() {
    const g = this.geo; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.rows = ['aRow0', 'aRow1', 'aRow2', 'aBox', 'aLamp', 'aLane'].map((name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aRow0,aRow1,aRow2,aBox,aLamp,aLane; varying vec2 vP,vLane; varying vec4 vBox,vLamp; varying float vAway;
        void main(){
          vBox=aBox; vLamp=aLamp; float k=aLamp.y/max(aLamp.y-aBox.y,1.);
          vec2 h=aBox.xz, a=min(-h,aLamp.xz+(-h-aLamp.xz)*k)-.35, b=max(h,aLamp.xz+(h-aLamp.xz)*k)+.35;
          vP=mix(a,b,position.xz); vec4 p=vec4(vP.x,.028,vP.y,1.); vec4 w=vec4(dot(aRow0,p),dot(aRow1,p),dot(aRow2,p),1.);
          vLane=vec2(aLane.x+vP.x*aLane.z,aLane.y-vP.y*aLane.z); vec4 v=viewMatrix*w; vAway=-v.z; gl_Position=projectionMatrix*v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uDay; varying vec2 vP,vLane; varying vec4 vBox,vLamp; varying float vAway;
        // How much of the way to the lamp lies inside a box, turned into a soft edge that widens with distance.
        float hide(vec3 ro,vec3 rd,vec3 c,vec3 r){ vec3 m=1./(rd+sign(rd)*1e-4+step(abs(rd),vec3(0.))*1e-4), n=m*(ro-c), k=abs(m)*r, t1=-n-k, t2=-n+k; float a=max(max(t1.x,t1.y),t1.z), b=min(min(t2.x,t2.y),t2.z), w=.10+.10*max(a,0.); return smoothstep(-w,w,b-max(a,0.)); }
        float lit(vec2 p,vec2 at){ vec3 L=vec3(at.x-p.x,${LAMP.height.toFixed(1)},at.y-p.y); float d=dot(L,L), y=L.y*inversesqrt(d); return y*smoothstep(.12,.8,y)/d; }
        void main(){
          vec3 ro=vec3(vP.x,0.,vP.y), rd=normalize(vec3(vLamp.xyz)-ro); float H=vBox.y, big=vBox.w;
          float o=hide(ro,rd,vec3(0.,mix(H*.36,H*.54,big),0.),vec3(vBox.x*.97,mix(H*.25,H*.46,big),vBox.z*.97)); if(big<.5) o=max(o,hide(ro,rd,vec3(0.,H*.72,vBox.z*.10),vec3(vBox.x*.78,H*.24,vBox.z*.46)));
          if(o<.01) discard;
          float S=${LAMP.spacing.toFixed(1)}, k=floor(vLane.y/S+.5), j=floor(vLane.y/S), all=uDay*.0044;
          for(int i=-1;i<=1;i++) all+=lit(vLane,vec2(${LAMP.offset},(k+float(i))*S))+lit(vLane,vec2(-${LAMP.offset},(j+float(i)+.5)*S));
          vec3 L=vLamp.xyz-ro; float d=dot(L,L), y=L.y*inversesqrt(d), mine=y*smoothstep(.12,.8,y)/d;
          gl_FragColor=vec4(.004,.004,.007,o*pow(min(1.,mine/all),.72)*.93*smoothstep(120.,80.,vAway));
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 0;
  }
  begin(time: TimeOfDay, on: boolean): boolean { this.n = 0; this.uniforms.uDay.value = time === 'night' ? 0.22 : 0.75; return (this.mesh.visible = on && TIMES[time].lamps > 0); }
  /** Lays the shadows of one car. `m` stands on the road under its middle; `facing` cars look the other way. */
  car(m: THREE.Matrix4, s: number, d: number, size: { width: number; length: number; height: number }, heavy: boolean, facing: boolean): void {
    if (s > TUNNEL.start - 12 && s < TUNNEL.end + 12) return; const e = m.elements, lane = d < LEFT ? d + OPPOSITE : d, way = facing ? -1 : 1, S = LAMP.spacing;
    for (const side of [1, -1] as const) for (const k of [0, 1]) {
      const base = side > 0 ? Math.floor(s / S) * S : (Math.floor(s / S - 0.5) + 0.5) * S, at = base + k * S, along = at - s; if (Math.abs(along) > 34 || this.n >= MOST || (at > TUNNEL.start && at < TUNNEL.end)) continue;
      const i = this.n++, [a, b, c, box, lamp, where] = this.rows as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute];
      a.setXYZW(i, e[0]!, e[4]!, e[8]!, e[12]!); b.setXYZW(i, e[1]!, e[5]!, e[9]!, e[13]!); c.setXYZW(i, e[2]!, e[6]!, e[10]!, e[14]!);
      box.setXYZW(i, size.width / 2, size.height, size.length / 2, heavy ? 1 : 0); lamp.setXYZW(i, (side * LAMP.offset - lane) * way, LAMP.height, -along * way, 0); where.setXYZW(i, lane, s, way, 0);
    }
  }
  end(): void { this.geo.instanceCount = this.n; for (const r of this.rows) r.needsUpdate = true; }
}
