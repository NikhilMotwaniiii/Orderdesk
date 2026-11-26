import 'reflect-metadata';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { Prisma, type PrismaClient } from '@prisma/client';
import { InversifyExpressServer } from 'inversify-express-utils';
import type { Config } from './config/config';
import { createContainer } from './container/container';
import { AppError } from './modules/common-module/errors';
import { context } from './modules/common-module/context';
import { rateLimit, signedSession, type RedisConnection } from './modules/common-module/rate-limit';
import { logger } from './modules/common-module/logger';
import { openapi } from './config/openapi';
import { registerDocs } from './config/docs';
import { MulterError } from 'multer';
export function createApp(prisma: PrismaClient, redis: RedisConnection, config: Config) {
  const container = createContainer(prisma, redis, config);
  const server = new InversifyExpressServer(container);
  server.setConfig((app) => {
    app.disable('x-powered-by');
    app.set('trust proxy', config.TRUST_PROXY_HOPS);
    app.use(helmet({ contentSecurityPolicy: false }));
    app.use(signedSession(config));
    app.use((req, res, next) => {
      const start = performance.now();
      res.on('finish', () =>
        logger.info(
          {
            requestId: res.getHeader('X-Request-Id'),
            method: req.method,
            route: req.route?.path ?? req.path,
            status: res.statusCode,
            durationMs: Math.round(performance.now() - start),
            errorCode: res.locals.errorCode,
          },
          'request',
        ),
      );
      if (req.headers.origin && req.headers.origin !== config.WEB_ORIGIN)
        return next(new AppError(403, 'ORIGIN_REJECTED', 'This origin is not allowed.'));
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
    app.use(rateLimit(redis, config));
    app.use((req, _res, next) => {
      const jsonRoute =
        (req.method === 'POST' && /^\/api\/orders\/?$/i.test(req.path)) ||
        (req.method === 'POST' && /^\/api\/orders\/[^/]+\/cancel\/?$/i.test(req.path)) ||
        (req.method === 'PATCH' && /^\/api\/orders\/[^/]+\/(status|items)\/?$/i.test(req.path)) ||
        (req.method === 'POST' &&
          /^\/api\/verifications\/mobile\/(send|resend|verify)\/?$/i.test(req.path));
      const uploadRoute =
        req.method === 'POST' && /^\/api\/orders\/[^/]+\/evidence\/?$/i.test(req.path);
      if (
        (jsonRoute && !req.is('application/json')) ||
        (uploadRoute && !req.is('multipart/form-data'))
      )
        return next(
          new AppError(
            415,
            'UNSUPPORTED_MEDIA_TYPE',
            uploadRoute
              ? 'Send evidence as multipart/form-data.'
              : 'Send the request as application/json.',
          ),
        );
      next();
    });
    app.use(express.json({ limit: '64kb', strict: true }));
    app.get('/api/openapi.json', (_req, res) => res.json(openapi));
    registerDocs(app);
  });
  server.setErrorConfig((app) => {
    app.use((_req, _res, next) =>
      next(new AppError(404, 'NOT_FOUND', 'This API route does not exist.')),
    );
    const handler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
      const requestId = String(res.getHeader('X-Request-Id') ?? context().requestId);
      res.setHeader('X-Request-Id', requestId);
      res.setHeader('Cache-Control', 'no-store');
      let failure = error instanceof AppError ? error : undefined;
      if (error instanceof MulterError)
        failure = new AppError(
          error.code === 'LIMIT_FILE_SIZE' ? 413 : 400,
          'INVALID_EVIDENCE',
          error.code === 'LIMIT_FILE_SIZE'
            ? 'The image exceeds the 5 MB upload limit.'
            : 'Send one image in the file field, with expectedVersion and evidenceType only.',
        );
      if (error instanceof URIError && 'status' in error && error.status === 400)
        failure = new AppError(400, 'VALIDATION_ERROR', 'The URL contains invalid encoding.');
      if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed')
        failure = new AppError(400, 'VALIDATION_ERROR', 'The request body must be valid JSON.');
      if (
        typeof error === 'object' &&
        error &&
        'type' in error &&
        error.type === 'entity.too.large'
      )
        failure = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
      if (
        typeof error === 'object' &&
        error &&
        'type' in error &&
        ['charset.unsupported', 'encoding.unsupported'].includes(String(error.type))
      )
        failure = new AppError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          'Use a supported JSON encoding (UTF-8).',
        );
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P1001', 'P1002', 'P1017', 'P2024', 'P2028', 'P2034'].includes(error.code)
      )
        failure = new AppError(
          503,
          'DEPENDENCY_UNAVAILABLE',
          'The database is busy or unavailable. Retry this action with the same idempotency key.',
        );
      if (error instanceof Prisma.PrismaClientInitializationError)
        failure = new AppError(
          503,
          'DEPENDENCY_UNAVAILABLE',
          'The database is temporarily unavailable. Retry this action with the same idempotency key.',
        );
      if (!failure) {
        logger.error(
          {
            requestId,
            errorType: error instanceof Error ? error.name : 'Unknown',
          },
          'Unexpected request failure',
        );
        failure = new AppError(
          500,
          'INTERNAL_ERROR',
          'An unexpected error occurred. Retry with the same idempotency key.',
        );
      }
      res.locals.errorCode = failure.code;
      if (failure.status === 429)
        res.setHeader(
          'Retry-After',
          String((failure.details as { retryAfter?: number })?.retryAfter ?? 60),
        );
      res.status(failure.status).json({
        error: {
          code: failure.code,
          message: failure.message,
          ...(failure.details ? { details: failure.details } : {}),
        },
        requestId,
      });
    };
    app.use(handler);
  });
  return { app: server.build(), container };
}
