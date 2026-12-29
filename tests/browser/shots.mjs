// Usage: node tests/browser/shots.mjs <url> <outDir> [name,name]   Views are staged through dev-only hooks.
import { mkdirSync } from 'node:fs';
import { launch, open } from './lib.mjs';
const [url, out, only, car] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const VIEWS = {
  tailOn: { s: 640, kmh: 100, orbit: [0.7, 1.1, 4.9, 0, 0.7, 0, 34] }, noseOn: { s: 640, kmh: 100, orbit: [-0.5, 0.9, -5, 0, 0.6, 0, 34] }, wheel: { s: 640, kmh: 0, settle: 1, orbit: [3.1, 0.7, -1.9, 0.4, 0.45, -1.3, 34] },
  start: { s: 40, kmh: 90 }, rear34: { s: 640, kmh: 120, orbit: [2.9, 1.35, 5.6, 0, 0.65, 0.2, 38] }, front34: { s: 640, kmh: 120, orbit: [-3.1, 1.2, -5.2, 0, 0.6, 0, 38] },
  side: { s: 640, kmh: 60, orbit: [6.2, 0.95, 0, 0, 0.65, 0, 40] }, approach: { s: 1900, kmh: 150 }, tunnel: { s: 2400, kmh: 150 }, exit: { s: 2760, kmh: 160 }, freight: { s: 4300, kmh: 170 }, towers: { s: 6300, kmh: 180 },
  carsRear: { s: 560, kmh: 90, near: [1, 0] }, carsFront: { s: 560, kmh: 90, near: [1, 1] }, van: { s: 560, kmh: 90, near: [0, 0] }, suv: { s: 560, kmh: 90, near: ['suv', 0] }, coupe: { s: 560, kmh: 90, near: ['coupe', 0] }, classic: { s: 560, kmh: 90, near: ['classic', 0] }, coupeFront: { s: 560, kmh: 90, near: ['coupe', 1] }, classicFront: { s: 560, kmh: 90, near: ['classic', 1] }, menuCar: { s: 640, kmh: 90, orbit: [3.2, 0.6, 5.2, -0.9, 0.55, 0, 40] }, face: { s: 640, kmh: 90, orbit: [1.6, 0.9, -5.4, 0, 0.55, 0, 34] }, hatch: { s: 560, kmh: 90, near: ['hatch', 0] }, pass: { s: 700, kmh: 120, lane: 1 },
  span: { s: 8060, kmh: 180 }, bonnet: { s: 5900, kmh: 160, cam: 'bonnet' }, cockpit: { s: 6100, kmh: 140, cam: 'cockpit' }, brake: { s: 1000, kmh: 160, input: { brake: 1 }, settle: 40, orbit: [1.6, 1.3, 6.4, 0, 0.7, 0, 38] }, back: { s: 6500, kmh: 150, cam: 'chase', back: true },
};
const names = only ? only.split(',') : Object.keys(VIEWS);
const b = await launch(); const { page, log } = await open(b, url);
console.log(await page.evaluate(() => window.__vr.view.stats.gpu));
await page.addStyleTag({ content: '#ui { display: none }' });
if (car) await page.evaluate((id) => window.__vr.car(id), car);
for (const n of names) {
  const v = VIEWS[n];
  const info = await page.evaluate((v) => { const r = window.__vr; r.view.override = null; r.camera(v.cam ?? 'chase', !!v.back); r.stage({ settle: 150, ...v }); if (v.orbit) r.orbit(...v.orbit); if (v.near) { const list = r.game.traffic.vehicles.filter((q) => q.active && q.rel > -150), c = typeof v.near[0] === 'string' ? list.find((q) => q.kind === v.near[0]) : list.sort((a, b) => Math.abs(a.rel) - Math.abs(b.rel))[v.near[0]]; if (c) { const m = new r.THREE.Matrix4().compose(new r.THREE.Vector3(c.pose.pos.x, c.pose.pos.y, c.pose.pos.z), new r.THREE.Quaternion(c.pose.rot.x, c.pose.rot.y, c.pose.rot.z, c.pose.rot.w), new r.THREE.Vector3(1, 1, 1)); r.view.override = { eye: new r.THREE.Vector3(v.near[1] ? 3.2 : -3.2, 1.5, v.near[1] ? -5.8 : 6).applyMatrix4(m), target: new r.THREE.Vector3(0, 0.8, 0).applyMatrix4(m), fov: 40 }; } } const s = r.view.stats; return `${s.calls} calls ${Math.round(s.triangles / 1000)}k tris ${s.width}x${s.height}`; }, v);
  await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__vr.step(0); }); if (v.orbit) await page.evaluate((o) => window.__vr.orbit(...o), v.orbit);
  await page.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 88 }); console.log(n.padEnd(9), info);
}
console.log([...new Set(log)].slice(0, 14).join('\n')); await b.close();
