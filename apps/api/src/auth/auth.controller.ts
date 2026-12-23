import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  LoginSchema,
  RegisterSchema,
  type AuthResponse,
  type Credentials,
  type SessionResponse,
} from '@budget-plan/shared';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { Database } from '../db/database.js';
import { AuthService } from './auth.service.js';
import { LoginAttemptGuard } from './login-attempt.guard.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Database) private readonly database: Database,
  ) {}

  /** Who is signed in, if anyone. Answers 200 either way, so a page load logs no error. */
  @Get('session')
  async session(@Req() req: Request): Promise<SessionResponse> {
    const token = this.database.enabled ? readSessionToken(req) : null;
    return { user: token ? await this.auth.findUser(token) : null };
  }

  @Post('register')
  @UseGuards(LoginAttemptGuard)
  async register(
    @Body(new ZodValidationPipe(RegisterSchema)) credentials: Credentials,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const session = await this.auth.register(credentials);
    setSessionCookie(req, res, session.token, session.expiresAt);
    return { user: session.user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(LoginAttemptGuard)
  async login(
    @Body(new ZodValidationPipe(LoginSchema)) credentials: Credentials,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const session = await this.auth.login(credentials);
    setSessionCookie(req, res, session.token, session.expiresAt);
    return { user: session.user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token = this.database.enabled ? readSessionToken(req) : null;
    if (token) await this.auth.logout(token);
    clearSessionCookie(req, res);
  }
}
