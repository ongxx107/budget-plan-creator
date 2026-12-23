import { HttpException, HttpStatus } from '@nestjs/common';

export type AdvisorErrorCode =
  | 'AI_DISABLED'
  | 'AI_MISCONFIGURED'
  | 'AI_BUSY'
  | 'AI_TIMEOUT'
  | 'AI_DECLINED'
  | 'AI_INVALID_OUTPUT'
  | 'AI_UNAVAILABLE'
  | 'AI_CANCELLED';

/**
 * A reason the advisor could not write insights that we expect and handle. The plan itself
 * never depends on the advisor, so each of these degrades to the rule-based plan in the UI.
 * Anything else that goes wrong is a bug (500).
 */
export class AdvisorError extends Error {
  readonly code: AdvisorErrorCode;

  constructor(code: AdvisorErrorCode, options?: ErrorOptions) {
    super(MESSAGES[code], options);
    this.name = 'AdvisorError';
    this.code = code;
  }
}

/** Shown to the user, so they say what to do next and nothing about the provider. */
const MESSAGES: Record<AdvisorErrorCode, string> = {
  AI_DISABLED: 'AI insights are not set up on this server. The plan below is rule-based.',
  AI_MISCONFIGURED: 'AI insights are not set up correctly on this server.',
  AI_BUSY: 'The AI advisor is busy right now. Try again in a minute.',
  AI_TIMEOUT: 'The AI advisor took too long to answer. Try again.',
  AI_DECLINED: 'The AI advisor declined to write insights for this plan.',
  AI_INVALID_OUTPUT: 'The AI advisor returned an incomplete answer. Try again.',
  AI_UNAVAILABLE: 'The AI advisor could not be reached. Try again in a minute.',
  AI_CANCELLED: 'The request was cancelled.',
};

const STATUS_BY_CODE: Record<AdvisorErrorCode, number> = {
  AI_DISABLED: HttpStatus.SERVICE_UNAVAILABLE,
  AI_MISCONFIGURED: HttpStatus.BAD_GATEWAY,
  AI_BUSY: HttpStatus.SERVICE_UNAVAILABLE,
  AI_TIMEOUT: HttpStatus.GATEWAY_TIMEOUT,
  AI_DECLINED: HttpStatus.UNPROCESSABLE_ENTITY,
  AI_INVALID_OUTPUT: HttpStatus.BAD_GATEWAY,
  AI_UNAVAILABLE: HttpStatus.BAD_GATEWAY,
  // nginx's "client closed request"; nobody is left to read it.
  AI_CANCELLED: 499,
};

export function toHttpException(error: AdvisorError): HttpException {
  return new HttpException(
    { code: error.code, message: error.message },
    STATUS_BY_CODE[error.code],
  );
}
