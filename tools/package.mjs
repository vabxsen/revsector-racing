// Zips a build with index.html at the root. No dependencies.
// node tools/package.mjs         dist/ with every car, marked -private: keep it to yourself.
// node tools/package.mjs share   dist-share/ without the private cars. Refuses to run if any trace of them is left.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
const { version } = JSON.parse(await readFile('package.json', 'utf8')), share = process.argv[2] === 'share', from = share ? 'dist-share' : 'dist', out = `release/revsector-${version}${share ? '' : '-private'}.zip`;
const walk = async (d) => (await Promise.all((await readdir(d, { withFileTypes: true })).map((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))).flat();
const files = (await walk(from)).map((f) => [relative(from, f).split(sep).join('/'), f]).sort((a, b) => a[0] < b[0] ? -1 : 1), names = files.map(([n]) => n);
const need = ['index.html', 'assets/hero.glb', 'assets/carrera4s.glb', 'assets/turbo930.glb', 'assets/carrera4s-traffic.glb', 'assets/turbo930-traffic.glb', 'assets/m4-traffic.glb', 'licences/CAR-CREDITS.txt', 'licences/THIRD-PARTY.txt', 'licences/FONTS.txt', 'licences/M4-CREDITS.txt', 'licences/ASSETS.md'], bad = names.filter((n) => !/^(index\.html|(assets|licences)\/[\w.-]+)$/.test(n) || /\.(map|ts|env)$/.test(n));
for (const n of need) if (!names.includes(n)) throw Error(`Missing from ${from}: ${n}`);
if (bad.length) throw Error('Unexpected files in dist: ' + bad.join(', '));
for (const [n, f] of files) if (/\.js$/.test(n) && (await readFile(f, 'utf8')).includes('__vr')) throw Error('Test hooks found in ' + n);
if (!/Attribution 4\.0/.test(await readFile(from + '/licences/M4-CREDITS.txt', 'utf8'))) throw Error('M4 attribution missing');
const cars = await readFile(from + '/licences/CAR-CREDITS.txt', 'utf8'); if (!/Karol Miklas[^]*ShareAlike 4\.0[^]*Lionsharp Studios[^]*Attribution 4\.0/.test(cars)) throw Error('Porsche attribution missing');
const secret = JSON.parse(await readFile('src/generated/credits.json', 'utf8')).filter((c) => c.private).map((c) => c.name);
if (share) {
  for (const n of names) if (secret.some((c) => n.toLowerCase().includes(c)) || /private/i.test(n)) throw Error('Private file in the shareable build: ' + n);
  for (const [n, f] of files) if (/\.(js|txt|md|html|css)$/.test(n) && !/(physics|three)-/.test(n)) { // Libraries hold none of our names, only short ones that look alike.
    const m = /countach|stradale|lamborghini|alfa romeo|outpiston|noncommercial|\be39\b|\be60\b|\bf90\b/i.exec(await readFile(f, 'utf8')); if (m) throw Error(`Trace of a private car in ${n}: ${m[0]}`); }
} else {
  const notes = await readFile('dist/licences/PRIVATE-CARS.txt', 'utf8'); for (const c of secret) if (!names.includes(`assets/${c}.glb`) || !notes.includes(`assets/${c}.glb`)) throw Error('Missing model or credit: ' + c);
}
const parts = [], central = []; let at = 0;
for (const [name, file] of files) {
  const raw = await readFile(file), data = deflateRawSync(raw, { level: 9 }), id = Buffer.from(name), h = Buffer.alloc(26);
  h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(0x5c21, 8); h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(id.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), h, id, data]), tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
  central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, id])); parts.push(local); at += local.length;
}
const dir = Buffer.concat(central), end = Buffer.alloc(18); end.writeUInt16LE(files.length, 4); end.writeUInt16LE(files.length, 6); end.writeUInt32LE(dir.length, 8); end.writeUInt32LE(at, 12);
await mkdir('release', { recursive: true }); const zip = Buffer.concat([...parts, dir, Buffer.from('PK\x05\x06', 'latin1'), end]); await writeFile(out, zip);
console.log(out, (zip.length / 1e6).toFixed(2) + ' MB', files.length + ' files'); console.log(names.join('\n'));
