import { requireUser } from '@/server/auth/current';
import { route } from '@/server/http';
import { printJobPdf } from '@/server/print-jobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** The print PDF of a saved job, rendered from its snapshot with the Phase 1 renderer. */
export const GET = route<RouteContext<'/api/print-jobs/[id]/pdf'>>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { bytes, fileName } = await printJobPdf(id, user);
  return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
