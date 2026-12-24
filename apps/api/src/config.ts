import { Global, Module } from '@nestjs/common';

export const AI_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

export interface AppConfig {
  port: number;
  logFormat: 'json' | 'text';
  /**
   * How many reverse proxies sit between the clients and this server. Their X-Forwarded-*
   * headers are believed; with 0 nobody's are, so a client cannot choose the address the
   * rate limits count it under.
   */
  trustedProxies: number;
  ai: {
    /** Whether the advisor endpoint calls Claude. Off means the app is rule-based only. */
    enabled: boolean;
    model: string;
    effort: AiEffort;
    /** Upper bound for one advisor response, thinking included. */
    maxTokens: number;
    timeoutMs: number;
    /** How many advisor requests one client address may make per hour. */
    requestsPerHour: number;
  };
  database: {
    /** Postgres connection string. Null means no accounts and no saved plans. */
    url: string | null;
  };
  auth: {
    /** How many sign-in and sign-up attempts one client address may make per hour. */
    attemptsPerHour: number;
    /** Work factor of the password hash: scrypt's N is 2 to this power. Tests lower it. */
    passwordHashCost: number;
  };
}

/** DI token for {@link AppConfig}. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/** Reads configuration from the environment once at startup and fails fast on bad values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: readPositiveInt(env, 'PORT', 3000),
    logFormat: readLogFormat(env),
    trustedProxies: readTrustedProxies(env),
    ai: {
      enabled: readAiEnabled(env),
      model: env.ANTHROPIC_MODEL || 'claude-opus-5-5',
      effort: readEffort(env),
      maxTokens: readPositiveInt(env, 'AI_MAX_TOKENS', 32_000),
      timeoutMs: readPositiveInt(env, 'AI_TIMEOUT_SECONDS', 180) * 1000,
      requestsPerHour: readPositiveInt(env, 'AI_REQUESTS_PER_HOUR', 30),
    },
    database: { url: readDatabaseUrl(env) },
    auth: {
      attemptsPerHour: readPositiveInt(env, 'LOGIN_ATTEMPTS_PER_HOUR', 30),
      passwordHashCost: 15,
    },
  };
}

function readPositiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

function readTrustedProxies(env: NodeJS.ProcessEnv): number {
  const raw = env.TRUSTED_PROXIES;
  if (raw === undefined || raw === '') return 0;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`TRUSTED_PROXIES must be a whole number, 0 or more, got "${raw}"`);
  }
  return value;
}

function readDatabaseUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = env.DATABASE_URL;
  if (raw === undefined || raw === '') return null;
  if (!/^postgres(ql)?:\/\//.test(raw)) {
    // The value is a credential, so it is not echoed.
    throw new Error('DATABASE_URL must start with postgresql://');
  }
  return raw;
}

function readLogFormat(env: NodeJS.ProcessEnv): AppConfig['logFormat'] {
  const raw = env.LOG_FORMAT;
  if (raw === undefined || raw === '') return env.NODE_ENV === 'production' ? 'json' : 'text';
  if (raw !== 'json' && raw !== 'text') {
    throw new Error(`LOG_FORMAT must be "json" or "text", got "${raw}"`);
  }
  return raw;
}

/**
 * AI is on when a credential is in the environment. AI_ENABLED=false turns it off anyway;
 * AI_ENABLED=true turns it on without one, for credentials the SDK finds elsewhere
 * (an `ant auth login` profile, workload identity).
 */
function readAiEnabled(env: NodeJS.ProcessEnv): boolean {
  const raw = env.AI_ENABLED;
  if (raw === undefined || raw === '') {
    return Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
  }
  if (raw !== 'true' && raw !== 'false') {
    throw new Error(`AI_ENABLED must be "true" or "false", got "${raw}"`);
  }
  return raw === 'true';
}

function readEffort(env: NodeJS.ProcessEnv): AiEffort {
  const raw = env.AI_EFFORT;
  if (raw === undefined || raw === '') return 'medium';
  if (!(AI_EFFORTS as readonly string[]).includes(raw)) {
    throw new Error(`AI_EFFORT must be one of ${AI_EFFORTS.join(', ')}, got "${raw}"`);
  }
  return raw as AiEffort;
}

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
