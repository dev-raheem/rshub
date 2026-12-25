import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../../common/errors/app-exception.js';
import { RedisService } from '../../../common/redis/redis.service.js';
import { AppConfig } from '../../../config/app-config.js';
import { FulfilmentError } from '../fulfilment.dto.js';

export interface ShiprocketRequest {
  method: 'GET' | 'POST';
  /** path below SHIPROCKET_API_BASE, e.g. "/orders/create/adhoc" */
  path: string;
  query?: Record<string, string | number>;
  body?: unknown;
  token?: string | null;
}

export interface ShiprocketResponse {
  status: number;
  body: unknown;
}

export function shippingProviderError(message: string, details?: unknown): AppException {
  return new AppException(HttpStatus.BAD_GATEWAY, FulfilmentError.SHIPPING_PROVIDER_ERROR, message, details);
}

/**
 * Raw HTTPS transport to the Shiprocket API. Kept separate (and tiny) so tests can replace `send`
 * and the rest of the stack (auth, token cache, retries, mapping) still runs for real.
 */
@Injectable()
export class ShiprocketHttp {
  constructor(private readonly config: AppConfig) {}

  async send(req: ShiprocketRequest): Promise<ShiprocketResponse> {
    const url = new URL(this.config.env.SHIPROCKET_API_BASE.replace(/\/$/, '') + req.path);
    for (const [k, v] of Object.entries(req.query ?? {})) url.searchParams.set(k, String(v));
    let res: Response;
    try {
      res = await fetch(url, {
        method: req.method,
        headers: {
          Accept: 'application/json',
          ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(req.token ? { Authorization: `Bearer ${req.token}` } : {}),
        },
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      throw shippingProviderError(`Could not reach Shiprocket (${(err as Error).name}). Please try again.`);
    }
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    return { status: res.status, body };
  }
}

const TOKEN_KEY = 'shiprocket:token';
/** Shiprocket tokens are valid for 240 hours; refresh a day early. */
const TOKEN_TTL_SECONDS = 9 * 86_400;

function messageOf(body: unknown): string | null {
  if (!body || typeof body !== 'object') return typeof body === 'string' && body.length < 300 ? body : null;
  const b = body as Record<string, unknown>;
  if (typeof b.message === 'string' && b.message) return b.message;
  if (b.errors && typeof b.errors === 'object') {
    const first = Object.values(b.errors as Record<string, unknown>)[0];
    if (Array.isArray(first) && typeof first[0] === 'string') return first[0];
    if (typeof first === 'string') return first;
  }
  return null;
}

// ── response shapes (only the fields we read) ────────────────────────────────
export interface SrCreateOrderResponse {
  order_id?: number | string;
  shipment_id?: number | string;
  status?: string;
  status_code?: number;
}
export interface SrAssignAwbResponse {
  awb_assign_status?: number;
  message?: string;
  response?: { data?: { awb_code?: string | number; courier_name?: string; courier_company_id?: number; awb_assign_error?: string; etd?: string } };
}
export interface SrLabelResponse {
  label_created?: number;
  label_url?: string;
  response?: string;
}
export interface SrTrackActivity {
  date?: string;
  status?: string;
  activity?: string;
  location?: string;
  'sr-status-label'?: string;
}
export interface SrTrackResponse {
  tracking_data?: {
    track_status?: number;
    shipment_track?: { current_status?: string; edd?: string | null }[];
    shipment_track_activities?: SrTrackActivity[] | null;
    track_url?: string;
    etd?: string;
    error?: string;
  };
}
export interface SrCourierCompany {
  courier_company_id?: number;
  courier_name?: string;
  estimated_delivery_days?: string | number;
  etd?: string;
  cod?: number;
  rate?: number;
}
export interface SrServiceabilityResponse {
  status?: number;
  data?: { available_courier_companies?: SrCourierCompany[]; recommended_courier_company_id?: number };
}
export interface SrPickupLocationsResponse {
  data?: { shipping_address?: { pickup_location?: string; pin_code?: string | number }[] };
}

/**
 * Authenticated Shiprocket API client. The bearer token from POST /auth/login is cached in Redis
 * (~9 days) and refreshed automatically when Shiprocket answers 401.
 */
@Injectable()
export class ShiprocketClient {
  private readonly logger = new Logger(ShiprocketClient.name);

  constructor(
    private readonly http: ShiprocketHttp,
    private readonly redis: RedisService,
    private readonly config: AppConfig,
  ) {}

  get configured(): boolean {
    return !!(this.config.env.SHIPROCKET_EMAIL && this.config.env.SHIPROCKET_PASSWORD);
  }

  get pickupLocation(): string {
    return this.config.env.SHIPROCKET_PICKUP_LOCATION;
  }

  assertConfigured(): void {
    if (!this.configured) throw AppException.notConfigured('Shiprocket');
  }

  private async token(forceRefresh = false): Promise<string> {
    if (!forceRefresh) {
      const cached = await this.redis.client.get(TOKEN_KEY);
      if (cached) return cached;
    }
    const res = await this.http.send({
      method: 'POST',
      path: '/auth/login',
      body: { email: this.config.env.SHIPROCKET_EMAIL, password: this.config.env.SHIPROCKET_PASSWORD },
    });
    const token = (res.body as { token?: unknown } | null)?.token;
    if (res.status < 200 || res.status >= 300 || typeof token !== 'string' || !token) {
      this.logger.error(`Shiprocket login failed (${res.status}): ${messageOf(res.body) ?? 'no token'}`);
      throw shippingProviderError('Shiprocket login failed. Check the Shiprocket API user credentials.');
    }
    await this.redis.client.set(TOKEN_KEY, token, 'EX', TOKEN_TTL_SECONDS);
    return token;
  }

  /** Authenticated request returning the raw status/body (401 → re-login and retry once). */
  async callRaw(method: 'GET' | 'POST', path: string, opts: { query?: Record<string, string | number>; body?: unknown } = {}): Promise<ShiprocketResponse> {
    this.assertConfigured();
    let res = await this.http.send({ method, path, ...opts, token: await this.token() });
    if (res.status === 401) {
      await this.redis.del(TOKEN_KEY);
      res = await this.http.send({ method, path, ...opts, token: await this.token(true) });
    }
    return res;
  }

  async call<T>(method: 'GET' | 'POST', path: string, opts: { query?: Record<string, string | number>; body?: unknown } = {}): Promise<T> {
    const res = await this.callRaw(method, path, opts);
    if (res.status < 200 || res.status >= 300) {
      const msg = messageOf(res.body);
      this.logger.warn(`Shiprocket ${method} ${path} → ${res.status}: ${msg ?? ''}`);
      throw shippingProviderError(msg ? `Shiprocket: ${msg}` : `Shiprocket request failed (${res.status}).`, { status: res.status });
    }
    return res.body as T;
  }

  createAdhocOrder(payload: Record<string, unknown>) {
    return this.call<SrCreateOrderResponse>('POST', '/orders/create/adhoc', { body: payload });
  }

  assignAwb(shipmentId: string | number, courierId?: number) {
    return this.call<SrAssignAwbResponse>('POST', '/courier/assign/awb', {
      body: { shipment_id: shipmentId, ...(courierId ? { courier_id: courierId } : {}) },
    });
  }

  generatePickup(shipmentId: string | number) {
    return this.call<unknown>('POST', '/courier/generate/pickup', { body: { shipment_id: [shipmentId] } });
  }

  generateLabel(shipmentId: string | number) {
    return this.call<SrLabelResponse>('POST', '/courier/generate/label', { body: { shipment_id: [shipmentId] } });
  }

  trackAwb(awb: string) {
    return this.call<SrTrackResponse>('GET', `/courier/track/awb/${encodeURIComponent(awb)}`);
  }

  cancelOrders(orderIds: (string | number)[]) {
    return this.call<unknown>('POST', '/orders/cancel', { body: { ids: orderIds.map((id) => Number(id)) } });
  }

  /** GET /courier/serviceability/ — 404 means "no courier serves this lane" (not an error). */
  async serviceability(q: { pickup_postcode: string; delivery_postcode: string; weight: number; cod: 0 | 1 }): Promise<SrServiceabilityResponse | null> {
    const res = await this.callRaw('GET', '/courier/serviceability/', { query: q });
    if (res.status === 404 || res.status === 422) return null;
    if (res.status < 200 || res.status >= 300) {
      throw shippingProviderError(`Shiprocket serviceability check failed (${res.status}).`, { status: res.status });
    }
    return res.body as SrServiceabilityResponse;
  }

  /** PIN code of the configured pickup location (cached for a day). */
  async pickupPincode(): Promise<string | null> {
    return this.redis.remember<string | null>(`shiprocket:pickup-pin:${this.pickupLocation}`, 86_400, async () => {
      const res = await this.call<SrPickupLocationsResponse>('GET', '/settings/company/pickup');
      const list = res.data?.shipping_address ?? [];
      const match = list.find((p) => p.pickup_location === this.pickupLocation) ?? list[0];
      return match?.pin_code != null ? String(match.pin_code) : null;
    });
  }
}
