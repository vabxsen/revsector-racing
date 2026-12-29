import { defineConfig } from 'vite';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { GAME } from './src/config/game';
import { ALL_CARS, PRIVATE } from './tools/all-cars.mjs';
import pkg from './package.json' with { type: 'json' };

/** Leaves cars marked private, their credits and their files out of the shareable build. */
function shareable(out: string): Plugin {
  const mine = (n: string): boolean => PRIVATE.includes(n.replace(/-(traffic|thumb)$/, ''));
  return {
    name: 'shareable', enforce: 'pre', apply: 'build',
    load(id) {
      if (/carsPrivate\.ts$/.test(id)) return 'export const PRIVATE_CARS = {};';
      if (!/generated[\\/](credits|manifest)\.json$/.test(id)) return null;
      const data = JSON.parse(readFileSync(id, 'utf8')) as { name: string }[] | Record<string, string>;
      return JSON.stringify(Array.isArray(data) ? data.filter((c) => !mine(c.name)) : Object.fromEntries(Object.entries(data).filter(([k]) => !mine(k))));
    },
    closeBundle() {
      for (const f of readdirSync(`${out}/assets`)) if (mine(f.replace(/\.\w+$/, ''))) rmSync(`${out}/assets/${f}`);
      rmSync(`${out}/licences/PRIVATE-CARS.txt`, { force: true });
      const notes = `${out}/licences/ASSETS.md`; writeFileSync(notes, readFileSync(notes, 'utf8').replace(/<!-- private -->[^]*?<!-- \/private -->\n?/g, ''));
    },
  };
}

export default defineConfig(({ mode, command }) => ({
  // Relative URLs work at a domain root, in a subdirectory and inside an itch.io frame.
  base: './',
  plugins: [{ name: 'game-name', transformIndexHtml: (html: string) => html.replaceAll('%GAME%', GAME.name) }, ...(mode === 'share' || (mode === 'production' && !ALL_CARS) ? [shareable(mode === 'share' ? 'dist-share' : 'dist')] : [])],
  define: {
    // SHARE=1 leaves the private cars out of a test build too, for pictures that ship with the shareable game.
    __ALL_CARS__: JSON.stringify(mode !== 'share' && ALL_CARS),
    __HOOKS__: JSON.stringify(command === 'serve' && mode !== 'production' || mode === 'test'),
    __VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2022', outDir: mode === 'test' ? 'dist-test' : mode === 'share' ? 'dist-share' : 'dist', chunkSizeWarningLimit: 5000, assetsInlineLimit: 0,
    rollupOptions: { output: { manualChunks: (id: string) => id.includes('rapier3d') ? 'physics' : id.includes('node_modules/three') ? 'three' : undefined } },
  },
  // Watching the build folders would lock them on Windows and break the next build.
  server: { port: 5173, strictPort: false, watch: { ignored: ['**/dist/**', '**/dist-test/**', '**/dist-share/**', '**/release/**', '**/test-results/**', '**/art-source/**'] } },
}));
