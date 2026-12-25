import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * Authenticated HTTP clients for e2e tests.
 *  - BearerClient: mobile-style (Authorization: Bearer) — no CSRF needed.
 *  - CookieClient: browser-style (session cookie + X-CSRF-Token double submit).
 */
export class BearerClient {
  constructor(
    private readonly app: NestExpressApplication,
    readonly token: string,
    readonly userId: string,
  ) {}

  private req(method: Method, url: string) {
    return request(this.app.getHttpServer())[method](url).set('Authorization', `Bearer ${this.token}`);
  }
  get(url: string) {
    return this.req('get', url);
  }
  post(url: string, body?: object) {
    return this.req('post', url).send(body ?? {});
  }
  put(url: string, body?: object) {
    return this.req('put', url).send(body ?? {});
  }
  patch(url: string, body?: object) {
    return this.req('patch', url).send(body ?? {});
  }
  delete(url: string, body?: object) {
    return this.req('delete', url).send(body ?? {});
  }
}

export class CookieClient {
  constructor(
    private readonly app: NestExpressApplication,
    readonly cookies: string[],
    readonly csrf: string,
  ) {}

  private req(method: Method, url: string, withCsrf = true) {
    const r = request(this.app.getHttpServer())[method](url).set('Cookie', this.cookies);
    return withCsrf ? r.set('x-csrf-token', this.csrf) : r;
  }
  get(url: string) {
    return this.req('get', url);
  }
  post(url: string, body?: object, opts: { csrf?: boolean } = {}) {
    return this.req('post', url, opts.csrf !== false).send(body ?? {});
  }
  patch(url: string, body?: object) {
    return this.req('patch', url).send(body ?? {});
  }
  delete(url: string) {
    return this.req('delete', url);
  }
}

export function parseCookies(setCookie: string[] | string | undefined): { cookies: string[]; values: Record<string, string> } {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookies = list.map((c) => c.split(';')[0]!);
  const values = Object.fromEntries(cookies.map((c) => [c.slice(0, c.indexOf('=')), decodeURIComponent(c.slice(c.indexOf('=') + 1))]));
  return { cookies, values };
}
