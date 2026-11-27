/**
 * Signed session cookie: an HS256 JWT (jose) with the user id, role and session version.
 * httpOnly + SameSite=Lax (+ Secure in production), 12 hours. The user is re-checked in the database
 * on every request (disabled / PIN reset → the version changes → old cookies stop working).
 */
import { SignJWT, jwtVerify } from 'jose';
import type { Role } from './rules';

export const SESSION_COOKIE = 'ksh_session';
export const SESSION_HOURS = 12;

export interface SessionClaims {
  userId: string;
  role: Role;
  version: number;
}

const key = (secret: string) => new TextEncoder().encode(secret);

export async function signSession(claims: SessionClaims, secret: string, now = new Date()): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({ role: claims.role, v: claims.version })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_HOURS * 3600)
    .setIssuer('ksh-tag-studio')
    .sign(key(secret));
}

/** `null` for a missing, tampered or expired cookie. */
export async function verifySession(token: string | undefined, secret: string, now = new Date()): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ['HS256'],
      issuer: 'ksh-tag-studio',
      currentDate: now,
    });
    const role = payload.role;
    if (typeof payload.sub !== 'string' || (role !== 'admin' && role !== 'staff') || typeof payload.v !== 'number') return null;
    return { userId: payload.sub, role, version: payload.v };
  } catch {
    return null;
  }
}

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  };
}
