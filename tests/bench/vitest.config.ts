import { defineConfig } from 'vitest/config';
import { ALL_CARS } from '../../tools/all-cars.mjs';
export default defineConfig({ define: { __ALL_CARS__: JSON.stringify(ALL_CARS) }, test: { include: ['tests/bench/**/*.test.ts'], testTimeout: 60000, pool: 'threads' } });
