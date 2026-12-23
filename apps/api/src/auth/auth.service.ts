import { createHash, randomBytes } from 'node:crypto';
import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AccountUser, Credentials } from '@budget-plan/shared';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Database } from '../db/database.js';
import { Prisma } from '../generated/prisma/client.js';
import { hashPassword, verifyPassword } from './passwords.js';

const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export interface StartedSession {
  user: AccountUser;
  /** Goes to the browser in a cookie; only its hash is stored. */
  token: string;
  expiresAt: Date;
}

/** Accounts with an email and a password, and the sessions that keep a browser signed in. */
@Injectable()
export class AuthService {
  // Verified against when no account has the email, so that answer takes as long as a wrong
  // password and the response time does not reveal which emails have accounts.
  private decoy: Promise<string> | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
  ) {}

  async register({ email, password }: Credentials): Promise<StartedSession> {
    const db = this.database.client;
    const passwordHash = await hashPassword(password, this.config.auth.passwordHashCost);
    try {
      const user = await db.user.create({
        data: { email, passwordHash },
        select: { id: true, email: true },
      });
      return await this.startSession(user);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'An account with this email already exists. Sign in instead.',
        });
      }
      throw error;
    }
  }

  async login({ email, password }: Credentials): Promise<StartedSession> {
    const db = this.database.client;
    const user = await db.user.findUnique({ where: { email } });
    const matches = await verifyPassword(password, user?.passwordHash ?? (await this.decoyHash()));
    if (!user || !matches) {
      // One message for both cases: it must not say whether the email has an account.
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'The email or password is not correct.',
      });
    }

    // Housekeeping at a natural moment: this user's sessions that have run out.
    await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
    return this.startSession({ id: user.id, email: user.email });
  }

  async logout(token: string): Promise<void> {
    await this.database.client.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }

  /** The user a session token belongs to; null when the token is unknown or has expired. */
  async findUser(token: string): Promise<AccountUser | null> {
    const session = await this.database.client.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { expiresAt: true, user: { select: { id: true, email: true } } },
    });
    if (!session || session.expiresAt <= new Date()) return null;
    return session.user;
  }

  private async startSession(user: AccountUser): Promise<StartedSession> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
    await this.database.client.session.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
    });
    return { user, token, expiresAt };
  }

  private decoyHash(): Promise<string> {
    this.decoy ??= hashPassword(randomBytes(16).toString('hex'), this.config.auth.passwordHashCost);
    return this.decoy;
  }
}

/** A stolen copy of the sessions table must not contain usable tokens. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
