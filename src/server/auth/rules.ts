/**
 * Login rules, pure and unit-tested: username / PIN format and the lockout
 * (5 wrong PINs in a row = locked for 15 minutes).
 */

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
export const PIN_MIN = 4;
export const PIN_MAX = 8;

export type Role = 'admin' | 'staff';
export const ROLES: readonly Role[] = ['admin', 'staff'];

/** Usernames are stored lower-case: `KSHtag` and `kshtag` are the same person. */
export function normaliseUsername(text: string): string {
  return text.trim().toLowerCase();
}

export function usernameProblem(username: string): string | null {
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return 'Username: 3–32 letters, digits, dot, dash or underscore';
  return null;
}

/** PINs are digits only and kept as text, so leading zeros count ("00221" ≠ "221"). */
export function pinProblem(pin: string): string | null {
  if (!/^\d+$/.test(pin)) return 'PIN: digits only';
  if (pin.length < PIN_MIN || pin.length > PIN_MAX) return `PIN: ${PIN_MIN}–${PIN_MAX} digits`;
  return null;
}

export interface LockState {
  failedAttempts: number;
  lockedUntil: Date | null;
}

export function isLocked(state: LockState, now: Date): boolean {
  return state.lockedUntil !== null && state.lockedUntil.getTime() > now.getTime();
}

/** Minutes left on a lock (rounded up), 0 when not locked. */
export function lockMinutesLeft(state: LockState, now: Date): number {
  return isLocked(state, now) ? Math.ceil(((state.lockedUntil as Date).getTime() - now.getTime()) / 60_000) : 0;
}

/** After a wrong PIN. A lock that has run out starts a fresh count. */
export function afterFailedLogin(state: LockState, now: Date): LockState & { locked: boolean; triesLeft: number } {
  const expired = state.lockedUntil !== null && state.lockedUntil.getTime() <= now.getTime();
  const failed = (expired ? 0 : state.failedAttempts) + 1;
  if (failed >= MAX_FAILED_ATTEMPTS) {
    return {
      failedAttempts: failed,
      lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000),
      locked: true,
      triesLeft: 0,
    };
  }
  return { failedAttempts: failed, lockedUntil: null, locked: false, triesLeft: MAX_FAILED_ATTEMPTS - failed };
}

export const AFTER_SUCCESS: LockState = { failedAttempts: 0, lockedUntil: null };
