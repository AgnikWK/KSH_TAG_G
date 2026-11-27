import { requireUser } from '@/server/auth/current';
import { route } from '@/server/http';
import { printJobCsv } from '@/server/print-jobs';

export const dynamic = 'force-dynamic';

/** The expanded CSV (one row per label) of a saved job; byte-identical to the Phase 1 export. */
export const GET = route<RouteContext<'/api/print-jobs/[id]/csv'>>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { text, fileName } = await printJobCsv(id, user);
  return new Response(text, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
