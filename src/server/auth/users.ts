import 'server-only';
import bcrypt from 'bcryptjs';
import type { User } from '@/generated/prisma/client';
import { db } from '../db';
import { authEnv } from '../env';
import { HttpError } from '../http';
import {
  AFTER_SUCCESS,
  afterFailedLogin,
  isLocked,
  lockMinutesLeft,
  normaliseUsername,
  pinProblem,
  usernameProblem,
  type Role,
} from './rules';

const BCRYPT_COST = 11;
/** Compared against when the username does not exist, so a wrong username takes as long as a wrong PIN. */
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hash('no-such-user', BCRYPT_COST));

/** What the browser may know about a user (never the PIN hash). */
export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  disabled: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export function toPublicUser(u: User, now = new Date()): PublicUser {
  return {
    id: u.id.toString(),
    username: u.username,
    displayName: u.displayName,
    role: u.role === 'admin' ? 'admin' : 'staff',
    disabled: u.disabled,
    locked: isLocked(u, now),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

export const hashPin = (pin: string) => bcrypt.hash(pin, BCRYPT_COST);

/**
 * First start: create the first admin from ADMIN_USERNAME / ADMIN_PIN when there is no admin yet.
 * After that the env values are ignored (users are managed on the admin Users page).
 */
export async function ensureFirstAdmin(): Promise<void> {
  const prisma = db();
  if ((await prisma.user.count({ where: { role: 'admin' } })) > 0) return;
  const env = authEnv();
  const username = normaliseUsername(env.ADMIN_USERNAME ?? '');
  const pin = env.ADMIN_PIN ?? '';
  if (!username || !pin) return;
  if (usernameProblem(username) || pinProblem(pin)) {
    console.error('ADMIN_USERNAME / ADMIN_PIN are not valid; first admin not created.');
    return;
  }
  await prisma.user.upsert({
    where: { username },
    create: { username, displayName: 'Admin', pinHash: await hashPin(pin), role: 'admin' },
    update: {},
  });
}

export type LoginResult = { ok: true; user: User } | { ok: false; status: 401 | 403 | 423; message: string; triesLeft?: number };

const WRONG = 'Wrong username or PIN.';

export async function login(usernameText: string, pin: string, now = new Date()): Promise<LoginResult> {
  await ensureFirstAdmin();
  const prisma = db();
  const username = normaliseUsername(usernameText);
  const user = username ? await prisma.user.findUnique({ where: { username } }) : null;

  if (!user) {
    await bcrypt.compare(pin, await getDummyHash());
    return { ok: false, status: 401, message: WRONG };
  }
  if (isLocked(user, now)) {
    const mins = lockMinutesLeft(user, now);
    return { ok: false, status: 423, message: `Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? '' : 's'}.` };
  }

  if (!(await bcrypt.compare(pin, user.pinHash))) {
    const next = afterFailedLogin(user, now);
    await prisma.user.update({
      where: { id: user.id },
      data: { failedAttempts: next.failedAttempts, lockedUntil: next.lockedUntil, updatedAt: now },
    });
    if (next.locked) return { ok: false, status: 423, message: 'Too many wrong PINs. This account is locked for 15 minutes.' };
    return {
      ok: false,
      status: 401,
      message: `${WRONG} ${next.triesLeft} ${next.triesLeft === 1 ? 'try' : 'tries'} left before a 15-minute lock.`,
      triesLeft: next.triesLeft,
    };
  }

  if (user.disabled) return { ok: false, status: 403, message: 'This account is disabled. Ask the admin.' };

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { ...AFTER_SUCCESS, lastLoginAt: now, updatedAt: now },
  });
  return { ok: true, user: updated };
}

// ---- Admin: manage users ----

function parseId(id: string): bigint {
  if (!/^\d{1,18}$/.test(id)) throw new HttpError(404, 'User not found.', 'not_found');
  return BigInt(id);
}

export async function listUsers(): Promise<PublicUser[]> {
  const users = await db().user.findMany({ orderBy: [{ disabled: 'asc' }, { role: 'asc' }, { username: 'asc' }] });
  return users.map((u) => toPublicUser(u));
}

export async function createUser(input: { username: string; displayName: string; pin: string; role: Role }): Promise<PublicUser> {
  const username = normaliseUsername(input.username);
  const problem = usernameProblem(username) ?? pinProblem(input.pin);
  if (problem) throw new HttpError(400, problem, 'invalid');
  const prisma = db();
  if (await prisma.user.findUnique({ where: { username } })) {
    throw new HttpError(409, `The username "${username}" is already taken.`, 'taken');
  }
  const u = await prisma.user.create({
    data: { username, displayName: input.displayName.trim().slice(0, 60), pinHash: await hashPin(input.pin), role: input.role },
  });
  return toPublicUser(u);
}

/** Admin changes to another user. Every change that should sign the user out bumps sessionVersion. */
export async function updateUser(
  actingUserId: bigint,
  id: string,
  change: { disabled?: boolean; role?: Role; pin?: string; displayName?: string; unlock?: boolean },
): Promise<PublicUser> {
  const prisma = db();
  const userId = parseId(id);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, 'User not found.', 'not_found');

  const self = userId === actingUserId;
  if (self && (change.disabled === true || change.role === 'staff')) {
    throw new HttpError(400, 'You cannot disable yourself or remove your own admin rights.', 'self');
  }
  const losesAdmin = user.role === 'admin' && !user.disabled && (change.disabled === true || change.role === 'staff');
  if (losesAdmin && (await prisma.user.count({ where: { role: 'admin', disabled: false } })) <= 1) {
    throw new HttpError(400, 'Keep at least one active admin.', 'last_admin');
  }
  if (change.pin !== undefined) {
    const problem = pinProblem(change.pin);
    if (problem) throw new HttpError(400, problem, 'invalid');
  }

  const signOut =
    change.disabled === true || change.pin !== undefined || (change.role !== undefined && change.role !== user.role);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(change.disabled !== undefined ? { disabled: change.disabled } : {}),
      ...(change.role !== undefined ? { role: change.role } : {}),
      ...(change.displayName !== undefined ? { displayName: change.displayName.trim().slice(0, 60) } : {}),
      ...(change.pin !== undefined ? { pinHash: await hashPin(change.pin), ...AFTER_SUCCESS } : {}),
      ...(change.unlock ? AFTER_SUCCESS : {}),
      ...(signOut ? { sessionVersion: { increment: 1 } } : {}),
      updatedAt: new Date(),
    },
  });
  return toPublicUser(updated);
}
