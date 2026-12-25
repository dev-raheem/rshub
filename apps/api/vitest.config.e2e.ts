import { defineConfig } from 'vitest/config';

// E2E tests: real PostgreSQL (TEST_DATABASE_URL) + Redis (TEST_REDIS_URL, default db 15).
// Files run sequentially because they share one database; each file resets data in beforeAll.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup-env.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
