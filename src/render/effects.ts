import * as THREE from 'three';
import type { Game } from '../sim/game';
import { clamp } from '../sim/math';
import { shared } from './glsl';

const COUNT = 150;
export interface Effects { mesh: THREE.Mesh; update(game: Game, dt: number, root: THREE.Object3D): void; sparks(at: THREE.Vector3, vel: THREE.Vector3, n: number): void; }

/** Tyre smoke and sparks from one fixed pool of soft sprites. */
export function createEffects(): Effects {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const P = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4), S = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); P.setUsage(THREE.DynamicDrawUsage); S.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPos', P); g.setAttribute('aLook', S);
  // aLook: opacity, kind (0 smoke, 1 spark), stretch direction on screen is taken from the motion.
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTimeOfDay: shared.uTimeOfDay },
    vertexShader: 'attribute vec4 aPos,aLook; varying vec2 vU; varying vec4 vL; void main(){ vU=position.xy; vL=aLook; vec4 v=viewMatrix*vec4(aPos.xyz,1.); v.xy+=position.xy*aPos.w*mix(vec2(1.),vec2(.35,1.),aLook.y); gl_Position=projectionMatrix*v; }',
    fragmentShader: 'uniform float uTimeOfDay; varying vec2 vU; varying vec4 vL; void main(){ float d=length(vU); float a=exp(-d*d*3.2)*smoothstep(1.,.6,d); vec3 smoke=uTimeOfDay>1.5?vec3(.62,.63,.65):uTimeOfDay>.5?vec3(.10,.095,.09):vec3(.24,.19,.17); gl_FragColor=vec4(mix(smoke,vec3(9.,4.2,1.1),vL.y),a*vL.x); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 7;
  const items = Array.from({ length: COUNT }, () => ({ life: 0, span: 1, size: 0, grow: 0, kind: 0, alpha: 0, p: new THREE.Vector3(), v: new THREE.Vector3() })); let next = 0; const owed = [0, 0, 0, 0], at = new THREE.Vector3();
  const add = (): (typeof items)[number] => { const it = items[next]!; next = (next + 1) % COUNT; return it; };
  return {
    mesh,
    sparks(from, vel, n) { for (let i = 0; i < n; i++) { const it = add(); it.kind = 1; it.life = it.span = 0.25 + Math.random() * 0.4; it.size = 0.03 + Math.random() * 0.03; it.grow = 0; it.alpha = 1; it.p.copy(from); it.v.copy(vel).multiplyScalar(0.55 + Math.random() * 0.4).add(at.set((Math.random() - 0.5) * 7, 1 + Math.random() * 4, (Math.random() - 0.5) * 7)); } },
    update(game, dt, root) {
      const car = game.player, wheels = car.spec.body.wheels;
      if (dt > 0) for (let i = 0; i < 4; i++) {
        const slip = car.wheelSlip(i), rate = car.speed > 2 || slip > 3 ? clamp((slip - 1.25) / 2.2, 0, 1) * 55 : 0; owed[i] = Math.min(4, owed[i]! + rate * dt);
        while (owed[i]! >= 1) { owed[i]!--; const it = add(), w = wheels[i]!; it.kind = 0; it.life = it.span = 0.8 + Math.random() * 0.7; it.size = 0.2; it.grow = 1.5 + Math.random(); it.alpha = 0.17 * clamp(slip / 3, 0.4, 1); it.p.copy(at.set(w.x, 0.1, w.z + w.radius * 0.5).applyMatrix4(root.matrixWorld)); it.v.set(car.velocity.x * 0.35 + (Math.random() - 0.5), 0.5 + Math.random() * 0.8, car.velocity.z * 0.35 + (Math.random() - 0.5)); }
      }
      let n = 0;
      for (const it of items) {
        if (it.life <= 0) continue; it.life -= dt; if (it.kind) it.v.y -= 9.8 * dt; else it.v.multiplyScalar(Math.exp(-dt * 2.2)); it.p.addScaledVector(it.v, dt); it.size += it.grow * dt;
        const t = clamp(it.life / it.span, 0, 1); P.setXYZW(n, it.p.x, it.p.y, it.p.z, it.size); S.setXYZW(n, it.alpha * (it.kind ? t : t * Math.min(1, (1 - t) * 8)), it.kind, 0, 0); n++;
      }
      g.instanceCount = n; mesh.visible = n > 0; if (n) P.needsUpdate = S.needsUpdate = true;
    },
  };
}
