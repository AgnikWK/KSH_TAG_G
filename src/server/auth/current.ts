import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from '../db';
import { authEnv } from '../env';
import { HttpError } from '../http';
import type { Role } from './rules';
import { SESSION_COOKIE, sessionCookieOptions, signSession, verifySession } from './session';

export interface SessionUser {
  id: bigint;
  username: string;
  displayName: string;
  role: Role;
}

/**
 * The signed-in user, checked against the database (still exists, not disabled, same session version).
 * Cached per request. `null` when not signed in.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const claims = await verifySession(jar.get(SESSION_COOKIE)?.value, authEnv().SESSION_SECRET);
  if (!claims) return null;
  const user = await db().user.findUnique({ where: { id: BigInt(claims.userId) } });
  if (!user || user.disabled || user.sessionVersion !== claims.version) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role === 'admin' ? 'admin' : 'staff',
  };
});

/** For route handlers: the user, or a 401 / 403 error. */
export async function requireUser(role?: Role): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, 'Please sign in again.', 'unauthenticated');
  if (role === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Only admins can do this.', 'forbidden');
  return user;
}

export async function startSession(user: { id: bigint; role: string; sessionVersion: number }): Promise<void> {
  const token = await signSession(
    { userId: user.id.toString(), role: user.role === 'admin' ? 'admin' : 'staff', version: user.sessionVersion },
    authEnv().SESSION_SECRET,
  );
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(process.env.NODE_ENV === 'production'));
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
