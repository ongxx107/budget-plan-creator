import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { requestLogging } from './common/request-logging.middleware.js';
import type { AppConfig } from './config.js';

/** Shared by main.ts and the e2e tests, so tests run against the same app setup as production. */
export function configureApp(
  app: NestExpressApplication,
  config: Pick<AppConfig, 'trustedProxies'>,
): NestExpressApplication {
  app.disable('x-powered-by');
  // Whose X-Forwarded-For and X-Forwarded-Proto to believe: the rate limits count per client
  // address, and the session cookie is Secure when the request came over HTTPS. Without a
  // proxy in front (0, the default) the headers come from the client itself, which could
  // otherwise name a new address with every request and never reach a limit.
  app.set('trust proxy', config.trustedProxies);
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
