import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KINDS } from '../config/traffic';
import type { HeavyKind } from '../config/traffic';
import { DATA, INK, S, Soup, css, easel, finish, surface, wheel } from './carShapes';
import type { P, Skins } from './carShapes';

/** Where every axle sits. The first is the steered one, under the painted cab. */
export const HEAVY_AXLES: Record<HeavyKind, readonly number[]> = { truck: [-2.95, 2.35], bus: [-3.15, 2.75], semi: [-6.72, -3.05, 3.85, 5.15, 6.45] };
/** Height of the rear lamps, for their glow at a distance. */
export const HEAVY_LAMPS: Record<HeavyKind, number> = { truck: 0.78, bus: 1.05, semi: 0.86 };

type Ring = readonly [height: number, inset: number, lean?: number];
/** Upright rounded box from stacked rings. lean moves the front back, for raked windscreens. */
function hull(o: { front: number; rear: number; half: number; rf: number; rr: number; rings: readonly Ring[]; seg: number }, part: number): THREE.BufferGeometry {
  const rings = o.rings.map(([y, inset, lean = 0]) => {
    const w = o.half - inset, rear = o.rear - inset, front = o.front + inset + lean, pts: number[][] = [[0, y, rear]];
    for (let i = 0; i <= o.seg; i++) { const a = (i / o.seg) * Math.PI / 2; pts.push([w - o.rr + Math.sin(a) * o.rr, y, rear - o.rr + Math.cos(a) * o.rr]); }
    for (let i = 0; i <= o.seg; i++) { const a = (i / o.seg) * Math.PI / 2; pts.push([w - o.rf + Math.cos(a) * o.rf, y, front + o.rf - Math.sin(a) * o.rf]); }
    pts.push([0, y, front]); return pts;
  });
  return surface(rings, part);
}
/** Flat lid for a hull, in its own colour. */
function lid(y: number, front: number, rear: number, half: number): Soup { const o = new Soup(); o.quad([-half, y, rear], [half, y, rear], [half, y, front], [-half, y, front], S.white); return o; }

