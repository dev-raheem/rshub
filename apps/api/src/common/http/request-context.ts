import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestContextData {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  userId: string | null;
}

const storage = new AsyncLocalStorage<RequestContextData>();

/** Per-request context (request id, client ip, user agent, acting user) available anywhere via ALS. */
export const RequestContext = {
  get(): RequestContextData | undefined {
    return storage.getStore();
  },
  setUser(userId: string | null): void {
    const store = storage.getStore();
    if (store) store.userId = userId;
  },
  run<T>(data: RequestContextData, fn: () => T): T {
    return storage.run(data, fn);
  },
};

export function requestContextMiddleware(req: Request & { requestId?: string }, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  storage.run(
    { requestId, ip: req.ip ?? null, userAgent: req.header('user-agent')?.slice(0, 300) ?? null, userId: null },
    () => next(),
  );
}
