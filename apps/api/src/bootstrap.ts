import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as Sentry from '@sentry/node';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppConfig } from './config/app-config.js';

/** Creates and configures the Nest application (shared by main.ts and the Netlify Function entry). */
export async function createApp(opts: { beforeConfigure?: (app: NestExpressApplication) => void } = {}): Promise<{ app: NestExpressApplication; config: AppConfig }> {
  const config = new AppConfig();
  if (config.env.SENTRY_DSN) {
    Sentry.init({ dsn: config.env.SENTRY_DSN, environment: config.env.NODE_ENV, tracesSampleRate: 0.1 });
  }
  const levels = { error: ['error'], warn: ['error', 'warn'], info: ['error', 'warn', 'log'], debug: ['error', 'warn', 'log', 'debug'], verbose: ['error', 'warn', 'log', 'debug', 'verbose'] } as const;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    logger: new ConsoleLogger({ json: config.isProd, logLevels: [...levels[config.env.LOG_LEVEL]] }),
  });
  opts.beforeConfigure?.(app);
  configureApp(app, app.get(AppConfig));
  return { app, config };
}
