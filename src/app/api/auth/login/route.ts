import { NextResponse } from 'next/server';
import { z } from 'zod';
import { startSession } from '@/server/auth/current';
import { login, toPublicUser } from '@/server/auth/users';
import { HttpError, jsonError, readJson, route } from '@/server/http';

const body = z.object({ username: z.string().max(64), pin: z.string().max(16) });

export const POST = route(async (req) => {
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, 'Enter your username and PIN.', 'invalid');
  const result = await login(parsed.data.username, parsed.data.pin);
  if (!result.ok) return jsonError(result.status, result.message, result.status === 423 ? 'locked' : 'login_failed');
  await startSession(result.user);
  return NextResponse.json({ user: toPublicUser(result.user) });
});
