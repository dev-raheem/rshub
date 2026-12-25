import { config } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

// Load the repo-root .env (shared by the API and Prisma CLI), then an optional apps/api/.env override.
config({ path: ['../../.env', '.env'], quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed/index.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
