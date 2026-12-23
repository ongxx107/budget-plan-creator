import Anthropic, {
  AnthropicError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from '@anthropic-ai/sdk';
import { Logger } from '@nestjs/common';
import { SAMPLE_INPUT } from '@budget-plan/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SAMPLE_INSIGHTS, testConfig } from '../../test/fixtures.js';
import { buildPlan } from '../engine/engine.js';
import { AdvisorService, createAnthropicClient } from './advisor.service.js';

const PLAN = buildPlan(SAMPLE_INPUT);

/** The parts of a final message the service reads. */
function message(overrides: Record<string, unknown> = {}) {
  return {
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    stop_details: null,
    usage: { input_tokens: 4200, output_tokens: 900 },
    parsed_output: SAMPLE_INSIGHTS,
    ...overrides,
  };
}

/** A client whose stream resolves to the given message, or fails with the given error. */
function fakeClient(outcome: { message?: object; error?: unknown }) {
  const stream = vi.fn<
    (
      params: Record<string, unknown>,
      options?: { signal?: AbortSignal },
    ) => { finalMessage: () => Promise<unknown> }
  >(() => ({
    finalMessage: () =>
      outcome.error ? Promise.reject(outcome.error) : Promise.resolve(outcome.message),
  }));
  return { client: { beta: { messages: { stream } } } as unknown as Anthropic, stream };
}

function apiError(status: number, type: string): APIError {
  return APIError.generate(
    status,
    { type: 'error', error: { type, message: 'details from the provider' } },
    undefined,
    new Headers(),
  );
}

const serviceFor = (outcome: { message?: object; error?: unknown }) =>
  new AdvisorService(testConfig(), fakeClient(outcome).client);

beforeAll(() => {
  // The service logs every failure; keep the test output readable.
  Logger.overrideLogger(false);
});

describe('AdvisorService', () => {
  it('returns the insights the model wrote', async () => {
    const { client } = fakeClient({ message: message() });
    const service = new AdvisorService(testConfig(), client);

    const result = await service.advise(SAMPLE_INPUT, PLAN);

    expect(service.enabled).toBe(true);
    expect(result.insights).toEqual(SAMPLE_INSIGHTS);
    expect(result.model).toBe('claude-opus-5-5');
    expect(Number.isNaN(Date.parse(result.generatedAt))).toBe(false);
  });

  it('sends the plan as data, with the configured model, effort and output schema', async () => {
    const { client, stream } = fakeClient({ message: message() });
    const service = new AdvisorService(
      testConfig({ model: 'claude-sonnet-5-5', effort: 'high', maxTokens: 9000 }),
      client,
    );
    const abort = new AbortController();

    await service.advise(SAMPLE_INPUT, PLAN, { signal: abort.signal });

    const [params, options] = stream.mock.calls[0];
    expect(params).toMatchObject({
      model: 'claude-sonnet-5-5',
      max_tokens: 9000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: { type: 'json_schema' } },
    });
    expect(params).not.toHaveProperty('temperature');
    expect(params.system).toContain('Budget Plan Creator');
    const [turn] = params.messages as { role: string; content: string }[];
    expect(turn.role).toBe('user');
    expect(turn.content).toContain('<computed_plan>');
    expect(turn.content).toContain(`"projectedRevenue":${PLAN.allocation.projectedRevenue}`);
    expect(turn.content).toContain('Harbor Street Coffee Roasters');
    expect(options?.signal).toBe(abort.signal);
  });

  it('reports that AI is off when there is no client', async () => {
    const service = new AdvisorService(testConfig({ enabled: false }), null);

    expect(service.enabled).toBe(false);
    await expect(service.advise(SAMPLE_INPUT, PLAN)).rejects.toMatchObject({ code: 'AI_DISABLED' });
  });

  it.each([
    [
      'a decline',
      message({
        stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'cyber' },
        parsed_output: null,
      }),
      'AI_DECLINED',
    ],
    [
      'an answer cut off at the token limit',
      message({ stop_reason: 'max_tokens', parsed_output: null }),
      'AI_INVALID_OUTPUT',
    ],
    ['an answer without parsed output', message({ parsed_output: null }), 'AI_INVALID_OUTPUT'],
  ])('turns %s into %s', async (_name, final, code) => {
    await expect(serviceFor({ message: final }).advise(SAMPLE_INPUT, PLAN)).rejects.toMatchObject({
      code,
    });
  });

  it.each([
    ['a cancelled request', new APIUserAbortError(), 'AI_CANCELLED'],
    ['a timeout', new APIConnectionTimeoutError(), 'AI_TIMEOUT'],
    ['a network failure', new APIConnectionError({ message: 'socket hang up' }), 'AI_UNAVAILABLE'],
    ['a bad API key', apiError(401, 'authentication_error'), 'AI_MISCONFIGURED'],
    ['a key without access', apiError(403, 'permission_error'), 'AI_MISCONFIGURED'],
    ['an unknown model', apiError(404, 'not_found_error'), 'AI_MISCONFIGURED'],
    ['a rate limit', apiError(429, 'rate_limit_error'), 'AI_BUSY'],
    ['an overloaded API', apiError(529, 'overloaded_error'), 'AI_BUSY'],
    ['a server error', apiError(500, 'api_error'), 'AI_UNAVAILABLE'],
    ['a rejected request', apiError(400, 'invalid_request_error'), 'AI_UNAVAILABLE'],
    ['an answer the SDK cannot parse', new AnthropicError('bad JSON'), 'AI_INVALID_OUTPUT'],
  ])('turns %s into %s', async (_name, error, code) => {
    await expect(serviceFor({ error }).advise(SAMPLE_INPUT, PLAN)).rejects.toMatchObject({ code });
  });

  it('does not show the provider message to the user', async () => {
    const error = await serviceFor({ error: apiError(401, 'authentication_error') })
      .advise(SAMPLE_INPUT, PLAN)
      .catch((caught: unknown) => caught);

    expect((error as Error).message).toBe('AI insights are not set up correctly on this server.');
    expect((error as Error).message).not.toContain('provider');
  });

  it('lets unexpected errors through as bugs', async () => {
    const bug = new TypeError('undefined is not a function');

    await expect(serviceFor({ error: bug }).advise(SAMPLE_INPUT, PLAN)).rejects.toBe(bug);
  });
});

describe('createAnthropicClient', () => {
  it('creates no client when AI is off, so the server starts without credentials', () => {
    expect(createAnthropicClient(testConfig({ enabled: false }))).toBeNull();
  });
});
