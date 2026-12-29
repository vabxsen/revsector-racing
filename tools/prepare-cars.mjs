// Rebuilds a supplied car model for the game: metres, nose towards -Z, origin on the ground between the axles,
// wheels straightened and split into Hub > Spin + Caliper, one mesh per material role, plus light traffic versions.
import { Document } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { metalRough } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

/**
 * role() names what a triangle is, from its material, its mesh and its centre in the source file's own space.
 * null drops it. Roles starting with "w:" belong to a wheel. keep is the share of triangles kept per role.
 * Newer recipes also set tyre (its material), and then role() gets the triangle's place in metres with the nose towards +z:
 * q = { x, y, z, wheel, mesh }, where wheel means inside a tyre. Trim, Cabin and w:Barrel gather many small flat-coloured
 * parts into one draw call through a colour palette. Skin_* keeps its own texture. tint() sets colours by hand.
 * private marks a car that must stay out of anything shared, with the reason.
 */
const NC = 'NonCommercial licence: private, non-commercial use only.';
/** The two OUTPISTON saloons share one naming scheme. */
const m5 = (own) => (mat, mesh, z, x, y, q) => {
  const inside = /_cockpit_(interior|seat|steering|fuel|speed|tach)/.test(q.mesh), front = q.z > 0;
  const mine = own(mat, q); if (mine !== undefined) return mine;
  if (/^(bump_stitching|defrost_lines|badge|digital_gauge|bump_plastic3)$/.test(mat)) return null;
  if (mat === 'gauge_emissive') return 'Dials';
  if (inside) return { plastic: 'Skin_plastic', leather: 'Skin_leather', bump_leather: 'Skin_wheel' }[mat] ?? (mat === 'glass' ? null : 'Cabin');
  switch (mat) {
    case 'body': case 'body_2': return 'Paint';
    case 'tire': return 'w:Tyre';
    case 'inner_rim': case 'outer_rim': case 'wheel_black': case 'rotor': return 'w:Barrel';
    case 'caliper': return 'w:Caliper';
    case 'window': return 'Glass';
    case 'glass': return 'HeadGlass';
    case 'detail_glass_clear': return front ? 'HeadGlass' : null;
    case 'detail_glass_amber': return 'Reflector';
    case 'lights_glass': case 'reverse_light_lod0': return null;
    case 'head_light': return 'Head';
    case 'textured_reflector': return 'Skin_bowl';
    case 'chrome': case 'chrome_2': case 'mirrorLeft': case 'mirrorRight': return 'Chrome';
    case 'emblem': return 'Decal';
    case 'plastic2': return 'Plastic';
    default: return q.wheel ? 'w:Barrel' : 'Trim';
  }
};
export const RECIPES = {
  e39: {
    wheelbase: 2.83, plate: 'REV 0039', kind: 'e39', light: { lensLamp: true }, private: NC, tyre: 'tire', plateSize: [512, 256], plates: [{ y: 0.722, w: 0.305, h: 0.152 }],
    role: m5((mat) => ({ material: 'w:Rim', material_35: 'w:Barrel', detail_glass_red: 'Tail', tail_light_lod0: 'Reflector' })[mat]),
    tint: (mat) => ({ gauge_needle: [0.8, 0.12, 0.02, 0.5, 0], rotor: [0.32, 0.32, 0.33, 0.35, 0.9], mirrorMiddle: [0.5, 0.5, 0.52, 0.1, 1], black_glass: [0.004, 0.004, 0.005, 0.08, 0] })[mat],
    keep: { Skin_plastic: 0.8 },
  },
  e60: {
    wheelbase: 2.889, plate: 'REV 0060', kind: 'e60', light: { lensLamp: true }, private: NC, tyre: 'tire', plateSize: [512, 256], plates: [{ y: 0.775, w: 0.305, h: 0.152 }],
    role: m5((mat, q) => (mat === 'detail_glass_red' ? 'TailGlass' : mat === 'tail_light_lod0' ? 'Tail' : mat === 'material_46' ? 'w:Rim' : mat === 'material' ? 'w:Barrel' : undefined)),
    tint: (mat) => ({ gauge_needle: [0.8, 0.12, 0.02, 0.5, 0], rotor: [0.32, 0.32, 0.33, 0.35, 0.9], mirrorMiddle: [0.5, 0.5, 0.52, 0.1, 1], black_glass: [0.004, 0.004, 0.005, 0.08, 0] })[mat],
    keep: { Skin_plastic: 0.8, Paint: 0.9 },
  },
  f90: {
    wheelbase: 2.982, plate: 'REV 0090', kind: 'f90', light: { lensLamp: true, budget: [27000, 8000, 1700] }, private: 'Some part names point to another game, so the uploader may not have had the right to license it.', tyre: 'CSR2_Wheel1A_Tire.001', plates: [{ y: 0.795, w: 0.5, h: 0.11 }],
    role(mat, mesh, z, x, y, q) {
      const n = q.mesh;
      if (mat === 'CSR2_Wheel1A_Tire.001') return 'w:Tyre';
      if (/rcs_|rcs_nuber|stoyka|windbadge|trunk_red|hood_text|engine_(?!radik)|_oil_|ext_mettal|hood_(black|plastic)|podogrev|taillights_text|katafot_text|remni_M|ambient|headup/.test(n)) return null;
      switch (mat) {
        case 'int_carbon_4': return 'Paint';
        case 'int_carbon_0': return 'w:Rim';
        case 'int_carbon_1': return 'w:Skin_cap';
        case 'ext_susp_brake_disk': return 'w:Barrel';
        case 'ext_susp_metall': return 'w:Caliper';
        case 'int_red_3': case 'stiches_5': case 'ext_susp_logo': case 'int_ambient_top_fr_3': case 'ext_plastic_0': case 'ext_plastic_1': case 'oil_10': case 'stiches': case 'stiches_0': case 'stiches_1': case 'stiches_2': case 'stiches_3': case 'stiches_4': case 'int_text_climat_auto_l': return null;
        case 'chrome_exhaust': return q.z < -1.95 ? 'Chrome' : null;
        case 'oil_20': return 'Glass';
        case 'oil_19': case 'int_dash_chrome_5': case 'oil_21': return 'Chrome';
        case 'oil_27': return 'Head';
        case 'int_text_climat_auto_l_8': return 'Tail';
        case 'oil_18': return /katafot/.test(n) ? 'Reflector' : 'TailGlass';
        case 'oil_14': return 'Black';
        case 'oil_1': return Math.abs(q.z) > 1.2 || Math.abs(q.x) > 0.85 ? 'Decal' : null;
        case 'int_text_climat_auto_l_3': return 'Dials';
        case 'int_text_climat_auto_l_5': return 'Cabin'; // The file shows someone's picture here. A dark screen instead.
        case 'oil_8': return /^headlights?_/.test(n) ? 'HeadGlass' : /mirror/.test(n) ? 'Chrome' : null;
        case 'oil_9': return /^(headlight|ext_)/.test(n) ? 'HeadGlass' : null;
        case 'int_carbon_3': case 'oil_13': case 'oil_17': case 'oil_22': case 'oil_25': case 'int_carbon_5': case 'int_red_6': case 'ext_plastic': return 'Trim';
        case 'oil_0': return Math.abs(q.z) > 1.2 ? 'Trim' : 'Cabin'; // Badges have no picture in the file, only relief.
        case 'oil_2': case 'oil_3': return /^int_/.test(n) ? 'Cabin' : 'Trim';
        default: return q.wheel ? null : 'Cabin';
      }
    },
    // The file has no colours of its own.
    tint(mat) {
      const t = { int_text_climat_auto_l_5: [0.004, 0.005, 0.007, 0.12, 0], ext_susp_brake_disk: [0.32, 0.32, 0.33, 0.35, 0.9], oil_22: [0.016, 0.017, 0.019, 0.16, 0], int_carbon_3: [0.008, 0.008, 0.009, 0.14, 0], oil_17: [0.008, 0.008, 0.009, 0.12, 0], oil_13: [0.012, 0.012, 0.013, 0.25, 0], ext_plastic: [0.014, 0.014, 0.015, 0.7, 0], oil_25: [0.06, 0.012, 0.012, 0.3, 0.3], int_red_6: [0.02, 0.02, 0.022, 0.4, 0], int_carbon_5: [0.01, 0.01, 0.011, 0.35, 0], oil_0: [0.3, 0.32, 0.36, 0.25, 0.6],
        oil_2: [0.014, 0.014, 0.015, 0.45, 0], oil_3: [0.012, 0.012, 0.013, 0.8, 0], int_red_2: [0.085, 0.028, 0.012, 0.6, 0], int_red: [0.013, 0.013, 0.014, 0.6, 0], int_red_1: [0.012, 0.012, 0.013, 1, 0], alc_roof: [0.03, 0.03, 0.032, 0.95, 0], int_carbon: [0.02, 0.021, 0.024, 0.2, 0.2], int_remni: [0.012, 0.012, 0.013, 0.8, 0], int_red_0: [0.02, 0.02, 0.022, 0.6, 0], material: [0.012, 0.012, 0.013, 0.5, 0] };
      return t[mat] ?? (/chrome/.test(mat) ? [0.45, 0.45, 0.47, 0.3, 0.8] : [0.016, 0.016, 0.018, 0.6, 0]);
    },
    keep: { Paint: 0.75, Trim: 0.34, Cabin: 0.2, 'w:Rim': 0.55, 'w:Barrel': 0.2, 'w:Caliper': 0.25, Chrome: 0.35, HeadGlass: 0.6 },
  },
  countach: {
    wheelbase: 2.7, plate: 'REV 2021', kind: 'countach', light: { lensLamp: true }, private: NC, tyre: 'Material.025', turn: true,
    role(mat, mesh, z, x, y, q) {
      switch (mat) {
        case 'Material.012': return 'Paint';
        case 'Material.025': return 'w:Tyre';
        case 'Material.011': return 'w:RimDark';
        case 'Material.020': return 'w:Barrel';
        case 'Material.042': return 'w:Caliper';
        case 'Material.003': return q.wheel ? 'w:Skin_edge' : 'Chrome';
        case 'Material.002': case 'Material.007': case 'Material.001': return q.wheel ? 'w:Barrel' : 'Trim';
        case 'Material.018': case 'Material.017': return 'Black';
        case 'Material.004': return 'Glass';
        case 'Material.008': return 'HeadGlass';
        case 'Material.005': return 'Head';
        case 'Material.009': return 'Tail';
        case 'Material.010': case 'Material.016': return 'Chrome';
        case 'Material.013': return q.wheel ? 'w:Skin_cap' : 'Decal';
        case 'Material.029': return 'Plate';
        case 'Lamborghini-text-logo-1440x900': return 'Decal2';
        default: return null;
      }
    },
    tint: (mat) => ({ 'Material.020': [0.12, 0.12, 0.125, 0.4, 0.7], 'Material.002': [0.013, 0.013, 0.014, 0.35, 0], 'Material.007': [0.006, 0.006, 0.007, 0.15, 0], 'Material.001': [0.006, 0.006, 0.007, 0.5, 0] })[mat],
    keep: { 'w:Tyre': 0.22, 'w:Rim': 0.4, 'w:Barrel': 0.4, Trim: 0.8 },
  },
  stradale: {
    wheelbase: 2.35, plate: 'REV 1967', kind: 'stradale', round: true, light: { lensLamp: true }, private: NC, tyre: 'forMayaAOphong2', plateSize: [512, 440],
    role(mat, mesh, z, x, y, q) {
      switch (mat.replace('forMayaAO', '')) {
        case 'lambert17': return 'Paint';
        case 'phong2': return 'w:Tyre';
        case 'mi_car_paint_phen2': return q.wheel ? 'w:Rim' : null;
        case 'lambert15': return q.wheel ? 'w:Barrel' : 'Trim';
        case 'phong5': return q.wheel ? 'w:Barrel' : 'Cabin';
        case 'lambert16': case 'blinn11': return 'Trim';
        case 'Chrome': case 'Chrome_2': case 'miror': case 'chromedvorn': case 'logo222': return q.wheel ? 'w:Barrel' : 'Chrome';
        case 'blinn6': case 'blinn9': case 'rezinDvorn': return 'Cabin';
        case 'blinn7': return 'Dials';
        case 'mafina2hdrilambert9': return q.z > 1.15 && q.y < 0.72 ? 'HeadGlass' : 'Glass';
        case 'frontLights': return 'Head';
        case 'rear_lights': return 'Tail';
        case 'number': return 'Plate';
        case 'Grill2': return 'Skin_grille';
        case 'Alpha': return 'Decal';
        default: return null;
      }
    },
    tint: (mat) => ({ forMayaAOblinn9: [0.36, 0.105, 0.012, 0.6, 0], forMayaAOblinn6: [0.02, 0.02, 0.021, 0.6, 0], forMayaAOlambert16: [0.014, 0.014, 0.015, 0.9, 0], forMayaAOblinn11: [0.006, 0.006, 0.006, 0.6, 0], Chrome: [0.7, 0.7, 0.72, 0.15, 1], Chrome_2: [0.7, 0.7, 0.72, 0.2, 1] })[mat],
    keep: { Paint: 0.62, Trim: 0.3, Chrome: 0.45, 'w:Rim': 0.55, Cabin: 0.6, 'w:Barrel': 0.4, Glass: 0.7 },
  },
  turbo930: {
    wheelbase: 2.272, plate: 'REV 1975', kind: 'classic',
    role(mat, mesh, z, x, y) {
      switch (mat) {
        case 'paint': return 'Paint';
        case '930_rim': return 'w:Rim';
        case '930_tire': return 'w:Tyre';
        case '930_plastics': return 'Plastic';
        case '930_chromes': return 'Chrome';
        case '930_lights': return z > -1.5 ? 'HeadGlass' : Math.abs(x) < 0.55 || y < 0.5 ? 'Reflector' : 'Tail'; // The centre band only reflects.
        case '930_stickers': return 'Decal';
        case 'black': return 'Black';
        case 'glass': return 'Glass';
        case 'plate': return 'Plate';
        default: return null; // Separate lacquer shell, ground shadow, second lens layer, air freshener.
      }
    },
    keep: { Paint: 0.8, Plastic: 0.6, 'w:Rim': 0.7 },
  },
  carrera4s: {
    wheelbase: 2.45, plate: 'REV 0991', kind: 'coupe',
    role(mat, mesh, z) {
      const wheel = mesh.startsWith('Cylinder00');
      switch (mat) {
        case 'paint': return 'Paint';
        case 'silver': return wheel ? 'w:Rim' : 'Chrome';
        case 'plastic': return wheel ? 'w:RimDark' : 'Plastic';
        case 'rubber': return 'w:Tyre';
        case 'Material.001': return 'w:Caliper';
        case 'full_black': return 'Black';
        case 'window': return 'Glass';
        case 'glass': return 'HeadGlass';
        case 'lights': return 'Head';
        case 'tex_shiny': return mesh.startsWith('Plane001') ? 'Tail' : 'Decal';
        case 'logo': return 'Decal2';
        case 'license': return 'Plate';
        default: return null; // Separate lacquer shell and the printed ground shadow.
      }
    },
    keep: { Paint: 0.34, Chrome: 0.3, Plastic: 0.3, 'w:Rim': 0.35, 'w:RimDark': 0.22, 'w:Tyre': 0.5, 'w:Caliper': 0.3, Glass: 0.6 },
  },
};

