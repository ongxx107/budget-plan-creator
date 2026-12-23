import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.js';

// A low work factor keeps the suite fast; the format and the checks are the same.
const COST = 10;

describe('password hashing', () => {
  it('verifies the password it hashed, and no other', async () => {
    const stored = await hashPassword('correct horse battery', COST);

    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
    expect(await verifyPassword('correct horse batterx', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('never stores the password, and salts every hash', async () => {
    const first = await hashPassword('correct horse battery', COST);
    const second = await hashPassword('correct horse battery', COST);

    expect(first).toMatch(/^scrypt\$10\$8\$3\$[\w-]{22}\$[\w-]{43}$/);
    expect(first).not.toContain('correct');
    expect(second).not.toBe(first);
  });

  it('keeps verifying hashes made with another work factor', async () => {
    const stored = await hashPassword('correct horse battery', 11);

    expect(stored.startsWith('scrypt$11$')).toBe(true);
    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
  });

  it('treats the same characters in another Unicode form as the same password', async () => {
    const stored = await hashPassword('caf\u00e9 au lait', COST);

    expect(await verifyPassword('cafe\u0301 au lait', stored)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['another scheme', 'bcrypt$10$8$3$c2FsdA$aGFzaA'],
    ['missing parts', 'scrypt$10$8$3$c2FsdA'],
    ['a work factor that is not a number', 'scrypt$x$8$3$c2FsdA$aGFzaA'],
    ['a work factor large enough to exhaust memory', 'scrypt$31$8$3$c2FsdA$aGFzaA'],
    ['an empty hash', 'scrypt$10$8$3$c2FsdA$'],
  ])('rejects a stored value it cannot read: %s', async (_name, stored) => {
    expect(await verifyPassword('correct horse battery', stored)).toBe(false);
  });
});
