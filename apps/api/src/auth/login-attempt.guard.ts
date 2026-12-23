import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { FixedWindowLimiter } from '../common/fixed-window-limiter.js';
import { APP_CONFIG, type AppConfig } from '../config.js';

/**
 * Caps sign-in and sign-up attempts per client address, which slows down password guessing
 * and mass registration. In memory, like the advisor's limit: see the notes there.
 */
@Injectable()
export class LoginAttemptGuard implements CanActivate {
  private readonly limiter = new FixedWindowLimiter(60 * 60 * 1000);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const key = http.getRequest<Request>().ip ?? 'unknown';
    const retryAfterSeconds = this.limiter.hit(key, this.config.auth.attemptsPerHour);
    if (retryAfterSeconds === 0) return true;

    http.getResponse<Response>().setHeader('Retry-After', retryAfterSeconds);
    throw new HttpException(
      {
        code: 'TOO_MANY_ATTEMPTS',
        message: `Too many attempts. Try again in ${Math.ceil(retryAfterSeconds / 60)} minutes.`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
