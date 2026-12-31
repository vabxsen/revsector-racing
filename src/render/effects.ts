import * as THREE from 'three';
import type { Game } from '../sim/game';
import { clamp } from '../sim/math';
import { shared } from './glsl';

const COUNT = 420;
const SMOKE = 0, SPARK = 1, SHARD = 2, GLASS = 3;
export interface Effects { mesh: THREE.Mesh; update(game: Game, dt: number, root: THREE.Object3D): void; /** What flies off at a hit: sparks always, and with a crash also paint, plastic and glass. */ burst(at: THREE.Vector3, vel: THREE.Vector3, away: THREE.Vector3, power: number, crash: boolean): void; }

/** Tyre smoke, sparks, broken parts and glass from one fixed pool. */
export function createEffects(): Effects {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const row = (name: string): THREE.InstancedBufferAttribute => { const a = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  // aPos: place and size. aLook: opacity, kind, turn, own random number. aGo: velocity as the camera sees it.
  const P = row('aPos'), S = row('aLook'), V = row('aGo');
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTimeOfDay: shared.uTimeOfDay },
    vertexShader: `attribute vec4 aPos,aLook,aGo; varying vec2 vU; varying vec4 vL;
      void main(){ vU=position.xy; vL=aLook; vec4 v=viewMatrix*vec4(aPos.xyz,1.); float k=aLook.y; vec2 q=position.xy;
        if(k>.5&&k<1.5){ // A spark is a streak along its own way across the picture.
          vec2 go=(viewMatrix*vec4(aGo.xyz,0.)).xy*.018; float l=length(go); vec2 n=l>1e-4?go/l:vec2(0.,1.); v.xy+=n*q.y*(aPos.w+min(l,.55))+vec2(n.y,-n.x)*q.x*max(aPos.w*.45,-v.z*.0011);
        } else if(k>1.5){ // Broken pieces tumble: the card turns and narrows.
          float a=aLook.z, c=cos(a), s=sin(a); q*=vec2(1.,.35+.65*abs(sin(a*1.7+aLook.w*6.))); q.x*=.55+.6*aLook.w; v.xy+=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*aPos.w;
        } else v.xy+=q*aPos.w;
        gl_Position=projectionMatrix*v; }`,
    fragmentShader: `uniform float uTimeOfDay; varying vec2 vU; varying vec4 vL;
      void main(){ float k=vL.y; float light=uTimeOfDay>1.5?1.:uTimeOfDay>.5?.16:.45;
        if(k<.5){ float d=length(vU); float a=exp(-d*d*3.2)*smoothstep(1.,.6,d); vec3 smoke=uTimeOfDay>1.5?vec3(.62,.63,.65):uTimeOfDay>.5?vec3(.10,.095,.09):vec3(.24,.19,.17); gl_FragColor=vec4(smoke,a*vL.x); }
        else if(k<1.5){ float a=(1.-smoothstep(.2,1.,abs(vU.x)))*(1.-vU.y*vU.y); gl_FragColor=vec4(mix(vec3(9.,2.6,.5),vec3(15.,9.,4.),vL.x),a*min(1.,vL.x*1.6)); }
        else if(k<2.5){ float cut=step(abs(vU.x)*.8+abs(vU.y)*(.5+vL.w),1.05); if(cut<.5) discard; vec3 c=vL.w<.5?vec3(.035,.036,.04):vL.w<.8?vec3(.30,.31,.33):vec3(.55,.05,.03); gl_FragColor=vec4(c*light*(.7+.5*abs(sin(vL.z*1.7))),vL.x); }
        else { float cut=step(abs(vU.x)+abs(vU.y),1.); if(cut<.5) discard; float flash=pow(abs(sin(vL.z*1.3+vL.w*9.)),10.); gl_FragColor=vec4(vec3(.62,.72,.78)*light+vec3(1.,.95,.88)*flash*(uTimeOfDay>1.5?3.:2.2),vL.x*(.45+.55*flash)); } }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 7;
  const items = Array.from({ length: COUNT }, () => ({ life: 0, span: 1, size: 0, grow: 0, kind: 0, alpha: 0, turn: 0, spin: 0, own: 0, p: new THREE.Vector3(), v: new THREE.Vector3() })); let next = 0, rub = 0; const owed = [0, 0, 0, 0], at = new THREE.Vector3(), out = new THREE.Vector3();
  const add = (kind: number, from: THREE.Vector3, life: number, size: number): (typeof items)[number] => { const it = items[next]!; next = (next + 1) % COUNT; it.kind = kind; it.life = it.span = life; it.size = size; it.grow = 0; it.alpha = 1; it.turn = Math.random() * 6.3; it.spin = (Math.random() - 0.5) * 26; it.own = Math.random(); it.p.copy(from); return it; };
  const any = (k: number): number => (Math.random() - 0.5) * k;
  const spark = (from: THREE.Vector3, vel: THREE.Vector3, away: THREE.Vector3, hard: number): void => { const it = add(SPARK, from, 0.22 + Math.random() * 0.5, 0.022 + Math.random() * 0.026); it.v.copy(vel).multiplyScalar(0.78 + Math.random() * 0.26).addScaledVector(away, Math.random() * hard).add(at.set(any(5), 0.6 + Math.random() * 4.2, any(5))); };
  return {
    mesh,
    burst(from, vel, away, power, crash) {
      for (let i = Math.min(110, Math.round(12 + power * 16)); i > 0; i--) spark(out.copy(from).addScaledVector(vel, -Math.random() * (crash ? 3.6 : 2) / (vel.length() + 1)), vel, away, 5 + power);
      if (!crash) return;
      for (let i = 0; i < 34; i++) { const it = add(SHARD, at.copy(from).add(out.set(any(0.7), any(0.5), any(0.7))), 1.5 + Math.random() * 1.3, 0.05 + Math.random() ** 2 * 0.24); it.v.copy(vel).multiplyScalar(0.72 + Math.random() * 0.32).addScaledVector(away, 1 + Math.random() * 5).add(at.set(any(5), 1.2 + Math.random() * 4.6, any(5))); }
      for (let i = 0; i < 90; i++) { const it = add(GLASS, at.copy(from).add(out.set(any(0.8), 0.25 + any(0.4), any(0.8))), 1.1 + Math.random() * 1.2, 0.022 + Math.random() * 0.04); it.v.copy(vel).multiplyScalar(0.74 + Math.random() * 0.3).addScaledVector(away, Math.random() * 4).add(at.set(any(6), 1 + Math.random() * 4.4, any(6))); }
      for (let i = 0; i < 9; i++) { const it = add(SMOKE, at.copy(from).add(out.set(any(0.8), any(0.4), any(0.8))), 0.9 + Math.random() * 0.8, 0.35); it.grow = 2 + Math.random() * 1.4; it.alpha = 0.3; it.v.copy(vel).multiplyScalar(0.55).add(at.set(any(1.5), 0.7 + Math.random(), any(1.5))); }
    },
    update(game, dt, root) {
      const car = game.player, body = car.spec.body, wheels = body.wheels, ground = shared.uHeroPos.value.y;
      if (dt > 0) {
        for (let i = 0; i < 4; i++) {
          const slip = car.wheelSlip(i), rate = car.speed > 2 || slip > 3 ? clamp((slip - 1.25) / 2.2, 0, 1) * 55 : 0; owed[i] = Math.min(4, owed[i]! + rate * dt);
          while (owed[i]! >= 1) { owed[i]!--; const w = wheels[i]!, it = add(SMOKE, at.set(w.x, 0.1, w.z + w.radius * 0.5).applyMatrix4(root.matrixWorld), 0.8 + Math.random() * 0.7, 0.2); it.grow = 1.5 + Math.random(); it.alpha = 0.17 * clamp(slip / 3, 0.4, 1); it.v.set(car.velocity.x * 0.35 + any(1), 0.5 + Math.random() * 0.8, car.velocity.z * 0.35 + any(1)); }
        }
        // Metal along a wall or another car throws a steady tail of sparks.
        rub = game.phase === 'running' && game.scraping > 8 ? Math.min(6, rub + clamp(game.scraping / 45, 0.3, 1.3) * 110 * dt) : 0;
        while (rub >= 1) { rub--; const side = game.scrapeSide || 1; out.set(-car.right.x * side, 0, -car.right.z * side); spark(at.set(side * (body.halfWidth + 0.02), 0.45 + any(0.4), body.noseZ + Math.random() * (body.tailZ - body.noseZ)).applyMatrix4(root.matrixWorld).clone(), new THREE.Vector3(car.velocity.x, car.velocity.y, car.velocity.z), out, 2.5); }
      }
      let n = 0;
      for (const it of items) {
        if (it.life <= 0) continue; it.life -= dt; if (it.life <= 0) continue;
        if (it.kind === SMOKE) it.v.multiplyScalar(Math.exp(-dt * 2.2)); else { it.v.y -= 9.8 * dt; it.v.multiplyScalar(Math.exp(-dt * (it.kind === SPARK ? 0.9 : 0.5))); }
        it.p.addScaledVector(it.v, dt); it.size += it.grow * dt; it.turn += it.spin * dt;
        // Pieces hop along the road and come to rest.
        const floor = ground + 0.02; if (it.kind !== SMOKE && it.p.y < floor && it.v.y < 0) { it.p.y = floor; it.v.y *= -0.34; const drag = it.kind === SPARK ? 0.75 : 0.62; it.v.x *= drag; it.v.z *= drag; it.spin *= 0.6; }
        const t = clamp(it.life / it.span, 0, 1), show = it.kind === SMOKE ? t * Math.min(1, (1 - t) * 8) : it.kind === SPARK ? t : Math.min(1, t * 4);
        P.setXYZW(n, it.p.x, it.p.y, it.p.z, it.size); S.setXYZW(n, it.alpha * show, it.kind, it.turn, it.own); V.setXYZW(n, it.v.x - car.velocity.x, it.v.y - car.velocity.y, it.v.z - car.velocity.z, 0); n++;
      }
      g.instanceCount = n; mesh.visible = n > 0; if (n) P.needsUpdate = S.needsUpdate = V.needsUpdate = true;
    },
  };
}
