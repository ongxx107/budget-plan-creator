import type { CookieOptions, Request, Response } from 'express';

export const SESSION_COOKIE = 'bpc_session';

// 32 random bytes in base64url. Anything else is not ours and never reaches the database.
const TOKEN = /^[\w-]{43}$/;

export function readSessionToken(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1 || part.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    return TOKEN.test(value) ? value : null;
  }
  return null;
}

/**
 * HttpOnly keeps the token away from scripts. SameSite=Lax keeps browsers from sending it
 * with requests other sites make, which is the CSRF protection for this API. Secure is set
 * whenever the request arrived over HTTPS, so the cookie also works on http://localhost.
 */
function options(req: Request): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' };
}

export function setSessionCookie(req: Request, res: Response, token: string, expires: Date): void {
  res.cookie(SESSION_COOKIE, token, { ...options(req), expires });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, options(req));
}
