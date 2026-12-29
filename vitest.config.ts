import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'shared/**/*.test.ts', 'server/**/*.test.ts'],
    exclude: ['**/*.e2e.*', 'node_modules', 'dist'],
    // Some start a database of their own. That takes 2 seconds, and several times as long on a busy machine.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
