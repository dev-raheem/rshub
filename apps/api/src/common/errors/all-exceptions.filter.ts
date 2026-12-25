import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import * as Sentry from '@sentry/node';
import { InvalidTransitionError } from '@rshub/shared';
import type { ApiErrorBody } from '@rshub/shared';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';
import { ErrorCode } from './app-exception.js';

const STATUS_CODES: Record<number, string> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHENTICATED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  413: ErrorCode.FILE_TOO_LARGE,
  429: ErrorCode.RATE_LIMITED,
  503: ErrorCode.SERVICE_UNAVAILABLE,
};

/** Converts every error into the ApiErrorBody shape and hides internals on 5xx. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const body = this.toBody(exception);
    body.requestId = req?.requestId;

    if (body.statusCode >= 500) {
      this.logger.error(
        `${req?.method} ${req?.originalUrl} → ${body.statusCode} [${body.requestId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      Sentry.captureException(exception);
    }
    if (res.headersSent) return;
    res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ApiErrorBody {
    if (exception instanceof ThrottlerException) {
      return { statusCode: 429, code: ErrorCode.RATE_LIMITED, message: 'Too many requests. Please slow down and try again shortly.' };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'object' && response !== null) {
        const r = response as Record<string, unknown>;
        const message = Array.isArray(r.message) ? 'Validation failed' : String(r.message ?? exception.message);
        return {
          statusCode: status,
          code: (r.code as string) ?? (status === 400 && Array.isArray(r.message) ? ErrorCode.VALIDATION_FAILED : STATUS_CODES[status] ?? 'ERROR'),
          message,
          details: r.details ?? (Array.isArray(r.message) ? r.message : undefined),
        };
      }
      return { statusCode: status, code: STATUS_CODES[status] ?? 'ERROR', message: String(response) };
    }
    if (exception instanceof InvalidTransitionError) {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.INVALID_STATUS_TRANSITION,
        message: exception.message,
        details: { from: exception.from, to: exception.to },
      };
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'A record with these details already exists.',
          details: { target: (exception.meta as { target?: unknown } | undefined)?.target },
        };
      }
      if (exception.code === 'P2025') {
        return { statusCode: HttpStatus.NOT_FOUND, code: ErrorCode.NOT_FOUND, message: 'Resource not found.' };
      }
      if (exception.code === 'P2003') {
        return { statusCode: HttpStatus.CONFLICT, code: ErrorCode.CONFLICT, message: 'This record is referenced by other data.' };
      }
    }
    // body-parser errors (malformed JSON / payload too large) carry a status
    const e = exception as { status?: number; type?: string; message?: string };
    if (e && typeof e.status === 'number' && e.status >= 400 && e.status < 500) {
      return {
        statusCode: e.status,
        code: e.type === 'entity.too.large' ? ErrorCode.FILE_TOO_LARGE : ErrorCode.BAD_REQUEST,
        message: e.type === 'entity.parse.failed' ? 'Malformed JSON body.' : (e.message ?? 'Bad request'),
      };
    }
    return { statusCode: 500, code: ErrorCode.INTERNAL, message: 'Something went wrong on our side. Please try again.' };
  }
}