const WHEELS = ['FL', 'FR', 'RL', 'RR'];
const soup = () => ({ p: [], n: [], t: [], material: null });
const mul = (m, x, y, z, w) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const PALETTE = new Set(['Trim', 'Cabin', 'w:Barrel']), SIDE = 16;
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Where the tyres sit in the source file: centre of the car, ground, scale to metres and each tyre's box. */
function stance(doc, recipe) {
  const pts = [], a = [];
  for (const node of doc.getRoot().listNodes()) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    if (prim.getMaterial()?.getName() !== recipe.tyre) continue; const m = node.getWorldMatrix(), P = prim.getAttribute('POSITION');
    for (let i = 0; i < P.getCount(); i++) { P.getElement(i, a); const w = mul(m, a[0], a[1], a[2], 1); pts.push(recipe.turn ? [-w[0], w[1], -w[2]] : w); }
  }
  const all = bounds(pts.flat()), box = [0, 1, 2, 3].map((i) => bounds(pts.filter((p) => p[2] > all.mid[2] === i < 2 && p[0] > all.mid[0] === !(i % 2)).flat()));
  const scale = recipe.wheelbase / ((box[0].mid[2] + box[1].mid[2] - box[2].mid[2] - box[3].mid[2]) / 2), mid = [0, 1, 2].map((k) => box.reduce((t, b) => t + b.mid[k], 0) / 4), ground = Math.min(...box.map((b) => b.lo[1]));
  const wheel = (p) => box.some((b) => { const r = (b.hi[1] - b.lo[1]) / 2, w = 0.06 / scale; return p[0] > b.lo[0] - w && p[0] < b.hi[0] + w && Math.hypot(p[1] - b.mid[1], p[2] - b.mid[2]) < r; });
  return (p, mesh) => ({ x: (p[0] - mid[0]) * scale, y: (p[1] - ground) * scale, z: (p[2] - mid[2]) * scale, wheel: wheel(p), mesh });
}

