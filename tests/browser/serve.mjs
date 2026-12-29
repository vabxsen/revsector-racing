import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.json': 'application/json', '.txt': 'text/plain' };
/** Plain static host under a sub-path, like itch.io or a project page. */
export function serve(root, base = '/games/revsector/') {
  return new Promise((done) => { const s = createServer(async (q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (!path.startsWith(base)) { r.writeHead(404).end(); return; }
    const file = normalize(join(root, path.slice(base.length) || 'index.html')); if (!file.startsWith(normalize(root))) { r.writeHead(403).end(); return; }
    try { const b = await readFile(file); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); }
  }).listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}${base}`, close: () => s.close() })); });
}