export function heavyGeometry(kind: HeavyKind, detail: 0 | 1 | 2): THREE.BufferGeometry {
  const { length, width, height, wheelRadius: r } = KINDS[kind], L = length / 2, w = width / 2, seg = [6, 3, 1][detail]!, o = new Soup(), parts: THREE.BufferGeometry[] = [], fine = detail < 2;
  const lamps = (y: number, x: number): void => { for (const m of [-1, 1]) { o.box(m * x, y - 0.09, L - 0.02, 0.42, 0.18, 0.07, S.trim); o.box(m * (x + 0.08), y - 0.065, L + 0.005, 0.2, 0.13, 0.06, { ...S.dark, c: [0.2, 0.006, 0.008], lamp: 1 }); o.box(m * (x - 0.12), y - 0.065, L + 0.005, 0.14, 0.13, 0.06, { ...S.dark, c: [0.4, 0.14, 0.02], lamp: m < 0 ? 3 : 4 }); } };
  const mirrors = (y: number, z: number): void => { if (fine) for (const m of [-1, 1]) { o.box(m * (w + 0.14), y - 0.3, z, 0.2, 0.62, 0.13, S.trim, 0.025); o.box(m * (w + 0.14), y - 0.26, z + 0.067, 0.16, 0.52, 0.012, S.glass); o.box(m * (w + 0.02), y + 0.26, z, 0.2, 0.05, 0.06, S.trim); } };
  if (kind === 'bus') {
    parts.push(hull({ front: -L, rear: L, half: w, rf: 0.42, rr: 0.24, seg, rings: [[0.32, 0.05], [0.4, 0], [1.2, 0], [1.35, 0, 0.03], [height - 0.5, 0.02, 0.2], [height - 0.18, 0.06, 0.28]] }, 0));
    parts.push(hull({ front: -L, rear: L, half: w, rf: 0.42, rr: 0.24, seg, rings: [[height - 0.18, 0.06, 0.28], [height - 0.06, 0.14, 0.36], [height, 0.3, 0.5]] }, 2)); o.quad([-0.96, height, L - 0.3], [0.96, height, L - 0.3], [0.96, height, -L + 0.8], [-0.96, height, -L + 0.8], S.white);
    if (fine) { o.box(0, height - 0.02, 1.2, 1.7, 0.2, 2.4, S.white, 0.06); o.box(0, height - 0.02, -2.6, 1.5, 0.16, 1.5, S.white, 0.06); } mirrors(2.35, -L + 0.12);
  } else {
    const semi = kind === 'semi', cabTop = semi ? 3.25 : 2.42, back = semi ? -L + 2.2 : -L + 1.85, cabHalf = w - (semi ? 0.02 : 0.1);
    parts.push(hull({ front: -L, rear: back, half: cabHalf, rf: 0.26, rr: 0.1, seg, rings: [[0.4, 0.04], [0.46, 0], [1.3, 0], [1.62, 0, 0.02], [cabTop - 0.35, 0.05, semi ? 0.2 : 0.42], [cabTop - 0.1, 0.09, semi ? 0.26 : 0.56]] }, 0));
    parts.push(hull({ front: -L, rear: back, half: cabHalf, rf: 0.26, rr: 0.1, seg, rings: [[cabTop - 0.1, 0.09, semi ? 0.26 : 0.56], [cabTop, 0.2, semi ? 0.4 : 0.7]] }, 2)); o.quad([-cabHalf + 0.2, cabTop, back - 0.1], [cabHalf - 0.2, cabTop, back - 0.1], [cabHalf - 0.2, cabTop, -L + 0.9], [-cabHalf + 0.2, cabTop, -L + 0.9], S.trim);
    o.box(0, 0.5, back + 0.02, cabHalf * 1.94, cabTop - 0.62, 0.05, S.trim); // Rear wall of the cab.
    if (semi) parts.push(hull({ front: -L + 0.62, rear: back, half: cabHalf - 0.1, rf: 0.3, rr: 0.06, seg, rings: [[cabTop - 0.08, 0.02, -0.12], [cabTop + 0.3, 0.05, 0.3], [cabTop + 0.55, 0.12, 0.72]] }, 2)); // Wind deflector.
    const z0 = semi ? -L + 2.95 : -L + 1.98, y0 = semi ? 1.18 : 0.98, box = (z0 + L) / 2, long = L - z0;
    parts.push(hull({ front: z0, rear: L, half: w, rf: 0.05, rr: 0.03, seg: 1, rings: [[y0, 0], [height - 0.03, 0], [height, 0.03]] }, 1)); parts.push(finish(lid(height, z0 + 0.03, L - 0.03, w - 0.03).build(), 3));
    o.box(0, y0 - 0.34, box, 0.95, 0.34, long - 0.2, S.dark); o.box(0, 0.5, (back + z0) / 2 + 0.6, 0.9, 0.42, z0 - back + 3.2, S.dark);
    for (const m of [-1, 1]) {
      if (semi) { o.box(m * (w - 0.1), 0.5, 0.35, 0.04, 0.5, 5.1, S.white, 0.004); o.box(m * (w - 0.25), 0.45, -4.55, 0.55, 0.55, 1.15, S.chrome, 0.05); o.box(m * (w - 0.16), 1.0, 5.15, 0.3, 0.05, 3.9, S.trim); }
      else { o.box(m * (w - 0.1), 0.5, -0.15, 0.04, 0.38, 3.0, S.trim, 0.004); o.box(m * (w - 0.16), 0.92, 2.35, 0.3, 0.05, 1.1, S.trim); }
      if (fine) o.box(m * (w - 0.22), 0.16, L - 0.62, 0.42, 0.62, 0.03, S.dark); // Mud flap.
    }
    o.box(0, semi ? 0.72 : 0.64, L - 0.06, width - 0.1, 0.28, 0.1, S.trim); if (fine) o.box(0, 0.42, L - 0.16, width - 0.5, 0.13, 0.08, { ...S.white, c: [0.5, 0.02, 0.02] }); mirrors(semi ? 2.55 : 2.0, -L + (semi ? 0.36 : 0.5)); lamps(HEAVY_LAMPS[kind], w - 0.34);
  }
  o.box(0, 0.42, kind === 'bus' ? 0 : -L + 1.1, w * 1.5, 0.5, kind === 'bus' ? length - 1 : 1.8, S.dark);
  if (detail) for (const m of [-1, 1]) for (const [i, a] of HEAVY_AXLES[kind].entries()) wheel(o, m * (w - (i ? 0.2 : 0.17)), r, a, r, i ? 0.36 : 0.28, detail === 1 ? 16 : 8, m);
  parts.push(finish(o.build(), 3));
  for (const g of parts) for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aMat', 'aLamp', 'aPart'].includes(n)) g.deleteAttribute(n);
  const g = mergeGeometries(parts); if (!g) throw new Error('lorry geometry mismatch'); return g;
}

