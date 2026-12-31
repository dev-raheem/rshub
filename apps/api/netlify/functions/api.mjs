// RSHUB API as a Netlify Function (works on every Netlify plan).
//
// Netlify starts functions with `--no-experimental-require-module`, which breaks CommonJS packages that
// require ESM ones (e.g. @nestjs/throttler → @nestjs/common). So the function forks the NestJS app into a
// child Node process with default flags (dist/serverless-child.js), once per function instance; the child
// listens on a loopback port and each request is forwarded to it. Redis is replaced by the in-process
// store (memory-redis.ts) and media lives in Netlify Blobs. Database: DATABASE_URL (Neon Postgres).
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHILD_ENTRY = fileURLToPath(new URL('../../dist/serverless-child.js', import.meta.url));
const BLOBS_CONTEXT_HEADER = 'x-rshub-blobs-context';
const START_TIMEOUT_MS = 25_000;

// Never called: a literal import so file tracing bundles the API and all its dependencies.
// eslint-disable-next-line no-unused-vars
const traceApiFiles = () => import('../../dist/serverless-child.js');

let portPromise;

function apiPort() {
  portPromise ??= new Promise((resolve, reject) => {
    const child = fork(CHILD_ENTRY, [], {
      // Default Node flags (no --no-experimental-require-module); leave memory for the parent process.
      execArgv: ['--max-old-space-size=640'],
      env: { ...process.env, REDIS_URL: process.env.REDIS_URL || 'memory://', STORAGE_DRIVER: process.env.STORAGE_DRIVER || 'netlify-blobs', RSHUB_SERVERLESS_CHILD: '1' },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`API did not start within ${START_TIMEOUT_MS} ms`));
    }, START_TIMEOUT_MS);
    child.on('message', (m) => {
      if (m && m.type === 'ready') {
        clearTimeout(timer);
        resolve(m.port);
      }
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      portPromise = undefined; // start a fresh process on the next request
      reject(new Error(`API process exited (code ${code}, signal ${signal})`));
    });
    child.once('error', (err) => {
      clearTimeout(timer);
      portPromise = undefined;
      reject(err);
    });
  });
  return portPromise;
}

export default async (req, context) => {
  let port;
  try {
    port = await apiPort();
  } catch (err) {
    console.error('RSHUB API failed to start', err);
    return Response.json({ statusCode: 503, code: 'SERVICE_UNAVAILABLE', message: 'RSHUB is starting up. Please try again in a moment.' }, { status: 503, headers: { 'retry-after': '5', 'cache-control': 'no-store' } });
  }
  const url = new URL(req.url);
  const headers = new Headers(req.headers);
  // The API trusts one proxy hop: hand it the real client IP, never a client-supplied chain.
  headers.set('x-forwarded-for', context.ip ?? '');
  headers.set('x-forwarded-proto', 'https');
  headers.delete('host');
  headers.delete(BLOBS_CONTEXT_HEADER);
  if (process.env.NETLIFY_BLOBS_CONTEXT) headers.set(BLOBS_CONTEXT_HEADER, process.env.NETLIFY_BLOBS_CONTEXT);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const res = await fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, {
    method: req.method,
    headers,
    body: hasBody ? req.body : undefined,
    duplex: 'half',
    redirect: 'manual',
  });
  const out = new Headers(res.headers);
  out.delete('content-encoding'); // fetch already decoded the body
  out.delete('content-length');
  out.delete('transfer-encoding');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
};

export const config = { path: ['/api/v1/*', '/media/*', '/health'] };
