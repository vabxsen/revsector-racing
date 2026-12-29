// Runs every browser part in Chrome, then Edge. Three parts at a time: with four, the browsers starve each other of the graphics card.
import { spawn } from 'node:child_process';
import { ALL_CARS } from '../../tools/all-cars.mjs';
const own = ['saloons', 'exotics', 'release']; // these need the cars that are not shared
const run = (part, channel) => new Promise((done) => { let out = ''; const p = spawn(process.execPath, ['tests/browser/suite.mjs', part, channel]); p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); p.on('exit', (code) => { console.log(out.trim()); done(code ?? 1); }); });
let bad = 0; for (const channel of process.argv.slice(2).length ? process.argv.slice(2) : ['chrome', 'msedge']) { const queue = ['cars', 'race', 'look', 'custom', 'career', 'menus', 'input', 'saloons', 'exotics', 'faults', 'release', 'share', 'car'].filter((p) => ALL_CARS || !own.includes(p)); await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) if (await run(queue.shift(), channel)) bad++; })); }
console.log(bad ? `${bad} browser part(s) failed` : 'All browser checks passed'); process.exit(bad ? 1 : 0);
