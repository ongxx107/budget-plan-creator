import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../config.js';

const WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_CLIENTS = 10_000;

/**
 * Caps advisor requests per client address, because each one costs money. It is an in-memory
 * fixed window: enough to stop one browser tab from looping, not a defence against abuse.
 * Behind several instances or for real traffic, put a shared limiter (and authentication)
 * in front of this endpoint.
 */
@Injectable()
export class AdvisorRateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const key = http.getRequest<Request>().ip ?? 'unknown';
    const now = Date.now();

    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      if (this.windows.size >= MAX_TRACKED_CLIENTS) this.dropExpired(now);
      window = { count: 0, resetAt: now + WINDOW_MS };
      this.windows.set(key, window);
    }

    if (window.count >= this.config.ai.requestsPerHour) {
      const retryAfterSeconds = Math.ceil((window.resetAt - now) / 1000);
      http.getResponse<Response>().setHeader('Retry-After', retryAfterSeconds);
      throw new HttpException(
        {
          code: 'AI_RATE_LIMITED',
          message: `You have reached the limit for AI insights. Try again in ${Math.ceil(retryAfterSeconds / 60)} minutes.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    window.count += 1;
    return true;
  }

  private dropExpired(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
    // Still full of live windows: start over rather than grow without bound.
    if (this.windows.size >= MAX_TRACKED_CLIENTS) this.windows.clear();
  }
}
