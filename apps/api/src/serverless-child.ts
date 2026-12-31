/**
 * Child-process entry for the Netlify Function (netlify/functions/api.mjs). Netlify runs functions with
 * `--no-experimental-require-module`, which breaks CommonJS packages that require ESM ones (e.g.
 * @nestjs/throttler → @nestjs/common), so the function forks this file with default Node flags.
 * Reports the loopback port it listens on to the parent over IPC.
 */
import { startOnLoopback } from './serverless.js';

const port = await startOnLoopback();
process.send?.({ type: 'ready', port });