/** Every triangle in world space with outward winding, sorted by role. */
async function gather(doc, recipe) {
  const roles = new Map(), place = recipe.tyre ? stance(doc, recipe) : null, palette = [], slots = new Map(), pixels = new Map();
  if (recipe.tyre) for (const m of doc.getRoot().listMaterials()) { const t = m.getBaseColorTexture(); if (t && !pixels.has(t)) pixels.set(t, await sharp(Buffer.from(t.getImage())).resize(64, 64, { fit: 'fill' }).ensureAlpha().raw().toBuffer()); }
  /** Palette cell for a flat-coloured part: set by hand, or the mean of its texture where the part uses it. */
  const cell = (material, mesh, T, I) => {
    let c = recipe.tint?.(material.getName(), mesh);
    if (!c) {
      const f = material.getBaseColorFactor(), px = pixels.get(material.getBaseColorTexture()), sum = [1, 1, 1], uv = [];
      if (px && T) { sum.fill(0); const n = Math.min(T.getCount(), 3000), step = T.getCount() / n; for (let i = 0; i < n; i++) { T.getElement(Math.floor(i * step), uv); const at = ((Math.floor((((uv[1] % 1) + 1) % 1) * 63.99) * 64) + Math.floor((((uv[0] % 1) + 1) % 1) * 63.99)) * 4; for (let k = 0; k < 3; k++) sum[k] += toLinear(px[at + k] / 255) / n; } }
      c = [f[0] * sum[0], f[1] * sum[1], f[2] * sum[2], Math.max(0.3, material.getRoughnessFactor()), material.getMetallicFactor() > 0.6 && !px ? 0.7 : 0];
    }
    const key = c.map((v) => Math.round(v * 200)).join(); if (!slots.has(key)) { if (palette.length === SIDE * SIDE) throw Error('palette full'); slots.set(key, palette.length); palette.push(c); }
    const i = slots.get(key); return [((i % SIDE) + 0.5) / SIDE, (Math.floor(i / SIDE) + 0.5) / SIDE];
  };
  const spin = recipe.turn ? -1 : 1;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const m = node.getWorldMatrix();
    const cof = [cross([m[4], m[5], m[6]], [m[8], m[9], m[10]]), cross([m[8], m[9], m[10]], [m[0], m[1], m[2]]), cross([m[0], m[1], m[2]], [m[4], m[5], m[6]])];
    const flip = m[0] * cof[0][0] + m[1] * cof[0][1] + m[2] * cof[0][2] < 0;
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial(), P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices();
      const count = I ? I.getCount() : P.getCount(), a = [], b = []; let flat;
      for (let i = 0; i + 2 < count; i += 3) {
        const tri = (flip ? [i, i + 2, i + 1] : [i, i + 1, i + 2]).map((k) => (I ? I.getScalar(k) : k));
        const pts = tri.map((k) => { P.getElement(k, a); const w = mul(m, a[0], a[1], a[2], 1); w[0] *= spin; w[2] *= spin; return w; });
        const mid = [0, 1, 2].map((c) => (pts[0][c] + pts[1][c] + pts[2][c]) / 3);
        const role = recipe.role(material.getName(), node.getName().replaceAll('.', ''), mid[2], mid[0], mid[1], place?.(mid, mesh.getName())); if (!role) continue;
        let s = roles.get(role); if (!s) roles.set(role, (s = soup())); s.material ??= material;
        const uv = PALETTE.has(role) ? (flat ??= cell(material, mesh.getName(), T)) : null;
        const face = N ? null : unit(cross([0, 1, 2].map((c) => pts[1][c] - pts[0][c]), [0, 1, 2].map((c) => pts[2][c] - pts[0][c])));
        tri.forEach((k, j) => {
          s.p.push(...pts[j]);
          if (N) { N.getElement(k, a); const f = flip ? -1 : 1, n = unit([0, 1, 2].map((c) => f * (cof[0][c] * a[0] + cof[1][c] * a[1] + cof[2][c] * a[2]))); s.n.push(n[0] * spin, n[1], n[2] * spin); } else s.n.push(...face);
          if (uv) s.t.push(uv[0], uv[1]); else if (T) { T.getElement(k, b); s.t.push(b[0], b[1]); } else s.t.push(0, 0);
        });
      }
    }
  }
  return { roles, palette };
}

