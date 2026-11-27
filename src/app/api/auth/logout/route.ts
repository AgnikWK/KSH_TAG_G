import { NextResponse } from 'next/server';
import { endSession } from '@/server/auth/current';
import { route } from '@/server/http';

export const POST = route(async () => {
  await endSession();
  return NextResponse.json({ ok: true });
});
