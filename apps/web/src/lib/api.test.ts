import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, fallbackErrorMessage } from './api';

function respond(status: number, body: string, contentType = 'application/json') {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status, headers: { 'content-type': contentType } })));
}

describe('api() error handling', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the API error code and message from a JSON error body', async () => {
    respond(409, JSON.stringify({ statusCode: 409, code: 'NOT_CANCELLABLE', message: 'Too late to cancel.' }));
    await expect(api('/orders/x/cancel', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 409, code: 'NOT_CANCELLABLE', message: 'Too late to cancel.' });
  });

  it('turns an HTML edge error page into a friendly ApiError instead of a JSON parse crash', async () => {
    respond(502, '<!doctype html><title>Bad gateway</title>', 'text/html');
    const err = await api('/products').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 502, code: 'ERROR', message: fallbackErrorMessage(502) });
  });

  it('rejects a 200 with a non-JSON body', async () => {
    respond(200, 'not json', 'text/plain');
    await expect(api('/products')).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});