/** Direction of least spread. For a tyre that is its axle, however the wheel was steered in the source file. */
function axle(points) {
  const n = points.length / 3, c = [0, 0, 0]; for (let i = 0; i < points.length; i++) c[i % 3] += points[i] / n;
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) m[a][b] += ((points[i * 3 + a] - c[a]) * (points[i * 3 + b] - c[b])) / n;
  const tr = m[0][0] + m[1][1] + m[2][2]; let v = [1, 0.01, 0.01]; // Power iteration on (trace I - M) finds the smallest axis.
  for (let k = 0; k < 400; k++) v = unit([0, 1, 2].map((a) => tr * v[a] - (m[a][0] * v[0] + m[a][1] * v[1] + m[a][2] * v[2])));
  return v[0] < 0 ? v.map((x) => -x) : v;
}
/** Rotation taking the unit vector a onto +X. */
function toX(a) { const [x, y, z] = a, k = 1 / (1 + x); return [[x, y, z], [-y, 1 - y * y * k, -y * z * k], [-z, -y * z * k, 1 - z * z * k]]; }
const rot = (R, v) => R.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const bounds = (p) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } return { lo, hi, mid: lo.map((v, i) => (v + hi[i]) / 2) }; };

/** Welds a soup and reduces it, with normals weighted so highlights stay smooth. */
export function reduce(s, share, error = 0.0012, flags = []) {
  const map = new Map(), index = new Uint32Array(s.p.length / 3), P = [], N = [], T = [];
  for (let i = 0; i < index.length; i++) {
    const k = [...s.p.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 2e4)), ...s.n.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 60)), ...s.t.slice(i * 2, i * 2 + 2).map((v) => Math.round(v * 4096))].join();
    let j = map.get(k); if (j === undefined) { map.set(k, (j = P.length / 3)); P.push(...s.p.slice(i * 3, i * 3 + 3)); N.push(...s.n.slice(i * 3, i * 3 + 3)); T.push(...s.t.slice(i * 2, i * 2 + 2)); }
    index[i] = j;
  }
  const pos = new Float32Array(P); let out = index;
  if (share < 1) {
    const attr = new Float32Array((P.length / 3) * 5); for (let i = 0; i < P.length / 3; i++) attr.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], T[i * 2], T[i * 2 + 1]], i * 5);
    const target = Math.floor((index.length * share) / 3) * 3;
    [out] = flags === 'sloppy' ? MeshoptSimplifier.simplifySloppy(index, pos, 3, null, target, error) : MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attr, 5, [0.6, 0.6, 0.6, 0.4, 0.4], null, target, error, flags);
  }
  const used = new Map(), ip = [], inn = [], it = [], ix = new Uint32Array(out.length);
  out.forEach((v, i) => { let j = used.get(v); if (j === undefined) { used.set(v, (j = used.size)); ip.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); inn.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); it.push(T[v * 2], T[v * 2 + 1]); } ix[i] = j; });
  return { p: new Float32Array(ip), n: new Float32Array(inn), t: new Float32Array(it), index: ix };
}

