import { PRIVATE_KIND_NAMES } from '../config/traffic';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CARS } from '../config/cars';
import type { CarId } from '../config/cars';
import { LOOK, QUALITY, TIMES, TUNNEL } from '../config/graphics';
import type { Quality, QualityName, ShadowLevel, TimeOfDay } from '../config/graphics';
import type { Game } from '../sim/game';
import { clamp, nlerp } from '../sim/math';
import type { Quat } from '../sim/math';
import { newPose, sampleRoad } from '../sim/road';
import { fallbacks, loadClouds, loadHdr, loadModel, loadSurface, makeSurface } from './assets';
import { CameraRig } from './camera';
import type { CameraSettings, Shot } from './camera';
import { PARKED } from '../config/routes';
import { STOCK } from '../config/looks';
import type { Look } from '../config/looks';
import { portrait } from './portrait';
import { installHaze, shared } from './glsl';
import { createHeroCar } from './heroCar';
import type { HeroCar } from './heroCar';
import { createRoadWorld3D } from './roadWorld';
import type { RoadWorld } from './roadWorld';
import { cloudMap, createProbes, createSky, createWater } from './sky';
import { LampShadows, SunShadows } from './shadows';
import type { Probes } from './sky';
import { createEffects } from './effects';
import { createAir, createSpeedBlur, installFlow, setFlow } from './speed';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { createTrafficCars } from './trafficCars';
import type { TrafficCars } from './trafficCars';

export interface ViewSettings extends CameraSettings { quality: QualityName; resolution: number; dynamic: boolean; shadows: ShadowLevel; reflections: boolean; time: TimeOfDay; motionBlur: number; }
export interface ViewStats { scale: number; width: number; height: number; calls: number; triangles: number; gpu: string; heroTriangles: number; heroDraws: number; }

/** Seconds the shutter is open. Longer than a film camera's, because a game picture is smaller than the world. */
const SHUTTER = 0.027;
/** Traffic on our side keeps up with a good part of our speed, oncoming traffic with none of it. */
const FLOW_TRAFFIC = '(vRoad.x<-10.6?.3:.76)';

