import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorBody, ValidationIssue } from '@budget-plan/shared';
import type { Response } from 'express';

const BODY_BY_STATUS: Partial<Record<number, { code: string; message: string }>> = {
  // Raised by the JSON body parser, whose own messages mean nothing to a user.
  [HttpStatus.BAD_REQUEST]: {
    code: 'BAD_REQUEST',
    message: 'The request could not be understood.',
  },
  [HttpStatus.PAYLOAD_TOO_LARGE]: {
    code: 'PAYLOAD_TOO_LARGE',
    message: 'The request is too large.',
  },
};

const CODE_BY_STATUS: Partial<Record<number, string>> = {
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
};

/** Gives every error response the same shape, so the web app (and any API client) can rely on it. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const body = toBody(exception);

    // An HttpException is an answer some code chose to give, and that code logs why.
    // Anything else is a bug.
    if (!(exception instanceof HttpException)) {
      this.logger.error(
        { msg: 'Unhandled error', requestId: res.locals.requestId },
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    // The client went away (for example it aborted a slow advisor request): nothing to send.
    if (res.headersSent || res.destroyed) return;
    res.status(body.statusCode).json(body);
  }
}

function toBody(exception: unknown): ApiErrorBody {
  if (!(exception instanceof HttpException)) {
    // Never leak internals to the client; the stack trace goes to the logs.
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side. Please try again.',
    };
  }

  const statusCode = exception.getStatus();
  const response = exception.getResponse();

  // Our own exceptions already carry a code and a user-facing message.
  if (isCodedResponse(response)) {
    return {
      statusCode,
      code: response.code,
      message: response.message,
      ...(response.issues ? { issues: response.issues } : {}),
    };
  }

  const known = BODY_BY_STATUS[statusCode];
  if (known) return { statusCode, ...known };

  return {
    statusCode,
    code: CODE_BY_STATUS[statusCode] ?? 'HTTP_ERROR',
    message: exception.message,
  };
}

function isCodedResponse(
  value: unknown,
): value is { code: string; message: string; issues?: ValidationIssue[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}