/**
 * Some models squash the tyre where it meets the ground, which turns into a hop once the wheel rolls.
 * Centres the wheel on its rim and pushes the tread back out to one radius. The rim edge stays where it is.
 */
function roundTyre(tyre, rim, turned, mid, R) {
  const spokes = []; for (let i = 0; i < rim.p.length; i += 3) spokes.push(...rot(R, rim.p.slice(i, i + 3)));
  const b = bounds(spokes); mid[1] = b.mid[1]; mid[2] = b.mid[2]; const edge = (b.hi[2] - b.lo[2]) / 2, N = 90, reach = Array(N).fill(0), polar = [];
  for (let i = 0; i < turned.length; i += 3) { const y = turned[i + 1] - mid[1], z = turned[i + 2] - mid[2], r = Math.hypot(y, z), t = ((Math.atan2(z, y) / (2 * Math.PI) + 1) % 1) * N; polar.push([r, t]); for (let k = -2; k <= 2; k++) { const j = (Math.floor(t) + k + N) % N; reach[j] = Math.max(reach[j], r); } }
  const full = [...reach].sort((a, b) => a - b)[Math.floor(N * 0.75)], T = [0, 1, 2].map((i) => [0, 1, 2].map((k) => R[k][i]));
  polar.forEach(([r, t], i) => {
    const j = Math.floor(t - 0.5 + N) % N, f = (t - 0.5 + N) % 1, here = reach[j] * (1 - f) + reach[(j + 1) % N] * f, want = r <= edge ? r : edge + ((r - edge) * (full - edge)) / (here - edge), k = r ? want / r : 1;
    const o = i * 3; turned[o + 1] = mid[1] + (turned[o + 1] - mid[1]) * k; turned[o + 2] = mid[2] + (turned[o + 2] - mid[2]) * k; [tyre.p[o], tyre.p[o + 1], tyre.p[o + 2]] = rot(T, turned.slice(o, o + 3));
  });
}

