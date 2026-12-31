import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** Share of the picture that the longest streak may cover. */
const LONGEST = 0.13;

/**
 * Motion blur worked out from the distance of every pixel, the way a real shutter sees it: the road beside the car
 * streaks, the skyline barely moves and the player's own car stays sharp. The alpha channel of the scene says how much
 * a surface keeps up with the player: 0 for the world, 1 for the player's own car, between them for traffic. See `setFlow`.
 */
class SpeedBlur extends ShaderPass {
  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt: number, mask: boolean): void {
    this.uniforms.tDepth!.value = read.depthTexture; super.render(renderer, write, read, dt, mask);
  }
}
export function createSpeedBlur(): ShaderPass {
  return new SpeedBlur({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1.78 }, uHit: { value: 0 }, uEdge: { value: 0 },
      /** Metres the camera travels while the shutter is open, in view space. */ uMove: { value: new THREE.Vector3() }, uProj: { value: new THREE.Matrix4() }, uBack: { value: new THREE.Matrix4() }, uFrame: { value: 0 },
    },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform highp sampler2D tDepth; uniform float uAspect,uHit,uEdge,uFrame; uniform vec2 uCenter; uniform vec3 uMove; uniform mat4 uProj,uBack; varying vec2 vU;
      vec2 streak(vec2 uv,float depth,float flow){
        vec4 v=uBack*vec4(vec3(uv,depth)*2.-1.,1.); vec3 p=v.xyz/v.w, q=p+uMove*flow; q.z=min(q.z,-.35);
        vec4 c=uProj*vec4(q,1.); vec2 d=c.xy/c.w*.5+.5-uv; float l=length(d*vec2(uAspect,1.)); return d*min(1.,${LONGEST}/max(l,1e-5));
      }
      void main(){
        vec4 here=texture2D(tDiffuse,vU); vec3 c=min(here.rgb,vec3(24.)); vec2 v=vU-uCenter; float len=length(v*vec2(uAspect,1.));
        if(here.a<.98 && dot(uMove,uMove)>1e-6){
          // The nearest thing just before and behind this pixel may be smeared across it, so its speed counts too.
          float depth=texture2D(tDepth,vU).r, flow=1.-here.a; vec2 r=v/max(length(v),1e-4)*min(.03,length(v)*.12);
          for(int i=0;i<2;i++){ vec2 at=vU+(i==0?r:-r); float z=texture2D(tDepth,at).r, a=texture2D(tDiffuse,at).a; if(z<depth&&a<.98){ depth=z; flow=1.-a; } }
          vec2 d=streak(vU,depth,flow);
          float span=length(d*vec2(uAspect,1.));
          if(span>.0012){
            // One bright pixel must not come back as a row of dots: brightness is weighed down while averaging, the soft
            // rim of the player's own car is left out, and long streaks get more samples.
            float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715)))), n=floor(clamp(span*900.,12.,36.)), w=1./(1.+max(c.r,max(c.g,c.b))); c*=w;
            for(int i=0;i<36;i++){ if(float(i)>=n) break; vec4 s=texture2D(tDiffuse,vU+d*((float(i)+j)/n-.5)); s.rgb=min(s.rgb,vec3(24.)); float k=(1.-smoothstep(.6,.9,s.a))/(1.+max(s.r,max(s.g,s.b))); c+=s.rgb*k; w+=k; }
            c/=w;
          }
        }
        float edge=smoothstep(.55,1.25,len); c*=1.-edge*uEdge;
        c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*vec3(1.2,.42,.38),uHit*(.25+.6*edge));
        gl_FragColor=vec4(c,1.);
      }`,
  });
}

/** Lets opaque surfaces write how much they keep up with the player. Whatever is not marked writes 1 and stays sharp. */
export function installFlow(): void { const C = THREE.ShaderChunk as Record<string, string>; C.opaque_fragment += '\n#ifdef VR_FLOW\n gl_FragColor.a=VR_FLOW;\n#endif\n'; }
/** Marks everything under `root`. Transparent ones leave the mark of what is behind them. */
export function setFlow(root: THREE.Object3D, flow: string | null): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.Material[]) {
      if (m.transparent) {
        if (m.blending !== THREE.NormalBlending && m.blending !== THREE.AdditiveBlending) continue;
        m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = m.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.blending = THREE.CustomBlending; m.needsUpdate = true;
      } else if (flow !== null && m.defines?.VR_FLOW !== flow) { m.defines = { ...m.defines, VR_FLOW: flow }; m.needsUpdate = true; }
    }
  });
}

const SPECKS = 150;
/** Dust in the air. It hangs still, so the car rushes through it. */
export function createAir(): { mesh: THREE.Mesh; set(at: THREE.Vector3, move: THREE.Vector3, power: number, time: number): void } {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(SPECKS * 4); for (let i = 0; i < seed.length; i++) { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; seed[i] = v - Math.floor(v); } g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = SPECKS;
  const u = { uAt: { value: new THREE.Vector3() }, uMove: { value: new THREE.Vector3() }, uPower: { value: 0 }, uTint: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `attribute vec4 aSeed; uniform vec3 uAt,uMove; uniform float uPower; varying float vA; varying vec2 vU;
      void main(){ vec3 box=vec3(46.,4.6,46.); vec3 p=mod(aSeed.xyz*box-uAt,box)-box*.5; p.y+=.5;
        vec4 a=viewMatrix*vec4(uAt+p,1.), b=viewMatrix*vec4(uAt+p+uMove*1.2,1.); float ahead=smoothstep(-3.,-6.,b.z); a.z=min(a.z,-.2); b.z=min(b.z,-.2);
        vec4 A=projectionMatrix*a, B=projectionMatrix*b; vec2 d=B.xy/B.w-A.xy/A.w; float asp=projectionMatrix[1][1]/projectionMatrix[0][0]; vec2 n=normalize(vec2(d.x*asp,d.y)+1e-5); n=vec2(-n.y/asp,n.x);
        vec4 c=mix(A,B,position.x); float size=(.004+.006*aSeed.w)*projectionMatrix[1][1]; c.xy+=n*position.y*max(size,c.w*.0011); gl_Position=c; vU=position.xy;
        float far=length(p); vA=uPower*ahead*smoothstep(23.,12.,far)*(.35+.65*aSeed.w); }`,
    fragmentShader: 'uniform vec3 uTint; varying float vA; varying vec2 vU; void main(){ float s=(1.-vU.y*vU.y)*smoothstep(0.,.3,vU.x)*smoothstep(1.,.5,vU.x); gl_FragColor=vec4(uTint,vA*s); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false;
  return { mesh, set(at, move, power, time) { mesh.visible = power > 0.01; u.uAt.value.copy(at); u.uMove.value.copy(move); u.uPower.value = power; if (time > 1.5) u.uTint.value.setRGB(1.1, 1.12, 1.15); else if (time > 0.5) u.uTint.value.setRGB(0.62, 0.6, 0.62); else u.uTint.value.setRGB(1.35, 1.0, 0.8); } };
}