/** Steel lorry wheel with nuts and hand holes, unit radius, outer face towards +X. */
export function heavyWheel(): THREE.BufferGeometry {
  const o = new Soup(); wheel(o, 0, 0, 0, 1 / 3, 0.3, 28, 1);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; o.egg(0.125, Math.cos(a) * 0.145, Math.sin(a) * 0.145, 0.01, 0.026, 0.026, S.dark, 6); o.egg(0.13, Math.cos(a + 0.4) * 0.075, Math.sin(a + 0.4) * 0.075, 0.012, 0.01, 0.01, S.chrome, 4); }
  o.egg(0.115, 0, 0, 0.05, 0.05, 0.05, S.steel, 10); return finish(o.build(0.6).scale(1, 3, 3), 3);
}

/** Red and white reflective tape. */
const TAPE = [css(0.5, 0.02, 0.02), css(0.7, 0.7, 0.7)];
export function heavySkins(kind: HeavyKind): Skins {
  const { length, width, height, wheelRadius } = KINDS[kind], L = length / 2, w = width / 2, e = easel(length, w, height + 0.1), { view, poly, rect, fill, line, shade, words, plate, done } = e, m2 = (d: (m: number) => void): void => { d(-1); d(1); }, flip = (m: number, pts: P[]): P[] => pts.map(([x, y]) => [x * m, y]);
  const tape = (x0: number, x1: number, y: number): void => { for (let x = x0, i = 0; x < x1 - 0.05; x += 0.3, i++) fill(rect(x, y, Math.min(0.3, x1 - x), 0.055, 0), TAPE[i % 2]!, DATA.trim); };
  /** Windscreen, lamps, grille and bumper of a cab. */
  const face = (half: number, base: number, screen: [number, number]): void => {
    view('nose'); shade(-half, 0.4, half * 2, 0.6, 'rgba(0,0,0,.45)', 'rgba(0,0,0,0)'); fill(rect(-half, 0, half * 2, base, 0), INK.trim, DATA.trim);
    fill(poly([[-half + 0.06, screen[0]], [half - 0.06, screen[0]], [half - 0.14, screen[1]], [-half + 0.14, screen[1]]], 0.08), INK.glass, DATA.glass); for (const x of [-0.6, 0.1]) line([[x, screen[0] + 0.04], [x + 0.55, screen[0] + 0.12]], 0.022, INK.trim); fill(rect(-half + 0.1, screen[1] - 0.17, half * 2 - 0.2, 0.17, 0.03), css(0.03, 0.03, 0.032), DATA.trim);
    fill(poly([[-0.82, screen[0] - 0.12], [0.82, screen[0] - 0.12], [0.7, base + 0.26], [-0.7, base + 0.26]], 0.05), INK.trim, DATA.trim); for (let y = base + 0.34; y < screen[0] - 0.18; y += 0.11) line([[-0.68, y], [0.68, y]], 0.03, css(0.11, 0.115, 0.12)); line([[-0.8, screen[0] - 0.12], [0.8, screen[0] - 0.12]], 0.025, INK.chrome);
    m2((m) => { fill(poly(flip(m, [[half - 0.5, base + 0.05], [half - 0.02, base + 0.09], [half - 0.02, base + 0.33], [half - 0.42, base + 0.27]]), 0.04), css(0.02, 0.021, 0.024), DATA.glass); for (const x of [0.36, 0.2]) fill(rect(m * (half - x) - 0.06, base + 0.1, 0.12, 0.12, 0.05), INK.lens, DATA.lamp); fill(rect(m * (half - 0.08) - 0.05, base + 0.12, 0.1, 0.16), INK.amber, DATA.turn); line(flip(m, [[half - 0.12, base + 0.4], [half - 0.12, screen[0]]]), 0.012, INK.gap); });
  };
  if (kind === 'bus') {
    view('side'); shade(-L, 0.3, length, 0.6, 'rgba(0,0,0,.4)', 'rgba(0,0,0,0)'); fill(rect(-L, 0, length, 0.46, 0), INK.trim, DATA.trim);
    fill(poly([[1.0, 0.46], [3.4, 0.46], [4.8, 1.32], [2.4, 1.32]]), INK.white, DATA.trim); fill(poly([[3.9, 0.46], [4.5, 0.46], [5.9, 1.32], [5.3, 1.32]]), INK.white, DATA.trim); fill(rect(-L, 2.72, length, 0.12, 0), INK.white, DATA.trim);
    fill(rect(-L + 0.55, 1.34, length - 1.1, 1.32, 0.16), INK.glass, DATA.glass); for (let i = 0; i < 7; i++) { const x = -L + 0.7 + i * 1.5; fill(rect(x, 1.42, 1.38, 1.15, 0.08), css(0.05, 0.036, 0.022), DATA.cabinLight); fill(rect(x + 0.2, 1.42, 0.34, 0.5, 0.1), css(0.012, 0.014, 0.02), DATA.glass); fill(rect(x + 0.84, 1.42, 0.34, 0.5, 0.1), css(0.012, 0.014, 0.02), DATA.glass); }
    line([[-L + 0.5, 0.5], [-L + 0.5, 2.6], [-L + 1.45, 2.6], [-L + 1.45, 0.5]], 0.02, INK.gap); for (const x of [-1.75, -0.35, 1.05]) line([[x, 0.52], [x, 1.22], [x + 1.3, 1.22], [x + 1.3, 0.52]], 0.016, INK.gap);
    words(-0.95, 0.88, 'SALTMERE LINES', 0.34, INK.white, DATA.trim, { wide: 2.7 }); for (const x of [-5, 0.7, 5.2]) fill(rect(x, 0.62, 0.12, 0.05), INK.amber, DATA.sign);
    view('tail'); shade(-w, 0.3, width, 0.6, 'rgba(0,0,0,.45)', 'rgba(0,0,0,0)'); fill(rect(-w, 0, width, 0.62, 0), INK.trim, DATA.trim); fill(rect(-w + 0.18, 1.95, width - 0.36, 0.95, 0.12), INK.glass, DATA.glass); fill(rect(-0.62, 2.62, 1.24, 0.22, 0.02), css(0.01, 0.008, 0.004), DATA.trim); words(0, 2.73, '17', 0.2, css(1, 0.5, 0.08), DATA.sign);
    fill(rect(-0.78, 0.98, 1.56, 0.72, 0.04), css(0.03, 0.03, 0.032), DATA.trim); for (let y = 1.04; y < 1.68; y += 0.08) line([[-0.72, y], [0.72, y]], 0.022, css(0.07, 0.07, 0.075)); words(0, 1.82, 'SALTMERE LINES', 0.13, INK.white, DATA.trim); plate(0, 0.78, 'SLT 017'); tape(-w + 0.25, -0.35, 0.64); tape(0.35, w - 0.25, 0.64);
    m2((m) => { fill(rect(m * (w - 0.14) - 0.085, 0.72, 0.17, 0.86, 0.05), css(0.05, 0.004, 0.005), DATA.glass); fill(rect(m * (w - 0.14) - 0.06, 0.78, 0.12, 0.3, 0.04), INK.red, DATA.lamp); fill(rect(m * (w - 0.14) - 0.06, 1.12, 0.12, 0.18, 0.04), INK.amber, DATA.turn); fill(rect(m * (w - 0.14) - 0.06, 1.34, 0.12, 0.18, 0.04), INK.red, DATA.lamp); fill(rect(m * (w - 0.3) - 0.09, 3.02, 0.18, 0.04), INK.red, DATA.lamp); });
    face(w, 0.5, [1.28, 2.78]); fill(rect(-0.95, 2.86, 1.9, 0.26, 0.03), css(0.01, 0.008, 0.004), DATA.trim); words(0, 2.99, '17  LANTERN ROW', 0.2, css(1, 0.5, 0.08), DATA.sign, { wide: 1.8 }); plate(0, 0.62, 'SLT 017');
    return done(new THREE.Vector4(-3.15, 2.75, wheelRadius, w), [-2.4, 0.5, 0.66, 1.1]);
  }
  const semi = kind === 'semi', back = semi ? -L + 2.2 : -L + 1.85, z0 = semi ? -L + 2.95 : -L + 1.98, y0 = semi ? 1.18 : 0.98, cabHalf = w - (semi ? 0.02 : 0.1), sill = 1.5, head = semi ? 2.72 : 2.1, brand = semi ? 'NORTHLINE' : 'HARROW & TARN';
  view('side');
  // Cab: door, window and steps.
  shade(-L, 0.4, back + L, 0.6, 'rgba(0,0,0,.45)', 'rgba(0,0,0,0)'); fill(rect(-L, 0, back + L, 0.56, 0), INK.trim, DATA.trim);
  fill(poly([[-L + 0.34, sill], [-L + (semi ? 0.44 : 0.62), head], [-L + 1.35, head], [-L + 1.35, sill]], 0.07), INK.glass, DATA.glass); line([[-L + 0.26, 0.6], [-L + 0.26, sill + 0.1]], 0.016, INK.gap); line([[-L + 1.43, 0.6], [-L + 1.43, head + 0.12], [-L + (semi ? 0.5 : 0.7), head + 0.12]], 0.016, INK.gap); fill(rect(-L + 1.16, 1.32, 0.2, 0.06), INK.trim, DATA.trim); if (semi) fill(rect(-L + 1.6, 1.9, 0.42, 0.55, 0.05), INK.glass, DATA.glass); fill(rect(-L + 0.02, 1.0, 0.1, 0.1), INK.amber, DATA.turn);
  // Box: pale panels, a slanted band in the cab's colour and the firm's name.
  const long = L - z0; fill(rect(z0 - 0.05, y0 - 0.05, long + 0.1, height - y0 + 0.2, 0), INK.white, DATA.trim); fill(poly([[L - long * 0.42, y0], [L - long * 0.16, y0], [L - long * 0.03, height], [L - long * 0.29, height]]), INK.paint, DATA.paint); fill(poly([[L - long * 0.13, y0], [L - long * 0.09, y0], [L + long * 0.04, height], [L, height]]), INK.paint, DATA.paint);
  for (let x = z0 + 1.2; x < L - 0.3; x += 1.2) line([[x, y0 + 0.1], [x, height - 0.1]], 0.012, 'rgba(0,0,0,.16)', DATA.trim);
  words(z0 + long * 0.3, (y0 + height) / 2 + 0.12, brand, semi ? 1.05 : 0.62, css(0.02, 0.03, 0.07), DATA.trim, { wide: long * 0.52, font: 'italic 900' }); words(z0 + long * 0.3, y0 + (height - y0) * 0.24, semi ? 'FREIGHT  SALTMERE  TARN QUAY' : 'REMOVALS AND STORAGE', semi ? 0.27 : 0.22, css(0.12, 0.13, 0.17), DATA.trim, { wide: long * 0.5, font: '700' });
  fill(rect(z0, y0 - 0.02, long, 0.12, 0), css(0.2, 0.2, 0.21), DATA.trim); fill(rect(z0, height - 0.08, long, 0.1, 0), css(0.3, 0.3, 0.31), DATA.trim); tape(z0 + 0.1, L - 0.05, y0 + 0.02); for (let x = z0 + 0.6; x < L; x += 2.4) fill(rect(x, y0 + 0.11, 0.12, 0.05), INK.amber, DATA.sign);
  view('tail'); fill(rect(-w - 0.1, 0, width + 0.2, height + 0.2, 0), INK.white, DATA.trim); fill(rect(-w, 0, width, y0, 0), INK.trim, DATA.trim); line([[-w + 0.04, y0 + 0.02], [-w + 0.04, height - 0.05], [w - 0.04, height - 0.05], [w - 0.04, y0 + 0.02]], 0.07, css(0.24, 0.24, 0.25));
  if (semi) { line([[0, y0], [0, height - 0.08]], 0.022, INK.gap, DATA.trim); for (const x of [-0.85, -0.38, 0.38, 0.85]) { line([[x, y0 + 0.05], [x, height - 0.12]], 0.035, INK.chrome); fill(rect(x - 0.05, 1.9, 0.1, 0.16), css(0.2, 0.2, 0.21), DATA.trim); } m2((m) => { for (const y of [1.5, 2.3, 3.1, 3.7]) fill(rect(m * (w - 0.1) - 0.09, y, 0.18, 0.07), css(0.25, 0.25, 0.26), DATA.trim); }); }
  else { for (let y = y0 + 0.12; y < height - 0.2; y += 0.14) line([[-w + 0.1, y], [w - 0.1, y]], 0.012, 'rgba(0,0,0,.28)', DATA.trim); fill(rect(-0.16, y0 + 0.1, 0.32, 0.07), INK.trim, DATA.trim); }
  fill(poly([[-w + 0.12, 2.52], [w - 0.12, 2.52], [w - 0.12, 2.86], [-w + 0.12, 2.86]].map(([x, y]) => [x!, semi ? y! : y! - 0.28] as P)), INK.paint, DATA.paint); words(0, semi ? 2.69 : 2.41, brand, 0.26, INK.white, DATA.trim, { wide: width - 0.5, font: 'italic 900' }); tape(-w + 0.08, w - 0.08, y0 + 0.02); m2((m) => { fill(rect(m * (w - 0.28) - 0.12, height - 0.15, 0.24, 0.05), INK.red, DATA.lamp); }); plate(0, y0 - 0.16, semi ? 'NLF 7702' : 'HT 3318');
  face(cabHalf, 0.62, [sill, head + (semi ? 0.12 : 0)]); if (!semi) fill(rect(-w - 0.1, 2.44, width + 0.2, 1, 0), INK.white, DATA.trim); words(0, sill - 0.02, semi ? 'NORTHLINE' : 'HARROW', 0.1, INK.chrome, DATA.trim); plate(0, 0.44, semi ? 'NLF 4410' : 'HT 3318'); if (semi) for (const x of [-0.8, -0.4, 0.4, 0.8]) fill(rect(x - 0.06, 3.0, 0.12, 0.05), INK.amber, DATA.sign);
  return done(new THREE.Vector4(HEAVY_AXLES[kind][0], HEAVY_AXLES[kind][0], wheelRadius, w), [z0 + 0.2, z0 + long * 0.57, y0 + 0.3, height - 0.3]);
}
