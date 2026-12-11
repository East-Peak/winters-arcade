import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { maxWorkers: 2, environment: 'node', include: ['src/**/*.test.ts', 'api/**/*.test.ts'] },
});
