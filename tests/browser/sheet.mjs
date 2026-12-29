// Usage: node tests/browser/sheet.mjs <dir> <out> <a,b,c,d>   Joins captures into one contact sheet.
import sharp from 'sharp';
const [dir, out, names] = process.argv.slice(2), list = names.split(','), w = 960, h = 540;
await sharp({ create: { width: w * 2, height: h * Math.ceil(list.length / 2), channels: 3, background: '#000' } })
  .composite(await Promise.all(list.map(async (n, i) => ({ input: await sharp(`${dir}/${n}.jpg`).resize(w, h).toBuffer(), left: (i % 2) * w, top: Math.floor(i / 2) * h })))).jpeg({ quality: 88 }).toFile(out);
