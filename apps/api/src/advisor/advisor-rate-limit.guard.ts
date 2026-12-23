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
 * Caps advisor requests per client address, because each one costs money. It is an in-memory
 * fixed window: enough to stop one browser tab from looping, not a defence against abuse.
 * Behind several instances or for real traffic, put a shared limiter in front of this endpoint.
 */
@Injectable()
export class AdvisorRateLimitGuard implements CanActivate {
  private readonly limiter = new FixedWindowLimiter(60 * 60 * 1000);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const key = http.getRequest<Request>().ip ?? 'unknown';
    const retryAfterSeconds = this.limiter.hit(key, this.config.ai.requestsPerHour);
    if (retryAfterSeconds === 0) return true;

    http.getResponse<Response>().setHeader('Retry-After', retryAfterSeconds);
    throw new HttpException(
      {
        code: 'AI_RATE_LIMITED',
        message: `You have reached the limit for AI insights. Try again in ${Math.ceil(retryAfterSeconds / 60)} minutes.`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
