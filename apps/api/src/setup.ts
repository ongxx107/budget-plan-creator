import type { NestExpressApplication } from '@nestjs/platform-express';
import { requestLogging } from './common/request-logging.middleware.js';

/** Shared by main.ts and the e2e tests, so tests run against the same app setup as production. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  app.disable('x-powered-by');
  // One proxy hop (a load balancer or the platform's router) may set X-Forwarded-For;
  // the advisor rate limit keys on the client address.
  app.set('trust proxy', 1);
  app.use(requestLogging);
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  return app;
}
