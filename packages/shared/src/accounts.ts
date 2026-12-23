import { z } from 'zod';

export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// Trimmed and lower-cased here, so "Ana@Example.com " and "ana@example.com" are one account.
const email = z
  .string('Enter your email address')
  .trim()
  .toLowerCase()
  .max(254, 'That email address is too long')
  .pipe(z.email('Enter a valid email address'));

/** POST /api/auth/register */
export const RegisterSchema = z.object({
  email,
  password: z
    .string('Enter a password')
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH, `Keep this under ${MAX_PASSWORD_LENGTH} characters`),
});

/** POST /api/auth/login. No length rule here: a wrong password is simply wrong. */
export const LoginSchema = z.object({
  email,
  password: z
    .string('Enter your password')
    .min(1, 'Enter your password')
    .max(MAX_PASSWORD_LENGTH, 'The email or password is not correct'),
});

export type Credentials = z.infer<typeof RegisterSchema>;

export interface AccountUser {
  id: string;
  email: string;
}

/** GET /api/auth/session: who is signed in, if anyone. */
export interface SessionResponse {
  user: AccountUser | null;
}

/** POST /api/auth/register and POST /api/auth/login */
export interface AuthResponse {
  user: AccountUser;
}
