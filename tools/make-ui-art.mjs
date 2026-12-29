// Photographs the cars for the menus, inside the game itself.
// Car cutouts: npm run build:test, then node tools/make-ui-art.mjs
import sharp from 'sharp';
import { launch } from '../tests/browser/lib.mjs';
import { serve } from '../tests/browser/serve.mjs';
const site = await serve('dist-test'), b = await launch('chrome'), p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(site.url); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 }); await p.evaluate(() => { for (const e of document.querySelectorAll('.screens,.hud,.shade')) e.style.display = 'none'; });
const ids = await p.evaluate(() => Object.keys({ m4: 1, e39: 1, e60: 1, f90: 1, carrera4s: 1, turbo930: 1, countach: 1, stradale: 1 })), W = 2560, H = 1200;
for (const id of ids) {
  const [k, w] = (await p.evaluate(([id, w, h]) => window.__vr.cutout(id, w, h), [id, W, H])).map((u) => Buffer.from(u.split(',')[1], 'base64')), raw = (x) => sharp(x).removeAlpha().raw().toBuffer(), A = await raw(k), B = await raw(w), out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { const d = ((B[i * 3] - A[i * 3]) + (B[i * 3 + 1] - A[i * 3 + 1]) + (B[i * 3 + 2] - A[i * 3 + 2])) / 3, a = Math.max(0, Math.min(1, 1 - d / 255)); for (let c = 0; c < 3; c++) out[i * 4 + c] = a > 0.004 ? Math.min(255, A[i * 3 + c] / a) : 0; out[i * 4 + 3] = Math.round(a * 255); }
  await sharp(out, { raw: { width: W, height: H, channels: 4 } }).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 3 }).resize({ width: 720 }).webp({ quality: 86, alphaQuality: 92 }).toFile(`public/assets/${id}-thumb.webp`); console.log('car', id);
}
await b.close(); site.close();
