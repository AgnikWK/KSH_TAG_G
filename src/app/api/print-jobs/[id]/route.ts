import { NextResponse } from 'next/server';
import { requireUser } from '@/server/auth/current';
import { route } from '@/server/http';
import { getPrintJob } from '@/server/print-jobs';

export const dynamic = 'force-dynamic';

export const GET = route<RouteContext<'/api/print-jobs/[id]'>>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json(await getPrintJob(id, user), { headers: { 'Cache-Control': 'no-store' } });
});
