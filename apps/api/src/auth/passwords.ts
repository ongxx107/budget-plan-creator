import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// scrypt with r = 8 and p = 3. With the default cost of 15 (N = 2^15) these are parameters
// OWASP lists for password storage. Each hash records its own parameters, so the cost can be
// raised later without invalidating existing passwords.
const BLOCK_SIZE = 8;
const PARALLELIZATION = 3;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const MAX_COST = 20;

function derive(
  password: string,
  salt: Buffer,
  cost: number,
  r: number,
  p: number,
  length: number,
) {
  const N = 2 ** cost;
  return new Promise<Buffer>((resolve, reject) => {
    // Unicode has several byte sequences for the same visible password; normalize to one.
    scrypt(
      password.normalize('NFKC'),
      salt,
      length,
      { N, r, p, maxmem: 256 * N * r },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

/** `scrypt$<cost>$<r>$<p>$<salt>$<hash>`, salt and hash in base64url. */
export async function hashPassword(password: string, cost: number): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, cost, BLOCK_SIZE, PARALLELIZATION, KEY_LENGTH);
  return [
    'scrypt',
    cost,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

/** False for a wrong password and for a stored value this code cannot read. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, cost, r, p, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const [costN, rN, pN] = [Number(cost), Number(r), Number(p)];
  if (!Number.isInteger(costN) || costN < 1 || costN > MAX_COST) return false;
  if (!Number.isInteger(rN) || rN < 1 || rN > 32 || !Number.isInteger(pN) || pN < 1 || pN > 16) {
    return false;
  }

  const expected = Buffer.from(hash, 'base64url');
  if (expected.length === 0) return false;
  const actual = await derive(
    password,
    Buffer.from(salt, 'base64url'),
    costN,
    rN,
    pN,
    expected.length,
  );
  return timingSafeEqual(actual, expected);
}
