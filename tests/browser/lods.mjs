// Traffic cars at the distances where the game changes detail level. Usage: node tests/browser/lods.mjs <url> <out.jpg>
import sharp from 'sharp';
import { launch, open } from './lib.mjs';
const [url, out] = process.argv.slice(2), b = await launch(), { page } = await open(b, url, { width: 1920, height: 1080 }), tiles = [];
const VIEWS = [['high', 9], ['high', 88], ['high', 92], ['low', 39], ['low', 41], ['low', 205]];
for (const [r, kind] of ['coupe', 'classic'].entries()) for (const [c, [quality, gap]] of VIEWS.entries()) {
  const src = await page.evaluate(([kind, gap, quality]) => {
    const V = window.__vr, g = V.game, T = V.THREE; if (V.view.settings.quality !== quality) V.view.apply({ ...V.view.settings, quality }); V.stage({ s: 700, kmh: 90, density: 'normal', settle: 60 });
    const v = g.traffic.vehicles.find((q) => q.active && q.kind === kind); if (!v) return null; v.rel = gap;
    const m = new T.Matrix4().compose(new T.Vector3(v.pose.pos.x, v.pose.pos.y, v.pose.pos.z), new T.Quaternion(v.pose.rot.x, v.pose.rot.y, v.pose.rot.z, v.pose.rot.w), new T.Vector3(1, 1, 1));
    V.view.override = { eye: new T.Vector3(-2.2, 2, gap).applyMatrix4(m), target: new T.Vector3(0, 0.8, 0).applyMatrix4(m), fov: 60 }; V.view.render(g, 1, 0, 0); return V.view.renderer.domElement.toDataURL('image/png');
  }, [kind, gap, quality]); if (!src) { console.log('no', kind); continue; }
  const img = sharp(Buffer.from(src.split(',')[1], 'base64')), { width, height } = await img.metadata(), w = Math.min(width, Math.round((width / 1920) * Math.max(60, 5200 / gap))), h = Math.round(w * 0.62);
  tiles.push({ input: await img.extract({ left: Math.round((width - w) / 2), top: Math.round((height - h) / 2), width: w, height: h }).resize(480, 298, { kernel: 'nearest', fit: 'fill' }).toBuffer(), left: (c % 3) * 480, top: (r * 2 + Math.floor(c / 3)) * 298 });
}
await b.close(); await sharp({ create: { width: 1440, height: 1192, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 90 }).toFile(out);
