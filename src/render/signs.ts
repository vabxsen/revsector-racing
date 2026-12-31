import * as THREE from 'three';
import { EDGE, sampleRoad } from '../sim/road';
import { roadMatrix } from './builder';
import { shared } from './glsl';
import type { SceneryItem } from './scenery';

interface Panel { title: string; lines: string[]; exit?: string; amber?: boolean; }
const SIGNS: [number, Panel[]][] = [
  [1300, [{ title: 'Tarn Quay', lines: ['Freight terminal'], exit: '4' }, { title: 'Saltmere Ring', lines: ['Ironhythe Docks   3', 'Lantern Row   10'] }]],
  [3500, [{ title: 'Ironhythe Docks', lines: ['Berths 1 to 14'], exit: '6' }, { title: 'Saltmere Ring', lines: ['Cutter Hill   5', 'North Span   16'] }]],
  [6300, [{ title: 'Harrow Point', lines: ['Yard road'], exit: '9' }, { title: 'Saltmere Ring', lines: ['Lantern Row   5'] }]],
  [9000, [{ title: 'Cutter Hill Tunnel', lines: ['1.1 km   Lights on'], amber: true }]],
  [11200, [{ title: 'Lantern Row', lines: ['City waterfront'], exit: '12' }, { title: 'North Span', lines: ['Breakwater   9'] }]],
  [13500, [{ title: 'Lantern Row', lines: ['Central'], exit: '14' }, { title: 'North Span', lines: ['Breakwater   7'] }]],
  [16950, [{ title: 'Quayside', lines: ['Ferry terminal'], exit: '17' }, { title: 'North Span', lines: ['Breakwater   3'] }]],
  [19100, [{ title: 'North Span', lines: ['Toll free   Crosswinds'] }, { title: 'Breakwater', lines: ['Saltmere Viaduct   5'], exit: '19' }]],
];

/** Where something already spans the road, m. */
export const GANTRIES: readonly number[] = [4, 8000, ...SIGNS.map((x) => x[0])];