export async function buildCar(source, name) {
  await MeshoptSimplifier.ready;
  const recipe = RECIPES[name]; if (source.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_materials_pbrSpecularGlossiness')) await source.transform(metalRough());
  const { roles, palette } = await gather(source, recipe);
  // Split wheel parts by corner. The source nose points to +Z, so its left side is +X.
  const corners = WHEELS.map(() => new Map()), body = new Map(), all = roles.get('w:Tyre').p, [xMid, , zMid] = bounds(all).mid;
  for (const [role, s] of roles) {
    if (!role.startsWith('w:')) { body.set(role, s); continue; }
    for (let i = 0; i < s.p.length; i += 9) {
      const x = s.p[i] + s.p[i + 3] + s.p[i + 6], z = (s.p[i + 2] + s.p[i + 5] + s.p[i + 8]) / 3, w = (z > zMid ? 0 : 2) + (x > xMid * 3 ? 0 : 1);
      let t = corners[w].get(role); if (!t) corners[w].set(role, (t = { ...soup(), material: s.material }));
      t.p.push(...s.p.slice(i, i + 9)); t.n.push(...s.n.slice(i, i + 9)); t.t.push(...s.t.slice((i / 3) * 2, (i / 3) * 2 + 6));
    }
  }
  const wheels = corners.map((c) => {
    const tyre = c.get('w:Tyre').p, R = toX(axle(tyre)), turned = []; for (let i = 0; i < tyre.length; i += 3) turned.push(...rot(R, tyre.slice(i, i + 3)));
    const mid = bounds(turned).mid;
    if (recipe.round) for (let pass = 0; pass < 4; pass++) roundTyre(c.get('w:Tyre'), c.get('w:Rim'), turned, mid, R);
    const inv = [0, 1, 2].map((k) => R[0][k] * mid[0] + R[1][k] * mid[1] + R[2][k] * mid[2]);
    let r = 0; for (let i = 0; i < turned.length; i += 3) r = Math.max(r, Math.hypot(turned[i + 1] - mid[1], turned[i + 2] - mid[2]));
    return { parts: c, R, centre: inv, r, steer: (Math.atan2(R[0][2], R[0][0]) * 180) / Math.PI };
  });
  const mean = (i, k) => (wheels[i].centre[k] + wheels[i + 1].centre[k]) / 2, scale = recipe.wheelbase / Math.abs(mean(0, 2) - mean(2, 2));
  const cx = (mean(0, 0) + mean(2, 0)) / 2, cz = (mean(0, 2) + mean(2, 2)) / 2, ground = Math.min(...wheels.map((w) => w.centre[1] - w.r));
  const place = (s, f, g) => { for (let i = 0; i < s.p.length; i += 3) { [s.p[i], s.p[i + 1], s.p[i + 2]] = f(s.p.slice(i, i + 3)); [s.n[i], s.n[i + 1], s.n[i + 2]] = g(s.n.slice(i, i + 3)); } };
  for (const s of body.values()) place(s, (p) => [-(p[0] - cx) * scale, (p[1] - ground) * scale, -(p[2] - cz) * scale], (n) => [-n[0], n[1], -n[2]]);
  const hubs = wheels.map((w) => {
    for (const s of w.parts.values()) place(s, (p) => { const q = rot(w.R, p.map((v, i) => v - w.centre[i])); return [-q[0] * scale, q[1] * scale, -q[2] * scale]; }, (n) => { const q = rot(w.R, n); return [-q[0], q[1], -q[2]]; });
    return { x: -(w.centre[0] - cx) * scale, z: -(w.centre[2] - cz) * scale, r: w.r * scale, steer: w.steer };
  });
  /** Rearmost bodywork at a point, seen from straight behind. */
  const behind = (x, y) => { let z = -9; for (const [role, { p }] of body) if (/Paint|Trim|Plastic/.test(role)) for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, , bx, by, , cx, cy] = p.slice(i, i + 8), d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-9) continue;
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d; if (u >= 0 && v >= 0 && u + v <= 1) z = Math.max(z, u * p[i + 2] + v * p[i + 5] + (1 - u - v) * p[i + 8]); } return z; };
  for (const { y, w, h } of recipe.plates ?? []) { // Cars supplied without a plate get one, laid against the boot lid.
    const at = (dy) => Math.max(...[-0.45, -0.2, 0, 0.2, 0.45].map((k) => behind(k * w, y + dy))), low = at(-h * 0.45), high = at(h * 0.45), mid = at(0), tilt = Math.atan2(low - high, h * 0.9), z = Math.max((low + high) / 2, mid) + 0.008;
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]], s = { ...soup(), material: [...body.values()][0].material }; body.set('Plate', s);
    for (const [a, b] of q) { s.p.push((a * w) / 2, y + ((b * h) / 2) * Math.cos(tilt), z - ((b * h) / 2) * Math.sin(tilt)); s.n.push(0, Math.sin(tilt), Math.cos(tilt)); s.t.push((a + 1) / 2, (b + 1) / 2); }
  }
  // Both sides of an axle share one track, height and radius.
  for (const i of [0, 2]) { const a = hubs[i], b = hubs[i + 1], x = (b.x - a.x) / 2, r = (a.r + b.r) / 2, z = (a.z + b.z) / 2; Object.assign(a, { x: -x, z, r }); Object.assign(b, { x, z, r }); }

  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(name), car = doc.createNode('Car'); doc.createExtension(EXTTextureWebP).setRequired(true); scene.addChild(car);
  const textures = new Map(), materials = new Map();
  const texture = async (t, normal) => { if (!t) return null; if (!textures.has(t)) { const img = await sharp(Buffer.from(t.getImage())).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).webp({ quality: normal ? 90 : 84, alphaQuality: 90 }).toBuffer(); textures.set(t, doc.createTexture(t.getName()).setImage(new Uint8Array(img)).setMimeType('image/webp')); } return textures.get(t); };
  const plate = async () => { // Fictional registration in place of the source's plate artwork, whose texture is stored upside down.
    const [w, h] = recipe.plateSize ?? [512, 128], lines = h > w / 2 ? recipe.plate.split(' ') : [recipe.plate], size = h > w / 2 ? 112 : h > w / 3 ? 104 : 84;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#c9cbc8"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="8" fill="none" stroke="#1c1e22" stroke-width="5"/>${lines.map((t, i) => `<text x="${w / 2}" y="${h * (0.5 + (i - (lines.length - 1) / 2) * 0.27) + size * 0.36}" font-family="Arial" font-weight="700" font-size="${size}" text-anchor="middle" fill="#14161b">${t}</text>`).join('')}</svg>`;
    return doc.createTexture('Plate').setImage(new Uint8Array(await sharp(Buffer.from(svg)).flip(!recipe.plateUp).webp({ quality: 90 }).toBuffer())).setMimeType('image/webp');
  };
  /** Colour and roughness/metalness swatches for the flat-coloured parts. */
  let swatch; const swatches = async () => (swatch ??= await Promise.all([(c) => [toSrgb(c[0]), toSrgb(c[1]), toSrgb(c[2])], (c) => [0, c[3], c[4]]].map(async (f, i) => {
    const px = Buffer.alloc(SIDE * SIDE * 3); palette.forEach((c, k) => f(c).forEach((v, j) => { px[k * 3 + j] = Math.round(Math.min(1, v) * 255); }));
    return doc.createTexture(i ? 'SwatchSurface' : 'Swatch').setImage(new Uint8Array(await sharp(px, { raw: { width: SIDE, height: SIDE, channels: 3 } }).webp({ lossless: true }).toBuffer())).setMimeType('image/webp');
  })));
  const material = async (role, src) => {
    const key = role.replace('w:', ''); if (materials.has(key)) return materials.get(key);
    const m = doc.createMaterial(key).setBaseColorFactor(src.getBaseColorFactor()).setRoughnessFactor(src.getRoughnessFactor()).setMetallicFactor(src.getMetallicFactor()).setAlphaMode(src.getAlphaMode()).setDoubleSided(src.getDoubleSided());
    if (key === 'Plate') m.setBaseColorTexture(await plate()).setBaseColorFactor([0.8, 0.8, 0.8, 1]).setAlphaMode('OPAQUE').setMetallicFactor(0).setRoughnessFactor(0.5);
    else if (PALETTE.has(role)) {
      const [colour, surface] = await swatches(); m.setBaseColorFactor([1, 1, 1, 1]).setAlphaMode('OPAQUE').setRoughnessFactor(1).setMetallicFactor(1).setBaseColorTexture(colour).setMetallicRoughnessTexture(surface);
      for (const i of [m.getBaseColorTextureInfo(), m.getMetallicRoughnessTextureInfo()]) i.setMagFilter(9728).setMinFilter(9728);
    } else if (key === 'HeadGlass' && recipe.tyre) m.setBaseColorFactor([0.02, 0.021, 0.024, 0.25]).setAlphaMode('BLEND');
    else m.setBaseColorTexture(await texture(src.getBaseColorTexture())).setMetallicRoughnessTexture(await texture(src.getMetallicRoughnessTexture())).setNormalTexture(await texture(src.getNormalTexture(), true)).setOcclusionTexture(await texture(src.getOcclusionTexture()));
    materials.set(key, m); return m;
  };
  const stats = {}, light = [];
  const add = async (parent, meshName, role, s, offset) => {
    const g = reduce(s, recipe.keep[role] ?? 1), mat = await material(role, s.material), acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
    const textured = mat.getBaseColorTexture() || mat.getNormalTexture() || mat.getOcclusionTexture() || mat.getMetallicRoughnessTexture();
    const prim = doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', g.index)).setAttribute('POSITION', acc('VEC3', g.p)).setAttribute('NORMAL', acc('VEC3', g.n)); if (textured) prim.setAttribute('TEXCOORD_0', acc('VEC2', g.t));
    parent.addChild(doc.createNode(meshName).setMesh(doc.createMesh(meshName).addPrimitive(prim)));
    stats[role] = (stats[role] ?? 0) + g.index.length / 3; light.push({ role, s, offset });
  };
  const shell = doc.createNode('Body'); car.addChild(shell);
  for (const [role, s] of body) await add(shell, role, role, s, null);
  for (const [i, w] of WHEELS.entries()) {
    const h = hubs[i], hub = doc.createNode('Hub_' + w).setTranslation([h.x, h.r, h.z]), spin = doc.createNode('Spin_' + w); hub.addChild(spin); car.addChild(hub);
    for (const [role, s] of wheels[i].parts) { const key = role.replace('w:', ''); await add(role === 'w:Caliper' ? hub : spin, `${key}_${w}`, role, s, [h.x, h.r, h.z]); }
  }
  const full = bounds([].concat(...[...body].filter(([r]) => r === 'Paint' || r === 'Black').map(([, s]) => bounds(s.p)).flatMap((b) => [b.lo, b.hi])));
  return { doc, traffic: traffic(name, light), hubs, bounds: full, stats, scale };
}

