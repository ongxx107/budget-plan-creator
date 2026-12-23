import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { readSessionToken } from './session-cookie.js';

const TOKEN = 'k3vVZlR0mX2hN8Qy_d-1aB4cD5eF6gH7iJ8kL9mN0oP';

function requestWith(cookie?: string): Request {
  return { headers: cookie === undefined ? {} : { cookie } } as Request;
}

describe('readSessionToken', () => {
  it('finds the session cookie among others', () => {
    expect(readSessionToken(requestWith(`theme=dark; bpc_session=${TOKEN}; lang=en`))).toBe(TOKEN);
    expect(readSessionToken(requestWith(`bpc_session=${TOKEN}`))).toBe(TOKEN);
  });

  it('answers null when there is none', () => {
    expect(readSessionToken(requestWith())).toBeNull();
    expect(readSessionToken(requestWith(''))).toBeNull();
    expect(readSessionToken(requestWith('theme=dark; other_bpc_session=abc'))).toBeNull();
  });

  it('ignores a value that cannot be one of our tokens', () => {
    expect(readSessionToken(requestWith('bpc_session=short'))).toBeNull();
    expect(readSessionToken(requestWith(`bpc_session=${TOKEN}x`))).toBeNull();
    expect(
      readSessionToken(requestWith(`bpc_session=${"'; DROP TABLE users; --".padEnd(43, 'x')}`)),
    ).toBeNull();
  });
});
