import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { requestLogging } from './common/request-logging.middleware.js';

/** Shared by main.ts and the e2e tests, so tests run against the same app setup as production. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  app.disable('x-powered-by');
  // One proxy hop (a load balancer or the platform's router) may set X-Forwarded-For;
  // the advisor rate limit keys on the client address.
  app.set('trust proxy', 1);
  app.use(requestLogging);
  app.use('/api', neverCached);
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  return app;
}

/**
 * API answers hold a business's figures and say who is signed in. No browser or proxy should
 * keep a copy; the files of the web app are not under /api and stay cacheable.
 */
function neverCached(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}
