import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/current';
import { route } from '@/server/http';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const u = await requireUser();
  return NextResponse.json({ user: { id: u.id.toString(), username: u.username, displayName: u.displayName, role: u.role } });
});
