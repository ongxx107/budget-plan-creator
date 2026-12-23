import Anthropic, {
  AnthropicError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  NotFoundError,
  PermissionDeniedError,
} from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AdvisorInsightsSchema,
  type BudgetInput,
  type BudgetPlan,
  type InsightsResponse,
} from '@budget-plan/shared';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { AdvisorError } from './advisor.errors.js';
import { ADVISOR_SYSTEM_PROMPT, buildAdvisorMessage } from './advisor.prompt.js';

/** DI token for the Anthropic client; null when AI is off. Tests provide a fake. */
export const ANTHROPIC_CLIENT = Symbol('ANTHROPIC_CLIENT');

/** Opts in to the server-side fallback: if the model declines a request, the API retries it on another. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/**
 * Asks Claude to write the advisory text for a computed plan. The model never produces the
 * budget figures; it receives them and returns text in a fixed JSON schema.
 */
@Injectable()
export class AdvisorService {
  private readonly logger = new Logger(AdvisorService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ANTHROPIC_CLIENT) private readonly client: Anthropic | null,
  ) {}

  get enabled(): boolean {
    return this.client !== null;
  }

  async advise(
    input: BudgetInput,
    plan: BudgetPlan,
    options: { signal?: AbortSignal; requestId?: string } = {},
  ): Promise<InsightsResponse> {
    if (!this.client) throw new AdvisorError('AI_DISABLED');

    const started = performance.now();
    const logContext = { requestId: options.requestId, model: this.config.ai.model };

    try {
      // Streamed so a long answer cannot hit an idle HTTP timeout; the SDK assembles the
      // final message and parses it against the schema.
      const stream = this.client.beta.messages.stream(
        {
          model: this.config.ai.model,
          max_tokens: this.config.ai.maxTokens,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: {
            effort: this.config.ai.effort,
            format: betaZodOutputFormat(AdvisorInsightsSchema),
          },
          system: ADVISOR_SYSTEM_PROMPT,
          messages: [{ role: 'user', content: buildAdvisorMessage(input, plan) }],
        },
        { signal: options.signal },
      );
      const message = await stream.finalMessage();

      const outcome = {
        ...logContext,
        servedBy: message.model,
        stopReason: message.stop_reason,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        durationMs: Math.round(performance.now() - started),
      };

      // A decline is a normal 200 response; its content is empty or partial.
      if (message.stop_reason === 'refusal') {
        this.logger.warn({
          msg: 'Advisor declined',
          ...outcome,
          category: message.stop_details?.type === 'refusal' ? message.stop_details.category : null,
        });
        throw new AdvisorError('AI_DECLINED');
      }
      if (message.stop_reason !== 'end_turn' || !message.parsed_output) {
        this.logger.warn({ msg: 'Advisor answer incomplete', ...outcome });
        throw new AdvisorError('AI_INVALID_OUTPUT');
      }

      this.logger.log({ msg: 'Advisor insights written', ...outcome });
      return {
        insights: message.parsed_output,
        model: message.model,
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof AdvisorError) throw error;
      throw this.translate(error, logContext);
    }
  }

  /** Maps SDK errors to the handful of outcomes the UI distinguishes. Most specific first. */
  private translate(error: unknown, logContext: object): unknown {
    const fail = (code: AdvisorError['code'], level: 'warn' | 'error' = 'warn') => {
      const detail =
        error instanceof APIError
          ? { status: error.status ?? null, type: error.type, anthropicRequestId: error.requestID }
          : {};
      this.logger[level]({ msg: 'Advisor request failed', code, ...logContext, ...detail });
      return new AdvisorError(code, { cause: error });
    };

    if (error instanceof APIUserAbortError) return fail('AI_CANCELLED');
    if (error instanceof APIConnectionTimeoutError) return fail('AI_TIMEOUT');
    if (error instanceof APIConnectionError) return fail('AI_UNAVAILABLE');
    // A bad key, a key without access to the model, or a model id that does not exist:
    // the operator has to fix these, so they are logged as errors.
    if (
      error instanceof AuthenticationError ||
      error instanceof PermissionDeniedError ||
      error instanceof NotFoundError
    ) {
      return fail('AI_MISCONFIGURED', 'error');
    }
    if (error instanceof APIError) {
      // An error event inside a stream has no HTTP status, so the type decides.
      if (error.type === 'rate_limit_error' || error.type === 'overloaded_error') {
        return fail('AI_BUSY');
      }
      if (error.type === 'timeout_error') return fail('AI_TIMEOUT');
      if (error.type === 'authentication_error' || error.type === 'permission_error') {
        return fail('AI_MISCONFIGURED', 'error');
      }
      // Includes 400s: a request the API rejects is our bug, not the user's, so log it loudly.
      return fail('AI_UNAVAILABLE', error.status === 400 ? 'error' : 'warn');
    }
    // The SDK could not parse the answer against the schema.
    if (error instanceof AnthropicError) return fail('AI_INVALID_OUTPUT');
    return error;
  }
}

/** Creates the client only when AI is on, so a server without credentials still starts. */
export function createAnthropicClient(config: AppConfig): Anthropic | null {
  if (!config.ai.enabled) return null;
  // Credentials come from the environment (ANTHROPIC_API_KEY and the SDK's other sources).
  return new Anthropic({ timeout: config.ai.timeoutMs });
}