function panelTexture(p: Panel, w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'), k = 96; c.width = w * k; c.height = h * k;
  const g = c.getContext('2d')!;
  g.fillStyle = p.amber ? '#0c0d0f' : '#123a4c'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = p.amber ? '#ffb344' : '#eef2f0'; g.lineWidth = 7; g.beginPath(); g.roundRect(12, 12, c.width - 24, c.height - 24, 26); g.stroke();
  g.fillStyle = p.amber ? '#ffb344' : '#f3f5f1'; g.textBaseline = 'middle';
  g.font = `600 ${0.62 * k}px "Segoe UI", Arial, sans-serif`; g.fillText(p.title, 48, h * k * 0.32, c.width - (p.exit ? 230 : 90));
  g.font = `500 ${0.44 * k}px "Segoe UI", Arial, sans-serif`; p.lines.forEach((l, i) => g.fillText(l, 48, h * k * 0.60 + i * 0.55 * k, c.width - 90));
  if (p.exit) { g.fillStyle = '#f3f5f1'; g.beginPath(); g.roundRect(c.width - 170, 44, 120, 84, 12); g.fill(); g.fillStyle = '#123a4c'; g.font = `700 ${0.6 * k}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'center'; g.fillText(p.exit, c.width - 110, 88); g.textAlign = 'left'; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Overhead gantries, the start line gantry and speed repeaters. All names are fictional. */
export function createSigns(): SceneryItem[] {
  const out: SceneryItem[] = [];
  const steel = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.17, 0.18, 0.2), roughness: 0.5, metalness: 0.7 });
  const truss = (g: THREE.Group, y: number): void => {
    const add = (w: number, h: number, l: number, x: number, yy: number, z = 0): void => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), steel); m.position.set(x, yy, z); g.add(m); };
    for (const x of [-EDGE - 1.3, EDGE + 1.3]) add(0.42, y + 3.4, 0.42, x, (y + 1.4) / 2 - 1.4);
    for (const h of [0, 1.1]) for (const z of [-0.45, 0.45]) add(2 * EDGE + 2.6, 0.13, 0.13, 0, y + h, z);
    for (let x = -EDGE; x <= EDGE; x += 1.63) add(0.07, 1.1, 0.07, x, y + 0.55, 0.45);
  };
  const place = (g: THREE.Group, s: number): void => { g.applyMatrix4(roadMatrix(s, 0, 0)); g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); out.push({ mesh: g, s, reach: 1800 }); };
  for (const [s, panels] of SIGNS) {
    const g = new THREE.Group(), y = 6.9; truss(g, y);
    panels.forEach((p, i) => {
      const w = p.amber ? 9 : 7.6, h = 2.7, x = panels.length === 1 ? 0 : i ? -4.6 : 4.6;
      const t = panelTexture(p, w, h);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: p.amber ? 1.1 : 0.38, roughness: 0.5 }));
      m.position.set(x, y + 0.7, 0.62); g.add(m);
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), steel); back.position.set(x, y + 0.7, 0.55); g.add(back);
    });
    place(g, s);
  }
  // Start and finish gantry at the lap seam.
  const g = new THREE.Group(); truss(g, 7);
  const c = document.createElement('canvas'); c.width = 2048; c.height = 192; const q = c.getContext('2d')!;
  q.fillStyle = '#0d1014'; q.fillRect(0, 0, 2048, 192); q.fillStyle = '#ffb344'; q.fillRect(0, 176, 2048, 16);
  q.fillStyle = '#f4efe6'; q.font = '700 104px "Segoe UI", Arial, sans-serif'; q.textBaseline = 'middle'; q.textAlign = 'center'; q.fillText('SALTMERE EXPRESSWAY', 1024, 92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(17, 1.6), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9 })); m.position.set(0, 7.6, 0.62); g.add(m);
  place(g, 4);
  const h = g.clone(); h.matrixAutoUpdate = true; h.position.set(0, 0, 0); h.quaternion.identity(); h.scale.setScalar(1); place(h, 8000);
  return out;
}

/** Five invented posters in one picture. No real brand appears anywhere. */
function posterTexture(): THREE.CanvasTexture {
  const W = 1024, H = 530, c = document.createElement('canvas'); c.width = W; c.height = H * 5; const g = c.getContext('2d')!;
  const face = (i: number, from: string, to: string, draw: () => void): void => { g.save(); g.translate(0, H * i); g.beginPath(); g.rect(0, 0, W, H); g.clip(); const f = g.createLinearGradient(0, 0, W, H); f.addColorStop(0, from); f.addColorStop(1, to); g.fillStyle = f; g.fillRect(0, 0, W, H); draw(); g.restore(); };
  const say = (t: string, x: number, y: number, size: number, colour: string, weight = 900): void => { g.fillStyle = colour; g.font = `${weight} ${size}px Archivo, "Segoe UI", Arial, sans-serif`; g.fillText(t, x, y); };
  const disc = (x: number, y: number, r: number, colour: string): void => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  face(0, '#ff3d2e', '#8f0f1c', () => { disc(820, 280, 250, 'rgba(255,214,120,.95)'); disc(820, 280, 196, '#7a0d18'); g.strokeStyle = '#ffd678'; g.lineWidth = 15; for (let k = 0; k < 5; k++) { g.beginPath(); for (let x = 0; x <= 300; x += 10) g.lineTo(672 + x, 208 + k * 38 + Math.sin(x / 26 + k) * 13); g.stroke(); } say('NOODLES', 58, 250, 132, '#fff'); say('Open until the sun comes up', 62, 338, 42, '#ffe3cf', 600); say('Lantern Row', 62, 452, 54, '#ffd678', 800); });
  face(1, '#0b2a6b', '#12a3c4', () => { g.fillStyle = 'rgba(255,255,255,.16)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(0, 420 + k * 40); for (let x = 0; x <= W; x += 32) g.lineTo(x, 392 + k * 40 + Math.sin(x / 90 + k * 1.7) * 18); g.lineTo(W, H); g.lineTo(0, H); g.fill(); } g.fillStyle = '#fff'; g.beginPath(); g.moveTo(700, 392); g.lineTo(960, 392); g.lineTo(920, 446); g.lineTo(738, 446); g.fill(); g.beginPath(); g.moveTo(818, 372); g.lineTo(818, 120); g.lineTo(946, 372); g.fill(); g.fillStyle = '#ffcf5c'; g.beginPath(); g.moveTo(802, 372); g.lineTo(802, 170); g.lineTo(706, 372); g.fill(); say('NIGHT FERRY', 52, 196, 96, '#fff'); say('Every hour from Quayside', 56, 268, 40, '#d6f2ff', 600); });
  face(2, '#ffc02e', '#f0761a', () => { g.save(); g.translate(800, 270); for (let k = 0; k < 14; k++) { g.rotate((Math.PI * 2) / 14); g.fillStyle = k % 2 ? '#1b1206' : '#33220a'; g.fillRect(-26, 150, 52, 92); } disc(0, 0, 200, '#1b1206'); disc(0, 0, 122, '#f6efe2'); disc(0, 0, 40, '#1b1206'); for (let k = 0; k < 5; k++) { g.rotate((Math.PI * 2) / 5); disc(0, 82, 17, '#1b1206'); } g.restore(); say('GRIP', 50, 238, 190, '#1b1206'); say('Fresh tyres in 20 minutes', 58, 330, 42, '#3a2408', 700); say('Exit 12', 58, 446, 60, '#1b1206', 800); });
  face(3, '#06231c', '#0f6a4a', () => { disc(842, 190, 104, '#f4f0d8'); disc(884, 164, 92, '#0a3a2b'); g.fillStyle = '#e9e4c8'; for (const [x, w, h] of [[640, 66, 150], [716, 84, 214], [810, 60, 126], [880, 96, 184]] as const) { g.fillRect(x, H - h, w, h); g.fillStyle = '#0c4a35'; for (let a = 0; a < h - 40; a += 36) for (let b = 12; b < w - 16; b += 24) g.fillRect(x + b, H - h + 18 + a, 12, 18); g.fillStyle = '#e9e4c8'; } say('SLEEP HIGH', 52, 210, 104, '#f4f0d8'); say('Rooms above the bay, floor 40', 56, 286, 40, '#a9e2c6', 600); say('Hotel Breakwater', 56, 452, 50, '#f4f0d8', 800); });
  face(4, '#35106e', '#d02a8a', () => { for (let k = 0; k < 26; k++) { const h = 60 + 210 * Math.abs(Math.sin(k * 1.37) * Math.cos(k * 0.41)); g.fillStyle = k % 3 ? 'rgba(255,255,255,.85)' : '#ffd84a'; g.beginPath(); g.roundRect(48 + k * 36, 470 - h, 22, h, 11); g.fill(); } say('SECTOR RADIO', 48, 158, 104, '#fff'); say('Loud after dark', 52, 226, 42, '#ffd1ec', 600); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Hangs the posters. They light up at dusk and look like print by day. */
export function createPosters(boards: readonly (readonly [s: number, d: number, h: number, poster: number])[]): SceneryItem[] {
  const map = posterTexture(), mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.55 }), faces = [0, 1, 2, 3, 4].map((i) => { const g = new THREE.PlaneGeometry(8.6, 4.5), uv = g.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / 5); return g; });
  mat.onBeforeCompile = (sh) => { sh.uniforms.uGlow = shared.uGlow; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=uGlow*.95;'); };
  return boards.map(([s, d, h, i]) => { const mesh = new THREE.Mesh(faces[i]!, mat); const p = sampleRoad(s, d); mesh.applyMatrix4(roadMatrix(s, d, 0).setPosition(p.x + p.ux * h, p.y + p.uy * h, p.z + p.uz * h)); mesh.updateMatrixWorld(true); mesh.matrixAutoUpdate = false; return { mesh, s, reach: 1500 }; });
}
