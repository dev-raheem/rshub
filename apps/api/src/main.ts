import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as Sentry from '@sentry/node';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppConfig } from './config/app-config.js';

async function bootstrap(): Promise<void> {
  const config = new AppConfig();
  if (config.env.SENTRY_DSN) {
    Sentry.init({ dsn: config.env.SENTRY_DSN, environment: config.env.NODE_ENV, tracesSampleRate: 0.1 });
  }
  const levels = { error: ['error'], warn: ['error', 'warn'], info: ['error', 'warn', 'log'], debug: ['error', 'warn', 'log', 'debug'], verbose: ['error', 'warn', 'log', 'debug', 'verbose'] } as const;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    logger: new ConsoleLogger({ json: config.isProd, logLevels: [...levels[config.env.LOG_LEVEL]] }),
  });
  configureApp(app, app.get(AppConfig));
  if (config.env.API_HOST) await app.listen(config.env.API_PORT, config.env.API_HOST);
  else await app.listen(config.env.API_PORT);
  Logger.log(`RSHUB API listening on ${config.env.API_HOST ?? '0.0.0.0'}:${config.env.API_PORT}${config.isDev ? ' (docs: /api/docs)' : ''}`, 'Bootstrap');
}

await bootstrap();
