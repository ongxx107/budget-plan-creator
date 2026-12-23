import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AccountUser } from '@budget-plan/shared';
import type { Request } from 'express';
import { Database } from '../db/database.js';
import { AuthService } from './auth.service.js';
import { readSessionToken } from './session-cookie.js';

type SignedInRequest = Request & { user?: AccountUser };

/** Lets a request through only when it carries a live session, and notes whose it is. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Database) private readonly database: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // "Sign in" would be the wrong answer on a server that has no accounts.
    this.database.assertEnabled();
    const req = context.switchToHttp().getRequest<SignedInRequest>();
    const token = readSessionToken(req);
    const user = token ? await this.auth.findUser(token) : null;
    if (!user) {
      throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Sign in to continue.' });
    }
    req.user = user;
    return true;
  }
}

/** The signed-in user, in a handler behind {@link SessionGuard}. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AccountUser => {
    const { user } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!user) throw new Error('@CurrentUser() needs SessionGuard on the route');
    return user;
  },
);
