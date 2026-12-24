import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('uses defaults when the environment is empty', () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      logFormat: 'text',
      trustedProxies: 0,
      ai: {
        enabled: false,
        model: 'claude-opus-5-5',
        effort: 'medium',
        maxTokens: 32_000,
        timeoutMs: 180_000,
        requestsPerHour: 30,
      },
      database: { url: null },
      auth: { attemptsPerHour: 30, passwordHashCost: 15 },
    });
  });

  it('turns accounts on when a database is configured', () => {
    const url = 'postgresql://budget:secret@localhost:5440/budget_plan';

    expect(loadConfig({ DATABASE_URL: url }).database.url).toBe(url);
    expect(loadConfig({ DATABASE_URL: '' }).database.url).toBeNull();
    expect(loadConfig({ LOGIN_ATTEMPTS_PER_HOUR: '5' }).auth.attemptsPerHour).toBe(5);
  });

  it('rejects a database URL of another kind without echoing it', () => {
    const load = () => loadConfig({ DATABASE_URL: 'mysql://budget:secret@localhost/budget_plan' });

    expect(load).toThrow('DATABASE_URL must start with postgresql://');
    expect(load).not.toThrow(/secret/);
  });

  it('believes forwarded headers only from the proxies it is told about', () => {
    expect(loadConfig({ TRUSTED_PROXIES: '1' }).trustedProxies).toBe(1);
    expect(loadConfig({ TRUSTED_PROXIES: '0' }).trustedProxies).toBe(0);
    expect(loadConfig({ TRUSTED_PROXIES: '' }).trustedProxies).toBe(0);
  });

  it('logs JSON in production', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).logFormat).toBe('json');
    expect(loadConfig({ NODE_ENV: 'production', LOG_FORMAT: 'text' }).logFormat).toBe('text');
  });

  it('turns the AI advisor on when a credential is present', () => {
    expect(loadConfig({ ANTHROPIC_API_KEY: 'test-key' }).ai.enabled).toBe(true);
    expect(loadConfig({ ANTHROPIC_AUTH_TOKEN: 'test-token' }).ai.enabled).toBe(true);
  });

  it('lets AI_ENABLED override the credential check in both directions', () => {
    expect(loadConfig({ ANTHROPIC_API_KEY: 'test-key', AI_ENABLED: 'false' }).ai.enabled).toBe(
      false,
    );
    expect(loadConfig({ AI_ENABLED: 'true' }).ai.enabled).toBe(true);
  });

  it('reads the AI settings', () => {
    const config = loadConfig({
      PORT: '8080',
      ANTHROPIC_MODEL: 'claude-sonnet-5-5',
      AI_EFFORT: 'high',
      AI_MAX_TOKENS: '16000',
      AI_TIMEOUT_SECONDS: '60',
      AI_REQUESTS_PER_HOUR: '5',
    });

    expect(config.port).toBe(8080);
    expect(config.ai).toMatchObject({
      model: 'claude-sonnet-5-5',
      effort: 'high',
      maxTokens: 16_000,
      timeoutMs: 60_000,
      requestsPerHour: 5,
    });
  });

  it.each([
    [{ PORT: 'abc' }, 'PORT must be a positive integer'],
    [{ PORT: '0' }, 'PORT must be a positive integer'],
    [{ AI_MAX_TOKENS: '1.5' }, 'AI_MAX_TOKENS must be a positive integer'],
    [{ LOG_FORMAT: 'xml' }, 'LOG_FORMAT must be "json" or "text"'],
    [{ AI_ENABLED: 'yes' }, 'AI_ENABLED must be "true" or "false"'],
    [{ AI_EFFORT: 'extreme' }, 'AI_EFFORT must be one of'],
    [{ TRUSTED_PROXIES: '-1' }, 'TRUSTED_PROXIES must be a whole number, 0 or more'],
    [{ TRUSTED_PROXIES: 'true' }, 'TRUSTED_PROXIES must be a whole number, 0 or more'],
  ])('fails fast on %o', (env, message) => {
    expect(() => loadConfig(env)).toThrow(message);
  });
});
