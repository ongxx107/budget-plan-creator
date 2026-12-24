import { join } from 'node:path';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { loadConfig } from './config.js';
import { configureApp } from './setup.js';

// Local development: read .env from the repository root when there is one. Variables that
// are already set win, and deployed environments have no .env file at all.
try {
  process.loadEnvFile(join(import.meta.dirname, '..', '..', '..', '.env'));
} catch {
  // No .env file.
}

const config = loadConfig();

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  // JSON lines in production (for log aggregators), readable output locally.
  logger: new ConsoleLogger({ json: config.logFormat === 'json' }),
});
configureApp(app, config);

await app.listen(config.port);

const logger = new Logger('Bootstrap');
logger.log(`Listening on http://localhost:${config.port}`);
logger.log(
  config.ai.enabled
    ? `AI advisor on (${config.ai.model}, effort ${config.ai.effort})`
    : 'AI advisor off: no Anthropic credential found. Plans are rule-based only.',
);
logger.log(
  config.database.url
    ? 'Accounts and saved plans on'
    : 'Accounts and saved plans off: DATABASE_URL is not set. Nothing is stored.',
);