export class WebGLUnavailable extends Error {}

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly stats: ViewStats = { scale: 1, width: 0, height: 0, calls: 0, triangles: 0, gpu: '', heroTriangles: 0, heroDraws: 0 };
  /** Debug camera override, used by capture tooling only. */
  override: { eye: THREE.Vector3; target: THREE.Vector3; fov: number; /** Photographs for the menus: streaks as if driving. */ moving?: boolean } | null = null;
  /** Slow tracking shot behind the menus. */
  menu = false;
  /** The look each car is given when its model arrives. */
  looks: (id: CarId) => Look = () => STOCK;
  /** A still composition around the parked car. Takes the place of the tracking shot. */
  shot: Shot | null = null;
  /** How far the menu has turned the front left wheel, radians. */
  roll = 0;
  /** How fast time runs, 1 normally. Slow motion has a short shutter. */
  pace = 1;
  settings: ViewSettings;
  private composer!: EffectComposer; private bloom!: UnrealBloomPass; private readonly blur: ShaderPass = createSpeedBlur(); private hdr: THREE.DataTexture | null = null;
  private readonly effects = createEffects(); private readonly air = createAir(); private readonly move = new THREE.Vector3(); private frames = 0;
  /** Fades out after a crash. */
  private hurt = 0;
  private hero!: HeroCar; private cars!: TrafficCars; private world!: RoadWorld; private probes!: Probes; private readonly sun = new SunShadows(); private readonly lampShadows = new LampShadows();
  private readonly heroes = new Map<CarId, HeroCar>(); private readonly loading = new Map<CarId, Promise<void>>(); private shown: CarId | null = null;
  private quality: Quality; private exposure = 1; private environment: 'open' | 'tunnel' | 'menu' = 'open';
  private readonly pos = new THREE.Vector3(); private readonly rot = new THREE.Quaternion(); private readonly q: Quat = { x: 0, y: 0, z: 0, w: 1 };
  private readonly tmp = new THREE.Vector3(); private readonly road = newPose(); private readonly fwd = new THREE.Vector3();
  private slow = 0; private fast = 0; private backoff = 5; private avg = 1 / 60;

  constructor(canvas: HTMLCanvasElement, settings: ViewSettings) {
    this.settings = settings; this.quality = QUALITY[settings.quality];
    if (!document.createElement('canvas').getContext('webgl2')) throw new WebGLUnavailable('WebGL 2 is unavailable');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.stats.gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    installHaze(); installFlow();
  }

  async load(car: CarId): Promise<void> {
    const extra = __ALL_CARS__ ? PRIVATE_KIND_NAMES : [], more = Promise.all(extra.map((k) => loadModel(`${k}-traffic`)));
    const [hero, sedan, suv, van, m4, coupe, classic, hdr, road, wall, clouds] = await Promise.all([
      loadModel(CARS[car].model), loadModel('sedan'), loadModel('suv'), loadModel('van'), loadModel('m4-traffic'), loadModel('carrera4s-traffic'), loadModel('turbo930-traffic'), loadHdr('evening'),
      loadSurface('road', () => makeSurface([74, 75, 78], 0.35, 3)), loadSurface('wall', () => makeSurface([128, 126, 120], 0.12, 8)), loadClouds(),
    ]);
    const { scene } = this;
    scene.fog = new THREE.FogExp2(0xffffff, LOOK.fog);
    this.hdr = hdr; if (clouds) cloudMap.value = clouds;
    this.sun.add(scene);
    this.world = createRoadWorld3D(road, wall, this.quality);
    this.cars = createTrafficCars({ sedan, suv, van, m4, coupe, classic, ...Object.fromEntries((await more).map((m, i) => [extra[i]!, m])) }, this.sun, this.lampShadows);
    const first = createHeroCar(hero, CARS[car]); first.setLook(this.looks(car)); this.heroes.set(car, first); this.loading.set(car, Promise.resolve());
    scene.add(createSky(), createWater(), this.world.group, this.lampShadows.mesh, this.cars.group, this.effects.mesh, this.air.mesh); setFlow(this.cars.group, FLOW_TRAFFIC); setFlow(this.world.group, '0.'); setFlow(scene, null); { const m = this.effects.mesh.material as THREE.Material; m.blendSrcAlpha = THREE.OneFactor; } // Sparks and glass stay sharp in the motion blur.
    this.setTime(); this.show(car);
    this.applyQuality();
  }

  /** Relights the world for the chosen time of day. */
  private setTime(): void {
    const t = TIMES[this.settings.time]; this.probes?.dispose(); this.probes = createProbes(this.renderer, this.hdr, sampleRoad(PARKED.s).heading, t.index);
    this.environment = 'open'; this.scene.environment = this.probes.open; (this.scene.fog as THREE.FogExp2).color.setRGB(1, t.index, 1);
    shared.uTimeOfDay.value = t.index; shared.uLampPower.value = t.lamps; shared.uGlow.value = t.glow; this.sun.key.color.setRGB(...t.key); this.exposure = t.exposure; this.bloomPower();
    this.hero?.setHeadlights(t.beam);
  }
  private bloomPower(): void { if (this.bloom) this.bloom.strength = TIMES[this.settings.time].bloom; }
  /** Reddens the edges of the picture for a moment. */
  hit(power: number): void { this.hurt = Math.max(this.hurt, power); }
  /** What flies off the car where it was touched. `at` is on the car: to the right and forwards, m. */
  strike(game: Game, at: { x: number; z: number }, power: number, crash: boolean): void {
    const p = game.player, r = p.right, w = p.fwd, l = Math.hypot(at.x, at.z * 0.35) || 1; this.tmp.set(p.pose.pos.x + r.x * at.x + w.x * at.z, p.pose.pos.y + 0.05, p.pose.pos.z + r.z * at.x + w.z * at.z);
    this.effects.burst(this.tmp, new THREE.Vector3(p.velocity.x, p.velocity.y, p.velocity.z), new THREE.Vector3((r.x * at.x + w.x * at.z * 0.35) / -l, 0.1, (r.z * at.x + w.z * at.z * 0.35) / -l), power, crash); if (crash && game.options.mode === 'cutup') this.rig.crash(Math.sign(at.x) || 1);
  }

  /** Fetches and compiles a car once. It stays hidden until the game drives it. */
  loadCar(id: CarId): Promise<void> {
    let job = this.loading.get(id);
    if (!job) this.loading.set(id, (job = (async () => {
      const hero = createHeroCar(await loadModel(CARS[id].model), CARS[id]), r = this.renderer; hero.setLook(this.looks(id));
      r.setRenderTarget(this.composer.renderTarget1); const ready = r.compileAsync(hero.root, this.rig.camera, this.scene); r.setRenderTarget(null); await ready;
      hero.root.traverse((o) => { if (o instanceof THREE.Mesh) for (const t of Object.values(o.material as object)) if (t instanceof THREE.Texture && t.image) r.initTexture(t); });
      this.heroes.set(id, hero);
    })()));
    return job;
  }
  /** Repaints a car that is already loaded. */
  dress(id: CarId, look: Look): void { this.heroes.get(id)?.setLook(look); }
  partsOf(id: CarId): { caliper: boolean; clear: boolean } { return this.heroes.get(id)?.parts ?? { caliper: true, clear: true }; }
  /** Photographs the car on show in clear daylight, for the menus. */
  photograph(): string {
    if (!this.hero || this.hero.fallback) return ''; const was = this.settings; this.settings = { ...was, time: 'day' }; this.setTime(); const T = TIMES.day; this.scene.environment = this.probes.menu; this.scene.environmentIntensity = T.environment; shared.uInside.value = 0; this.sun.key.intensity = T.keyPower;
    this.sun.aim(this.hero.root.position, 0, -1, 'day');
    const url = portrait(this.renderer, this.scene, this.hero.root, 1.05); this.settings = was; this.setTime(); return url;
  }
  private show(id: CarId): void {
    const next = this.heroes.get(id); if (!next || next === this.hero) return;
    if (this.hero) { this.scene.remove(this.hero.root); }
    this.hero = next; this.scene.add(next.root); next.setHeadlights(TIMES[this.settings.time].beam); this.rig.car = CARS[id]; this.shown = id;
    this.stats.heroTriangles = next.stats.triangles; this.stats.heroDraws = next.stats.draws;
  }

  get missing(): string[] { return [...fallbacks]; }

  /** Compiles every program up front, so the first corner and the tunnel do not hitch. */
  async warm(): Promise<void> {
    // Programs depend on where they draw. The game draws into the composer's buffer, so compile for that.
    this.renderer.setRenderTarget(this.composer.renderTarget1);
    const ready = this.renderer.compileAsync(this.scene, this.rig.camera);
    this.renderer.setRenderTarget(null); await ready;
  }

  /**
   * Draws everything once, whatever its distance, at each of the places given and where the car stands. Geometry, textures and
   * driver-side shaders all reach the GPU while the page is loading instead of on first sight.
   */
  exercise(game: Game, ...places: number[]): void {
    const at = game.s;
    for (const s of [...places, at]) {
      game.s = s; this.render(game, 1, 0, 0);
      const undo: (() => void)[] = [];
      this.scene.traverse((o) => {
        const { visible, frustumCulled } = o; o.visible = true; o.frustumCulled = false; undo.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; });
        if (o instanceof THREE.InstancedMesh && o.count === 0) { o.count = 1; undo.push(() => { o.count = 0; }); }
      });
      this.blur.enabled = true; /* otherwise first used, and first compiled, on the road */ this.composer.render(0); for (const f of undo) f();
    }
    this.renderer.getContext().finish(); this.snap(); this.render(game, 1, 0, 0);
  }

  apply(settings: ViewSettings): void {
    const changed = settings.quality !== this.settings.quality || settings.resolution !== this.settings.resolution || settings.shadows !== this.settings.shadows || settings.reflections !== this.settings.reflections;
    const relight = settings.time !== this.settings.time; this.settings = { ...settings }; if (relight) this.setTime();
    if (changed) { this.quality = QUALITY[settings.quality]; this.applyQuality(); }
    // Fixed resolution means full resolution, also for the benchmark: nothing the automatic control took away earlier may linger.
    else if (!settings.dynamic && this.stats.scale !== 1) { this.stats.scale = 1; this.slow = this.fast = 0; this.resize(); }
  }

  private applyQuality(): void {
    const q = this.quality, r = this.renderer;
    this.composer?.dispose(); this.bloom?.dispose();
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.composer = new EffectComposer(r, target);
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), LOOK.bloom.strength, LOOK.bloom.radius, LOOK.bloom.threshold); this.bloom.enabled = q.bloom;
    this.composer.addPass(this.blur); this.composer.addPass(this.bloom); const out = new OutputPass(); out.material.fragmentShader = out.material.fragmentShader.replace(/\}\s*$/, 'gl_FragColor.a=1.; }'); this.composer.addPass(out); this.bloomPower();
    this.sun.set(this.settings.shadows); this.world.setReflections(q.lampSpecular && this.settings.reflections);
    this.world.setAnisotropy(Math.min(q.anisotropy, r.capabilities.getMaxAnisotropy()));
    this.stats.scale = 1; this.slow = this.fast = 0; this.resize();
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), q = this.quality;
    // The ceiling is meant for a computer screen. A small, very sharp one, such as a phone, may use more of its pixels for the same work.
    const ratio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio * Math.min(2, Math.max(1, Math.sqrt(1.3e6 / Math.max(1, w * h))))) * this.settings.resolution * this.stats.scale;
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    this.rig.camera.aspect = w / h; this.rig.camera.updateProjectionMatrix();
    this.stats.width = Math.round(w * ratio); this.stats.height = Math.round(h * ratio);
  }

  /** Lowers 3D resolution quickly when frames run long and raises it back cautiously. */
  private adapt(dt: number): void {
    if (!this.settings.dynamic || dt > 0.25) return;
    this.avg += (dt - this.avg) * 0.05;
    const s = this.stats;
    if (this.avg > 0.0188) { this.slow += dt; this.fast = 0; } else { this.slow = 0; this.fast += dt; }
    if (this.slow > 0.9 && s.scale > this.quality.minScale) { s.scale = Math.max(this.quality.minScale, s.scale * 0.88); this.slow = 0; this.backoff = Math.min(60, this.backoff * 1.7); this.avg = 1 / 60; this.resize(); }
    else if (this.fast > this.backoff && s.scale < 1) { s.scale = Math.min(1, s.scale * 1.08); this.fast = 0; this.avg = 1 / 60; this.resize(); }
  }

  render(game: Game, alpha: number, dt: number, simDt: number): void {
    this.adapt(dt); if (game.player.spec.id !== this.shown) this.show(game.player.spec.id);
    const { player } = game, size = player.spec.body, a = player.prev, b = player.pose;
    this.pos.set(a.pos.x, a.pos.y, a.pos.z).lerp(this.tmp.set(b.pos.x, b.pos.y, b.pos.z), alpha);
    nlerp(a.rot, b.rot, alpha, this.q); this.rot.set(this.q.x, this.q.y, this.q.z, this.q.w);
    shared.uTime.value += simDt;

    sampleRoad(game.s, 0, this.road); const r = this.road;
    const horizontal = Math.hypot(r.fx, r.fz), ahead = ((this.pos.x - r.x) * r.fx + (this.pos.z - r.z) * r.fz) / horizontal;
    const lateral = (this.pos.x - r.x) * r.rx + (this.pos.z - r.z) * r.rz;
    shared.uHero.value.set(game.s + ahead, lateral, Math.sin(r.heading), Math.cos(r.heading));
    this.fwd.set(0, 0, -1).applyQuaternion(this.rot); shared.uBeam.value.y = Math.atan2(this.fwd.x, -this.fwd.z) - r.heading;
    shared.uHeroPos.value.set(this.pos.x, r.y + ahead * r.fy, this.pos.z);

    this.hero.apply(this.pos, this.rot, b, a, alpha, player.speed, this.roll);
    this.hero.setLights(player.braking && !player.reversing, player.reversing, simDt);
    if (this.shot && !this.override) this.rig.still(dt, this.pos, this.rot, this.shot, this.settings.reducedMotion);
    else if (this.menu) this.rig.showcase(simDt, this.pos, this.rot, game.s, this.settings.reducedMotion);
    else this.rig.update(simDt, this.pos, this.rot, player, game.s, this.settings);
    if (this.override) { const c = this.rig.camera; c.position.copy(this.override.eye); c.up.set(0, 1, 0); c.lookAt(this.override.target); c.fov = this.override.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
    this.hero.setInterior(this.rig.mode === 'cockpit' && !!this.rig.car.cockpit && !this.menu && !this.shot);

    this.hero.root.updateMatrixWorld(); this.effects.update(game, simDt, this.hero.root); this.streak(game, simDt); this.portal(game.s, simDt, this.shot !== null && game.parked && game.s === PARKED.s);
    this.sun.aim(this.pos, r.fx / horizontal, r.fz / horizontal, this.settings.time);
    this.world.update(game.s, this.quality);
    this.cars.update(game.traffic, alpha, shared.uTime.value, this.quality, { pos: this.hero.root.position, rot: this.rot, width: size.halfWidth * 2, length: size.tailZ - size.noseZ, height: size.height, d: lateral }, game.s, this.lampShadows.begin(this.settings.time, this.sun.on));

    this.renderer.info.reset();
    this.composer.render(simDt);
    this.stats.calls = this.renderer.info.render.calls; this.stats.triangles = this.renderer.info.render.triangles;
  }

  /** Reflections, key light and exposure follow the car through the portals. */
  private portal(s: number, dt: number, lit: boolean): void {
    const depth = s > TUNNEL.start && s < TUNNEL.end ? Math.min(s - TUNNEL.start, TUNNEL.end - s) : -Math.min(Math.abs(s - TUNNEL.start), Math.abs(s - TUNNEL.end));
    const want = clamp((depth + 4) / 22, 0, 1);
    shared.uInside.value = want;
    const kind = want > 0.5 ? 'tunnel' : lit ? 'menu' : 'open';
    if (kind !== this.environment) { this.environment = kind; this.scene.environment = this.probes[kind]; }
    // The two probes meet at a common low level, so the swap itself is not visible.
    const meet = 0.32, k = Math.abs(want - 0.5) * 2;
    this.scene.environmentIntensity = meet + ((kind === 'tunnel' ? LOOK.tunnelEnvironment : TIMES[this.settings.time].environment) - meet) * k;
    this.sun.key.intensity = TIMES[this.settings.time].keyPower * (1 - want);
    // The eye settles in about a second: bright strips on entry, a soft bloom at the exit.
    const goal = want > 0.5 ? 0.88 : TIMES[this.settings.time].exposure;
    this.exposure += (goal - this.exposure) * (1 - Math.exp(-dt * 1.7)); this.renderer.toneMappingExposure = this.exposure;
  }
  snap(): void { this.rig.snap(); this.exposure = TIMES[this.settings.time].exposure; }

  /** What the shutter sees: streaks as long as the way travelled while it is open, dust in the air, and a red flash after a hit. */
  private streak(game: Game, dt: number): void {
    const u = this.blur.uniforms as Record<string, { value: never }>, set = (k: string, v: unknown): void => { u[k]!.value = v as never; }, cam = this.rig.camera, driving = game.phase === 'running' && !this.shot && !this.menu && (!this.override || this.override.moving === true), o = this.settings;
    this.hurt *= Math.exp(-dt * 2.2); const calm = o.reducedMotion ? 0 : 1, v = game.player.velocity, fast = driving ? clamp((game.player.speed - 5) / 20, 0, 1) * calm : 0;
    this.move.set(v.x, v.y, v.z).multiplyScalar(-SHUTTER * fast * o.motionBlur * this.pace); this.frames = (this.frames + 1) % 64;
    this.air.set(cam.position, this.tmp.set(v.x, v.y, v.z).multiplyScalar(-SHUTTER), clamp((game.player.speed - 28) / 45, 0, 1) * 0.3 * o.speedEffects * calm * (driving ? 1 : 0), shared.uTimeOfDay.value);
    set('uHit', driving ? this.hurt * calm : 0); set('uEdge', clamp((game.player.speed - 30) / 55, 0, 1) * 0.26 * o.speedEffects * (driving ? calm : 0)); this.blur.enabled = this.move.lengthSq() > 1e-4 || (driving && this.hurt > 0.01); if (!this.blur.enabled) return;
    // The vanishing point is where the car is really going, not where the nose points.
    const c = this.blur.uniforms.uCenter!.value as THREE.Vector2; this.tmp.set(v.x, v.y, v.z).normalize().multiplyScalar(400).add(cam.position).project(cam);
    if (this.tmp.z < 1 && !this.rig.lookBack) c.set(clamp(this.tmp.x * 0.5 + 0.5, 0.2, 0.8), clamp(this.tmp.y * 0.5 + 0.5, 0.3, 0.8)); else c.set(0.5, 0.52);
    (this.blur.uniforms.uMove!.value as THREE.Vector3).copy(this.move).transformDirection(cam.matrixWorldInverse).multiplyScalar(this.move.length()); (this.blur.uniforms.uProj!.value as THREE.Matrix4).copy(cam.projectionMatrix); (this.blur.uniforms.uBack!.value as THREE.Matrix4).copy(cam.projectionMatrixInverse); set('uAspect', cam.aspect); set('uFrame', this.frames);
  }
}
