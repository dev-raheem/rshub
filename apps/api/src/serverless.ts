import type { AddressInfo } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { createApp } from './bootstrap.js';

/** Internal header the Netlify Function uses to hand the per-invocation Netlify Blobs context to this process. */
const BLOBS_CONTEXT_HEADER = 'x-rshub-blobs-context';

/**
 * Starts the API on an ephemeral loopback port inside a serverless instance (Netlify Function) and
 * returns that port; the function handler forwards each request to it. One Nest app per instance.
 */
export async function startOnLoopback(): Promise<number> {
  const trustBlobsHeader = process.env.RSHUB_SERVERLESS_CHILD === '1';
  const { app } = await createApp({
    beforeConfigure: (nest) => {
      if (!trustBlobsHeader) return;
      // Only the function handler can reach this loopback server; it strips any client-sent copy of the
      // header and sets the context Netlify provided for the current invocation (Blobs tokens rotate).
      nest.use((req: Request, _res: Response, next: NextFunction) => {
        const ctx = req.headers[BLOBS_CONTEXT_HEADER];
        if (typeof ctx === 'string' && ctx) process.env.NETLIFY_BLOBS_CONTEXT = ctx;
        delete req.headers[BLOBS_CONTEXT_HEADER];
        next();
      });
    },
  });
  await app.listen(0, '127.0.0.1');
  return (app.getHttpServer().address() as AddressInfo).port;
}