/** Three levels of detail with one flat colour per role, for the instanced traffic batch. */
function traffic(name, light, options = RECIPES[name]?.light ?? {}) {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(name + '-traffic'), names = { Paint: 'paint', Tail: 'tail', Reflector: 'red', Head: 'headlight', HeadGlass: 'lens', Glass: 'glass', Tyre: 'tyre', Rim: 'rim', RimDark: 'black', Plastic: 'trim', Black: 'black', Chrome: 'chrome', Plate: 'plate', Trim: 'trim', Barrel: 'black', TailGlass: 'red', Skin_grille: 'black' };
  const look = { paint: [[1, 1, 1], 0.3, 0.3], tail: [[0.16, 0.004, 0.004], 0.2, 0], red: [[0.11, 0.004, 0.004], 0.2, 0], headlight: [[0.8, 0.8, 0.8], 0.2, 0], lens: [[0.25, 0.26, 0.28], 0.08, 0.4], glass: [[0.006, 0.008, 0.01], 0.05, 0], tyre: [[0.018, 0.018, 0.02], 0.85, 0], rim: [[0.36, 0.37, 0.39], 0.3, 0.8], black: [[0.01, 0.01, 0.011], 0.8, 0], trim: [[0.022, 0.023, 0.026], 0.55, 0], chrome: [[0.5, 0.51, 0.53], 0.2, 0.9], plate: [[0.6, 0.6, 0.58], 0.5, 0] };
  const mats = Object.fromEntries(Object.entries(look).map(([k, [c, r, m]]) => [k, doc.createMaterial(k).setBaseColorFactor([...c, 1]).setRoughnessFactor(r).setMetallicFactor(m)]));
  // lensLamp: the lamps sit deep behind a cover, so in traffic the cover itself lights up.
  const { lensLamp, budget = [15000, 4200, 1100] } = options, weight = { paint: 1, glass: 0.5, trim: 0.55, black: 0.35, tail: 0.3, red: 0.15, lens: 0.2, headlight: 0.12, chrome: 0.3, tyre: 0.5, rim: 0.4, plate: 0.02 }, counts = [];
  budget.forEach((total, lod) => {
    const joined = new Map();
    for (const { role, s, offset } of light) {
      const key = names[role.replace('w:', '')]; if (!key || (offset && lod === 0) || (lensLamp && key === 'headlight')) continue; // Near cars use the game's own turning wheels.
      if (lod === 2 && ['plate', 'headlight', 'chrome', 'rim'].includes(key)) continue;
      let j = joined.get(key); if (!j) joined.set(key, (j = soup()));
      for (let i = 0; i < s.p.length; i += 3) { j.p.push(s.p[i] + (offset?.[0] ?? 0), s.p[i + 1] + (offset?.[1] ?? 0), s.p[i + 2] + (offset?.[2] ?? 0)); j.n.push(s.n[i], s.n[i + 1], s.n[i + 2]); j.t.push(0, 0); }
    }
    const sum = [...joined.keys()].reduce((a, k) => a + weight[k], 0), node = doc.createNode('LOD' + lod); scene.addChild(node); let tris = 0;
    for (const [key, s] of joined) {
      const want = (total * weight[key]) / sum, have = s.p.length / 9, share = Math.min(1, want / have); let g = reduce(s, share, [0.012, 0.04, 0.12][lod], ['Prune', ...(lod || key !== 'paint' ? ['Permissive'] : [])]);
      if (key !== 'paint' && g.index.length / 3 > want * 1.5) g = reduce(s, share, 0.2, 'sloppy'); // Dense grilles and seams that edge collapse cannot thin out.
      if (!g.index.length) continue; tris += g.index.length / 3; const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
      node.addChild(doc.createNode(`${key}_${lod}`).setMesh(doc.createMesh(key).addPrimitive(doc.createPrimitive().setMaterial(mats[key]).setIndices(acc('SCALAR', g.index)).setAttribute('POSITION', acc('VEC3', g.p)).setAttribute('NORMAL', acc('VEC3', g.n)))));
    }
    counts.push(tris);
  });
  doc.trafficCounts = counts; return doc;
}

