import { defineConfig } from 'vitest/config';

// Unit tests: *.spec.ts next to the code. No database required.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['./test/setup-unit.ts'],
  },
});
