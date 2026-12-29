// Five of the eight car models may not be shared, so a copy from the public repository does not have them.
// True when every one of them is here. Without them the game, its builds and its tests leave those cars out.
import { existsSync, readFileSync } from 'node:fs';
const at = (f) => new URL(`../${f}`, import.meta.url);
export const PRIVATE = JSON.parse(readFileSync(at('src/generated/credits.json'), 'utf8')).filter((c) => c.private).map((c) => c.name);
export const ALL_CARS = process.env.SHARE !== '1' && PRIVATE.every((n) => existsSync(at(`public/assets/${n}.glb`)));