/** What the M4's own materials are in traffic. Anything not listed, such as the cabin and engine, is left out. */
const M4_ROLES = { BodyPaint: 'Paint', Mesheswindows1Mtl: 'Glass', Meshesled111Mtl: 'Head', Meshesheadlight51Mtl: 'HeadGlass', BrakeLights: 'Tail', Meshesblack161Mtl: 'Plastic', Meshespillars1Mtl: 'Black', Meshespiggrill1Mtl: 'Black', Mesheswhite41Mtl: 'Black', Mesheslivery1Mtl: 'Paint', Mesheszx1Mtl: 'Paint', Mesheschrome51Mtl: 'Chrome', Meshesm8rim1Mtl: 'w:Rim', Meshesm8rim0011Mtl: 'w:Tyre' };
/** The M4 keeps its own file for the player. This makes the lighter versions that drive in traffic. */
export async function m4Traffic(source) {
  await MeshoptSimplifier.ready; const light = [];
  for (const node of source.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const role = M4_ROLES[prim.getMaterial()?.getName()]; if (!role) continue;
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), idx = prim.getIndices(), count = idx ? idx.getCount() : pos.getCount(), s = soup(), v = [], n = [];
      for (let i = 0; i < count; i++) {
        const j = idx ? idx.getScalar(i) : i; pos.getElement(j, v); nor.getElement(j, n);
        s.p.push(...[0, 1, 2].map((r) => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r])); const q = unit([0, 1, 2].map((r) => M[r] * n[0] + M[4 + r] * n[1] + M[8 + r] * n[2])); s.n.push(...q); s.t.push(0, 0);
      }
      if (role !== 'HeadGlass') { light.push({ role, s, offset: role.startsWith('w:') ? [0, 0, 0] : null }); continue; }
      // One mesh covers both ends. The clear covers hide the lamps, so the covers themselves light up in traffic.
      const front = soup(), rear = soup(); for (let i = 0; i < s.p.length; i += 9) { const to = s.p[i + 2] < 0 ? front : rear; to.p.push(...s.p.slice(i, i + 9)); to.n.push(...s.n.slice(i, i + 9)); to.t.push(0, 0, 0, 0, 0, 0); }
      light.push({ role: 'HeadGlass', s: front, offset: null }, { role: 'Tail', s: rear, offset: null });
    }
  }
  return traffic('m4', light, { lensLamp: true, budget: [26000, 6500, 1600] });
}
