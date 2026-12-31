import { join } from 'node:path';
import { RequestMethod, StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { BRAND } from '@rshub/shared';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { z } from 'zod';
import { AppException, ErrorCode } from './common/errors/app-exception.js';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { requestContextMiddleware } from './common/http/request-context.js';
import { StorageService } from './common/storage/storage.service.js';
import type { AppConfig } from './config/app-config.js';

type Issue = { message: string; path?: ReadonlyArray<PropertyKey | { key: PropertyKey }> };

/**
 * Documents zod request schemas in Swagger. Dates (e.g. z.coerce.date()) become ISO date-time strings
 * and other types JSON Schema cannot express become `{}` instead of crashing document generation.
 */
function zodOpenApiConverter(schema: unknown, options: { schemaType: 'input' | 'output' }) {
  const std = (schema as { '~standard'?: { vendor?: string } } | null)?.['~standard'];
  if (!std || std.vendor !== 'zod') return undefined;
  const json = z.toJSONSchema(schema as z.ZodType, {
    target: 'openapi-3.0',
    io: options.schemaType,
    unrepresentable: 'any',
    override: (ctx) => {
      const def = (ctx.zodSchema as unknown as { _zod?: { def?: { type?: string } } })._zod?.def;
      if (def?.type === 'date') {
        Object.assign(ctx.jsonSchema, { type: 'string', format: 'date-time' });
      }
    },
  }) as Record<string, unknown>;
  const { $defs, definitions, $schema: _ignored, ...rest } = json;
  return { schema: rest, components: ($defs ?? definitions ?? {}) as Record<string, unknown> };
}

function formatPath(path: Issue['path']): string {
  return (path ?? []).map((p) => (typeof p === 'object' && p !== null && 'key' in p ? String(p.key) : String(p))).join('.');
}

/**
 * Shared HTTP configuration used by main.ts AND the e2e test harness so tests exercise the
 * exact production middleware stack (security headers, cookies, CORS, validation, error format).
 */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.set('trust proxy', config.env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(requestContextMiddleware);
  app.use(
    helmet({
      // JSON API: CSP is enforced by the web app; allow media to be embedded cross-origin
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  // No route accepts HTML-form bodies. Rejecting them blocks cross-site form posts to the public auth
  // endpoints (login CSRF), which skip the CSRF check because there is no session yet.
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.is('application/x-www-form-urlencoded')) {
      res.status(415).json({ statusCode: 415, code: ErrorCode.UNSUPPORTED_MEDIA_TYPE, message: 'Send the request body as JSON (application/json).', requestId: req.requestId });
      return;
    }
    next();
  });
  // Personal data must never be stored by browsers or shared caches; handlers may still set their own header.
  app.use('/api/v1', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.useBodyParser('json', { limit: '1mb' });

  const allowed = new Set(config.corsOrigins);
  app.enableCors({
    origin: (origin, cb) => cb(null, !origin || allowed.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'authorization', 'x-csrf-token', 'x-client', 'idempotency-key', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
    maxAge: 600,
  });

  app.setGlobalPrefix('api/v1', { exclude: [{ path: 'health', method: RequestMethod.GET }] });

  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) => {
        const details = (issues as readonly Issue[]).map((i) => ({ path: formatPath(i.path), message: i.message }));
        const first = details[0];
        return AppException.badRequest(first ? (first.path ? `${first.path}: ${first.message}` : first.message) : 'Invalid request', ErrorCode.VALIDATION_FAILED, details);
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const storage = app.get(StorageService);
  if (storage.driver === 'netlify-blobs') {
    // Public media lives in Netlify Blobs; serve it here and let the CDN keep it (objects are immutable).
    app.use('/media', (req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      let key: string;
      try {
        key = decodeURIComponent(req.path.replace(/^\/+/, ''));
      } catch {
        key = '';
      }
      storage
        .getPublicBlob(key)
        .then((file) => {
          if (!file) {
            res.status(404).json({ statusCode: 404, code: ErrorCode.NOT_FOUND, message: 'File not found.', requestId: req.requestId });
            return;
          }
          res.setHeader('Content-Type', file.contentType);
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('Netlify-CDN-Cache-Control', 'public, max-age=31536000, durable, immutable');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
          res.end(req.method === 'HEAD' ? undefined : file.body);
        })
        .catch((err: unknown) => {
          if (err instanceof AppException && err.getStatus() === 400) {
            res.status(404).json({ statusCode: 404, code: ErrorCode.NOT_FOUND, message: 'File not found.', requestId: req.requestId });
            return;
          }
          next(err);
        });
    });
  }
  if (storage.driver === 'local') {
    app.useStaticAssets(join(storage.localRoot, 'public'), {
      prefix: '/media/',
      maxAge: '30d',
      immutable: true,
      index: false,
      dotfiles: 'deny',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        // Uploaded files are served from the site origin: never let one run as a page (e.g. an SVG with script).
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
      },
    });
    // A missing media file gets the API's JSON error shape, not Express' default HTML page.
    app.use('/media', (req: Request & { requestId?: string }, res: Response) => {
      res.status(404).json({ statusCode: 404, code: ErrorCode.NOT_FOUND, message: 'File not found.', requestId: req.requestId });
    });
  }

  // Swagger UI in development only (skipped in production and under tests).
  if (config.isDev) {
    const doc = new DocumentBuilder()
      .setTitle(`${BRAND.name} API`)
      .setDescription(`${BRAND.tagline} — REST API for the RSHUB website, mobile apps, seller and admin panels. Money is integer paise.`)
      .setVersion('1.0')
      .addCookieAuth('rshub_sid')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, doc, { standardSchemaConverter: zodOpenApiConverter as never });
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
  }
  app.enableShutdownHooks();
}
