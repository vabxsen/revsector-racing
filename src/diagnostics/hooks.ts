import * as THREE from 'three';
import type { Game } from '../sim/game';
import type { GameAudio } from '../audio/audio';
import type { Controls } from '../input/controls';
import type { View } from '../render/view';
import type { CameraMode } from '../config/camera';
import { neutralInput } from '../sim/input';
import type { DriveInput } from '../sim/input';
import { DT } from '../sim/loop';
import { basisQuat } from '../sim/math';
import { LANE_CENTERS, newPose, sampleRoad, wrapS } from '../sim/road';
import type { CarId } from '../config/cars';
import type { Density } from '../config/traffic';

export interface HookHost { game: Game; view: View; audio: GameAudio; controls: Controls; setPaused(p: boolean): void; frame(): void; }

/** Capture and test controls. Only reachable from dev and test builds. */
export function installHooks(host: HookHost): void {
  const { game, view } = host, input = neutralInput(), road = newPose(), q = { x: 0, y: 0, z: 0, w: 1 };
  const api = {
    game, view, audio: host.audio, controls: host.controls, THREE, sampleRoad,
    /** Swaps the player's car, loading it first. */
    async car(id: CarId): Promise<void> { await view.loadCar(id); game.start({ ...game.options, car: id }); host.frame(); },
    /** Jumps to a route distance with fresh traffic and holds the simulation. */
    stage(o: { s: number; lane?: number; kmh?: number; density?: Density; seed?: number; settle?: number; input?: Partial<DriveInput> }): void {
      host.setPaused(true); view.menu = false; view.shot = null; view.apply({ ...view.settings, dynamic: false });
      const speed = (o.kmh ?? 120) / 3.6, d = LANE_CENTERS[o.lane ?? 2]!;
      if (game.phase !== 'running') game.start({ ...game.options, density: o.density ?? 'normal' });
      sampleRoad(o.s, d, road); basisQuat(road.rx, road.ry, road.rz, road.ux, road.uy, road.uz, road.fx, road.fy, road.fz, q);
      game.player.place(road.x, road.y, road.z, q, speed); game.s = wrapS(o.s); game.d = d;
      game.traffic.reset(o.density ?? 'normal', game.s, speed); host.frame(); view.snap();
      api.step(o.settle ?? 60, o.input ?? { throttle: 0.25 });
    },
    /** Runs physics ticks, steering along the current lane unless told otherwise. */
    step(n: number, set: Partial<DriveInput> = {}): void {
      Object.assign(input, neutralInput(), set);
      for (let i = 0; i < n; i++) {
        if (set.steer === undefined) { const speed = game.player.speed; const keep = { ...input }; game.autopilot.drive(DT, game.player, game.s, game.d, game.traffic, speed, input, false); input.throttle = keep.throttle; input.brake = keep.brake; input.handbrake = keep.handbrake; }
        game.tick(input); const v = game.player.pose, h = view.scene.getObjectByName('Hero')!; h.position.set(v.pos.x, v.pos.y, v.pos.z); h.quaternion.set(v.rot.x, v.rot.y, v.rot.z, v.rot.w); if (i % 2 === 0) view.rig.update(DT * 2, view.scene.getObjectByName('Hero')!.position, view.scene.getObjectByName('Hero')!.quaternion, game.player, game.s, view.settings);
      }
      host.frame();
    },
    camera(mode: CameraMode, back = false): void { view.menu = false; view.shot = null; view.rig.mode = mode; view.rig.lookBack = back; view.override = null; view.snap(); host.frame(); host.frame(); },
    /** Places a free camera in the car's own frame: right, up, back. */
    orbit(x: number, y: number, z: number, tx = 0, ty = 0.7, tz = 0, fov = 40, moving = false): void {
      const h = view.scene.getObjectByName('Hero')!; h.updateMatrixWorld(true);
      view.override = { eye: new THREE.Vector3(x, y, z).applyMatrix4(h.matrixWorld), target: new THREE.Vector3(tx, ty, tz).applyMatrix4(h.matrixWorld), fov, moving }; host.frame();
    },
    /** One car alone, drawn over black and over white, so its outline can be worked out exactly. */
    async cutout(id: CarId, w: number, h: number): Promise<string[]> {
      await api.car(id); game.park(id, 1000, 1.825); view.apply({ ...view.settings, time: 'day', dynamic: false }); view.shot = 'inspect'; view.menu = false; host.setPaused(true); host.frame();
      const r = view.renderer, scene = view.scene, hero = scene.getObjectByName('Hero')!, hidden: THREE.Object3D[] = [], hide = (o: THREE.Object3D): void => { if (o.visible) { o.visible = false; hidden.push(o); } };
      for (const o of scene.children) if (o !== hero && !(o instanceof THREE.Light)) hide(o); hero.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).blending !== THREE.NormalBlending) hide(o); });
      const cam = new THREE.PerspectiveCamera(17, w / h, 1, 60), fog = scene.fog, size = r.getSize(new THREE.Vector2()), ratio = r.getPixelRatio(), out: string[] = []; hero.updateMatrixWorld(true);
      cam.position.set(-7.6, 1.55, -10.4).applyMatrix4(hero.matrixWorld); cam.up.set(0, 1, 0); cam.lookAt(new THREE.Vector3(0, 0.56, 0.05).applyMatrix4(hero.matrixWorld)); scene.fog = null; r.setPixelRatio(1); r.setSize(w, h, false); r.toneMappingExposure = 1.05;
      for (const c of [0x000000, 0xffffff]) { r.setRenderTarget(null); r.setClearColor(c, 1); r.clear(); r.render(scene, cam); out.push(r.domElement.toDataURL('image/png')); }
      scene.fog = fog; for (const o of hidden) o.visible = true; r.setPixelRatio(ratio); r.setSize(size.x, size.y, false); r.setClearColor(0, 1); view.resize(); return out;
    },
    free(): void { view.override = null; host.frame(); },
    pause: (p: boolean): void => host.setPaused(p),
  };
  (window as unknown as { __vr: typeof api }).__vr = api;
}
