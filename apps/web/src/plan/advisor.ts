import type { InsightsResponse } from '@budget-plan/shared';
import { ApiError } from '../api.ts';

/** Where the AI advisor's part of the plan stands. The plan itself never waits for it. */
export type AdvisorState =
  /** The server has no AI credentials: the plan is rule-based only. */
  | { status: 'off' }
  /** A saved version the advisor has not written for. Asking costs money, so it waits to be asked. */
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; response: InsightsResponse }
  | { status: 'error'; message: string; retryable: boolean };

/** Errors that trying again cannot fix. */
const FINAL = new Set([
  'AI_DISABLED',
  'AI_MISCONFIGURED',
  'AI_DECLINED',
  'AI_RATE_LIMITED',
  'VALIDATION_ERROR',
]);

export function advisorFailure(error: unknown): AdvisorState {
  if (error instanceof ApiError) {
    return { status: 'error', message: error.message, retryable: !FINAL.has(error.code) };
  }
  return {
    status: 'error',
    message: 'The AI advisor could not write its advice. Try again.',
    retryable: true,
  };
}
