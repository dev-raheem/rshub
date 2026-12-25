import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';

/** Reads root .env WITHOUT applying it, to derive isolated test settings. */
export function resolveTestEnv(): { databaseUrl: string; redisUrl: string } {
  const rootEnv = resolve(import.meta.dirname, '../../../.env');
  const parsed = existsSync(rootEnv) ? parse(readFileSync(rootEnv)) : {};
  const databaseUrl = process.env.TEST_DATABASE_URL ?? parsed.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('TEST_DATABASE_URL is not set (root .env or environment)');
  if (!/test/i.test(databaseUrl)) throw new Error(`Refusing to run e2e tests against a non-test database: ${databaseUrl}`);
  const redisUrl = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';
  return { databaseUrl, redisUrl };
}
