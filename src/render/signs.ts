import * as THREE from 'three';
import { EDGE } from '../sim/road';
import { roadMatrix } from './builder';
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
