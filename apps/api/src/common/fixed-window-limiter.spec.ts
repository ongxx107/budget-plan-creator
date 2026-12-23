import { describe, expect, it } from 'vitest';
import { FixedWindowLimiter } from './fixed-window-limiter.js';

const HOUR = 60 * 60 * 1000;

describe('FixedWindowLimiter', () => {
  it('allows events up to the limit, then says how long to wait', () => {
    const limiter = new FixedWindowLimiter(HOUR);

    expect(limiter.hit('a', 2, 0)).toBe(0);
    expect(limiter.hit('a', 2, 1000)).toBe(0);
    expect(limiter.hit('a', 2, 60_000)).toBe(3540);
  });

  it('counts each key on its own', () => {
    const limiter = new FixedWindowLimiter(HOUR);
    limiter.hit('a', 1, 0);

    expect(limiter.hit('a', 1, 0)).toBeGreaterThan(0);
    expect(limiter.hit('b', 1, 0)).toBe(0);
  });

  it('starts a new window once the old one has passed', () => {
    const limiter = new FixedWindowLimiter(HOUR);
    limiter.hit('a', 1, 0);

    expect(limiter.hit('a', 1, HOUR - 1)).toBe(1);
    expect(limiter.hit('a', 1, HOUR)).toBe(0);
  });

  it('does not count refused events, so waiting is enough to get back in', () => {
    const limiter = new FixedWindowLimiter(HOUR);
    limiter.hit('a', 1, 0);
    for (let i = 0; i < 50; i += 1) limiter.hit('a', 1, 10);

    expect(limiter.hit('a', 1, HOUR)).toBe(0);
  });

  it('forgets expired keys instead of growing without bound', () => {
    const limiter = new FixedWindowLimiter(HOUR, 2);
    limiter.hit('a', 1, 0);
    limiter.hit('b', 1, 0);

    // Both windows have expired by now, so the third key makes room by dropping them.
    expect(limiter.hit('c', 1, HOUR)).toBe(0);
    expect(limiter.hit('a', 1, HOUR)).toBe(0);
  });

  it('starts over when it is full of live keys', () => {
    const limiter = new FixedWindowLimiter(HOUR, 2);
    limiter.hit('a', 1, 0);
    limiter.hit('b', 1, 0);
    limiter.hit('c', 1, 1);

    expect(limiter.hit('a', 1, 2)).toBe(0);
  });
});
