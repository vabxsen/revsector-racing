import * as THREE from 'three';

const W = 1280, H = 600;
/** The same tone curve the screen uses, worked out here because the picture is read back before that step. */
function film(r: number, g: number, b: number, exposure: number, out: Uint8ClampedArray, o: number): void {
  const k = exposure / 0.6; r *= k; g *= k; b *= k;
  const fit = (v: number): number => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081), x = fit(0.59719 * r + 0.35458 * g + 0.04823 * b), y = fit(0.076 * r + 0.90834 * g + 0.01566 * b), z = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const put = (v: number, i: number): void => { v = Math.min(1, Math.max(0, v)); out[o + i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); };
  put(1.60475 * x - 0.53108 * y - 0.07367 * z, 0); put(-0.10208 * x + 1.10813 * y - 0.00605 * z, 1); put(-0.00327 * x - 0.07276 * y + 1.07602 * z, 2);
}

/** Photographs one car alone on a clear background, cut to its outline. Returns a small WebP picture. */
export function portrait(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hero: THREE.Object3D, exposure: number): string {
  const hidden: THREE.Object3D[] = [], hide = (o: THREE.Object3D): void => { if (o.visible) { o.visible = false; hidden.push(o); } };
  for (const o of scene.children) if (o !== hero && !(o instanceof THREE.Light)) hide(o); hero.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).blending !== THREE.NormalBlending) hide(o); });
  const cam = new THREE.PerspectiveCamera(17, W / H, 1, 60), fog = scene.fog as THREE.FogExp2 | null, density = fog?.density ?? 0, target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  hero.updateMatrixWorld(true); cam.position.set(-7.6, 1.55, -10.4).applyMatrix4(hero.matrixWorld); cam.lookAt(new THREE.Vector3(0, 0.56, 0.05).applyMatrix4(hero.matrixWorld)); if (fog) fog.density = 0;
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.setClearColor(clear, alpha); if (fog) fog.density = density; for (const o of hidden) o.visible = true;
  const raw = new Uint16Array(W * H * 4); renderer.readRenderTargetPixels(target, 0, 0, W, H, raw); target.dispose();
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, img = g.createImageData(W, H), px = img.data, half = THREE.DataUtils.fromHalfFloat; let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = ((H - 1 - y) * W + x) * 4, a = Math.min(1, half(raw[i + 3]!)); if (a < 0.01) continue; const o = (y * W + x) * 4;
    film(half(raw[i]!) / a, half(raw[i + 1]!) / a, half(raw[i + 2]!) / a, exposure, px, o); px[o + 3] = a * 255; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 <= x0) return ''; g.putImageData(img, 0, 0); const w = 640, out = document.createElement('canvas'); out.width = w; out.height = Math.round((w * (y1 - y0 + 1)) / (x1 - x0 + 1)); const q = out.getContext('2d')!; q.imageSmoothingQuality = 'high'; q.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, w, out.height);
  return out.toDataURL('image/webp', 0.84);
}
