import type Anthropic from '@anthropic-ai/sdk';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { ANTHROPIC_CLIENT } from '../src/advisor/advisor.service.js';
import { AppModule } from '../src/app.module.js';
import { APP_CONFIG, type AppConfig } from '../src/config.js';
import { configureApp } from '../src/setup.js';
import { SAMPLE_INSIGHTS } from './fixtures.js';

export const FINAL_MESSAGE = {
  model: 'claude-opus-5-5',
  stop_reason: 'end_turn',
  stop_details: null,
  usage: { input_tokens: 4200, output_tokens: 900 },
  parsed_output: SAMPLE_INSIGHTS,
};

/** Stands in for the Anthropic client; `finalMessage` decides what the "model" answers. */
export function fakeAnthropic() {
  const finalMessage = vi.fn<() => Promise<object>>(() => Promise.resolve(FINAL_MESSAGE));
  const stream = vi.fn<() => { finalMessage: typeof finalMessage }>(() => ({ finalMessage }));
  const client = { beta: { messages: { stream } } };
  return { client: client as unknown as Anthropic, finalMessage };
}

/** The real application, set up as in production, with the given configuration and AI client. */
export async function createApp(config: AppConfig, client: Anthropic | null) {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(ANTHROPIC_CLIENT)
    .useValue(client)
    .compile();
  const app = configureApp(
    moduleRef.createNestApplication<NestExpressApplication>({ logger: false }),
    config,
  );
  await app.init();
  return app;
}
