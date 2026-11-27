import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/server/auth/current';
import { createUser, listUsers } from '@/server/auth/users';
import { HttpError, readJson, route } from '@/server/http';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  await requireUser('admin');
  return NextResponse.json({ users: await listUsers() }, { headers: { 'Cache-Control': 'no-store' } });
});

const createBody = z.object({
  username: z.string().max(64),
  displayName: z.string().max(60).default(''),
  pin: z.string().max(16),
  role: z.enum(['admin', 'staff']),
});

export const POST = route(async (req) => {
  await requireUser('admin');
  const parsed = createBody.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, 'Fill in username, PIN and role.', 'invalid');
  return NextResponse.json({ user: await createUser(parsed.data) }, { status: 201 });
});
