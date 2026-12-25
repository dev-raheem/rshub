import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import pg from 'pg';
import { resolveTestEnv } from './env-resolve.js';

/** Once per e2e run: recreate the test database schema and apply all migrations. */
export default async function setup(): Promise<void> {
  const { databaseUrl } = resolveTestEnv();
  const url = new URL(databaseUrl);
  const dbName = url.pathname.replace(/^\//, '');
  const admin = new URL(databaseUrl);
  admin.pathname = '/postgres';
  admin.search = '';
  const adminClient = new pg.Client({ connectionString: admin.toString() });
  await adminClient.connect();
  const exists = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) await adminClient.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
  await adminClient.end();

  const client = new pg.Client({ connectionString: databaseUrl.split('?')[0] });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await client.end();

  const apiRoot = resolve(import.meta.dirname, '..');
  execFileSync(resolve(apiRoot, 'node_modules/.bin/prisma'), ['migrate', 'deploy'], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}
