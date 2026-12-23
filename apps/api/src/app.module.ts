import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AdvisorRateLimitGuard } from './advisor/advisor-rate-limit.guard.js';
import {
  AdvisorService,
  ANTHROPIC_CLIENT,
  createAnthropicClient,
} from './advisor/advisor.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { LoginAttemptGuard } from './auth/login-attempt.guard.js';
import { SessionGuard } from './auth/session.guard.js';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import { APP_CONFIG, AppConfigModule } from './config.js';
import { Database } from './db/database.js';
import { HealthController } from './health.controller.js';
import { PlansController } from './plans/plans.controller.js';
import { ReportsController } from './reports/reports.controller.js';
import { SavedPlansController } from './saved-plans/saved-plans.controller.js';
import { SavedPlansService } from './saved-plans/saved-plans.service.js';

// In production the API also serves the built web app, so there is one process,
// one port and no CORS. In development Vite serves the web app and proxies /api.
const WEB_DIST = join(import.meta.dirname, '..', '..', 'web', 'dist');
const webAppIsBuilt = existsSync(join(WEB_DIST, 'index.html'));

@Module({
  imports: [
    AppConfigModule,
    ...(webAppIsBuilt
      ? [ServeStaticModule.forRoot({ rootPath: WEB_DIST, exclude: ['/api/{*path}'] })]
      : []),
  ],
  controllers: [
    HealthController,
    PlansController,
    ReportsController,
    AuthController,
    SavedPlansController,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: ANTHROPIC_CLIENT, inject: [APP_CONFIG], useFactory: createAnthropicClient },
    AdvisorService,
    AdvisorRateLimitGuard,
    Database,
    AuthService,
    SessionGuard,
    LoginAttemptGuard,
    SavedPlansService,
  ],
})
export class AppModule {}
