// Turns art-source/ into public/assets/ and writes the manifest the game imports.
// Usage: node tools/prepare-assets.mjs [name ...]  Missing sources are skipped, never fatal. Names rebuild only those files.
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { FloatType } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import sharp from 'sharp';
import { catalog, inspect, licenseFor } from './fetch-assets.mjs';
import { RECIPES, buildCar, m4Traffic } from './prepare-cars.mjs';

const SRC = resolve('art-source'), OUT = resolve('public/assets');
const exists = (f) => stat(f).then((s) => s.isFile(), () => false);
await mkdir(OUT, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const files = {}, credits = [], only = process.argv.slice(2);
// Creators as listed by Poly Haven's public API on 2026-12-27.
const MADE_BY = { evening: ['Modern Evening Street', 'Grzegorz Wronkowski'], road: ['Clean Asphalt', 'Dimitrios Savva'], wall: ['Concrete Wall 007', 'Dario Barresi, Rico Cilliers, Charlotte Baglioni'] };
const madeBy = (name) => { const [title, author] = MADE_BY[name.split('-')[0]]; return { title, author }; };

const nodeNames = (doc) => doc.getRoot().listNodes().map((n) => n.getName()).sort().join('|');
async function vehicle(name) {
  const src = join(SRC, name + '.glb');
  if (!await exists(src)) return;
  const data = await readFile(src);
  const { extras } = inspect(data, name + '.glb'); // Rejects the bulk-download plaque.
  const doc = await io.readBinary(new Uint8Array(data));
  const light = name === 'hero' ? await m4Traffic(await io.readBinary(new Uint8Array(data))) : null;
  const before = nodeNames(doc), asset = { ...doc.getRoot().getAsset() };
  // Quantisation and Meshopt only. No simplification, so the silhouette is untouched.
  await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepLeaves: true, keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
  if (nodeNames(doc) !== before) throw Error(name + ': node hierarchy changed');
  const edits = 'RevSector build: quantised attributes and Meshopt buffer compression, no geometry simplification.' + (light ? ' A simplified version without its cabin or livery drives in traffic.' : '');
  doc.getRoot().getAsset().extras = { ...asset.extras, vesperRunEdits: edits };
  const out = await io.writeBinary(doc);
  await writeFile(join(OUT, name + '.glb'), out);
  files[name] = name + '.glb';
  if (light) {
    await light.transform(dedup({ keepUniqueNames: true }), prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
    Object.assign(light.getRoot().getAsset(), { extras: { ...asset.extras, vesperRunEdits: edits } }); const bytes = await io.writeBinary(light); await writeFile(join(OUT, 'm4-traffic.glb'), bytes); files['m4-traffic'] = 'm4-traffic.glb'; console.log('m4-traffic', bytes.length, 'bytes, triangles', light.trafficCounts);
  }
  const sha256 = createHash('sha256').update(data).digest('hex');
  credits.push({ name, sourceBytes: data.length, bytes: out.length, sha256, edits, ...licenseFor(catalog.find((a) => a.name === name), sha256, extras, false) });
}
/** Supplied Sketchfab models: rebuilt for the game, with a lighter traffic version alongside. */
async function supplied(name) {
  const src = join(SRC, name + '.glb');
  if (!await exists(src)) return;
  const data = await readFile(src), sha256 = createHash('sha256').update(data).digest('hex');
  const { extras } = inspect(data, name + '.glb'), found = /^(\S+) \((https?:[^)]+)\)/.exec(extras?.license ?? '');
  // Cars marked private go into the private build only (see vite.config.ts). NoDerivatives and unknown terms are always refused.
  const listedLicense = found?.[1] ?? 'UNCONFIRMED', reason = RECIPES[name].private;
  if (!(reason ? /^CC-(0|BY|BY-SA|BY-NC|BY-NC-SA)(-\d\.\d)?$/ : /^CC-(0|BY|BY-SA)(-\d\.\d)?$/).test(listedLicense)) throw Error(`licence is ${extras?.license ?? 'missing'}, which this build does not redistribute`);
  const built = await buildCar(await io.readBinary(new Uint8Array(data)), name);
  const edits = 'Rescaled to the real wheelbase, wheels straightened and separated, meshes merged by material and simplified, lacquer shell and ground shadow removed, number plates replaced, textures re-encoded, compressed. New paint, glass and lamp materials in the game. A simplified version drives in traffic.';
  for (const [doc, out] of [[built.doc, name], [built.traffic, name + '-traffic']]) {
    await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
    Object.assign(doc.getRoot().getAsset(), { extras: { ...extras, vesperRunEdits: edits } });
    const bytes = await io.writeBinary(doc); await writeFile(join(OUT, out + '.glb'), bytes); files[out] = out + '.glb';
    if (doc === built.doc) credits.push({ name, sourceBytes: data.length, bytes: bytes.length, sha256, edits, title: extras.title, author: extras.author, source: extras.source, listedLicense, licenseUrl: found[2].replace('http:', 'https:'), ...(reason ? { private: reason } : {}) });
    console.log(out.padEnd(18), bytes.length, 'bytes');
  }
  console.log(name, 'scale', built.scale.toFixed(4), 'triangles', built.stats, 'traffic', built.traffic.trafficCounts, '\n  hubs', JSON.stringify(built.hubs), '\n  bounds', JSON.stringify(built.bounds));
}
async function texture(name) {
  const found = (await readdir(SRC).catch(() => [])).find((f) => f.replace(/\.(jpe?g|png)$/i, '') === name);
  if (!found) return;
  const data = await readFile(join(SRC, found));
  const normal = name.endsWith('nor_gl');
  const { width } = await sharp(data).metadata();
  const out = await sharp(data).resize({ width: Math.min(width, 1024) }).webp({ quality: normal ? 90 : 84, smartSubsample: true }).toBuffer();
  await writeFile(join(OUT, name + '.webp'), out);
  files[name] = name + '.webp';
  credits.push({ name, sourceBytes: data.length, bytes: out.length, sha256: createHash('sha256').update(data).digest('hex'), edits: 'Re-encoded to WebP.', ...madeBy(name), ...licenseFor(catalog.find((a) => a.name === name), '', undefined, true) });
}
async function hdr() {
  const src = join(SRC, 'evening.hdr');
  if (!await exists(src)) return;
  const data = await readFile(src); inspect(data, 'evening.hdr');
  await copyFile(src, join(OUT, 'evening.hdr')); files.evening = 'evening.hdr';
  credits.push({ name: 'evening', sourceBytes: data.length, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), edits: 'None.', ...madeBy('evening'), ...licenseFor(catalog.at(-1), '', undefined, true) });
}
/** Turns a photographed sky into two grey pictures, one above the other: how light every cloud is, and where the clouds are. The game lights them itself, so one photograph serves day, sunset and night. Only the half above the horizon is kept. */
async function clouds() {
  const src = join(SRC, 'clouds.hdr'); if (!await exists(src)) return;
  const data = await readFile(src), loader = new HDRLoader(); loader.setDataType(FloatType); const { width: w, height, data: px } = loader.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)), h = height / 2, out = Buffer.alloc(w * h * 2);
  const at = (x, y) => { const i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
  // Clear sky gets whiter towards the horizon, so "cloudy" is measured against the bluest part of each row.
  const clear = Array.from({ length: h }, (_, y) => { const r = Array.from({ length: w }, (_, x) => { const [a, , b] = at(x, y); return a / b; }).sort((a, b) => a - b); return r[Math.floor(w * 0.12)]; }), base = clear.map((_, y) => { let s = 0, n = 0; for (let k = -12; k <= 12; k++) if (clear[y + k] !== undefined) { s += clear[y + k]; n++; } return s / n; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = at(x, y), l = r * 0.25 + g * 0.6 + b * 0.15, t = Math.min(1, Math.max(0, (r / b - base[y] - 0.07) / Math.max(0.12, 0.93 - base[y] - 0.07))); out[y * w + x] = 255 * Math.min(1, Math.max(0, (l - 0.28) / 1.25)) ** 0.7; out[(y + h) * w + x] = 255 * t * t * (3 - 2 * t); }
  const webp = await sharp(out, { raw: { width: w, height: h * 2, channels: 1 } }).webp({ quality: 90 }).toBuffer(); await writeFile(join(OUT, 'clouds.webp'), webp); files.clouds = 'clouds.webp';
  credits.push({ name: 'clouds', sourceBytes: data.length, bytes: webp.length, sha256: createHash('sha256').update(data).digest('hex'), edits: 'Cloud shapes and shading taken out of the photograph and lit again by the game.', title: 'Kloofendal 48d Partly Cloudy (Pure Sky)', author: 'Greg Zaal and Jarod Guest', source: 'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky', listedLicense: 'CC0-1.0' });
}
const jobs = [...['hero', 'sedan', 'suv', 'van'].map((n) => [n, vehicle]), ...Object.keys(RECIPES).map((n) => [n, supplied]), ...catalog.filter((a) => a.map && a.map !== 'hdri').map((a) => [a.name, texture]), ['evening', hdr], ['clouds', clouds]].filter(([n]) => !only.length || only.includes(n));
if (only.length) { // Everything not named keeps its current entry.
  const old = JSON.parse(await readFile('src/generated/manifest.json', 'utf8')); for (const [k, v] of Object.entries(old)) if (!only.includes(k.replace(/-traffic$/, '').replace(/^m4$/, 'hero'))) files[k] = v;
  credits.push(...JSON.parse(await readFile('src/generated/credits.json', 'utf8')).filter((c) => !only.includes(c.name)));
}
await Promise.all(jobs.map(async ([name, job]) => { try { await job(name); } catch (e) { console.warn('SKIP', name, e.message); } }));
// Drop processed files whose source has gone, so the manifest and the folder always agree.
for (const f of await readdir(OUT)) if (!Object.values(files).includes(f) && !/-thumb\.webp$/.test(f)) await rm(join(OUT, f));
const sort = (o) => Object.fromEntries(Object.entries(o).sort());
await writeFile('src/generated/manifest.json', JSON.stringify(sort(files), null, 2) + '\n');
credits.sort((a, b) => a.name.localeCompare(b.name));
await writeFile('src/generated/credits.json', JSON.stringify(credits, null, 2) + '\n');
for (const c of credits) console.log(c.name.padEnd(13), String(c.sourceBytes).padStart(8), '>', String(c.bytes).padStart(8), c.listedLicense);
const missing = jobs.map(([n]) => n).filter((n) => !files[n]);
if (missing.length) console.log('Using built-in fallbacks for:', missing.join(', '));
