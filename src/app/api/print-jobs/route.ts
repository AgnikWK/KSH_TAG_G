import { NextResponse } from 'next/server';
import type { PrintJobConflict, PrintJobCreated } from '@/core/print/types';
import { requireUser } from '@/server/auth/current';
import { resolveCodes } from '@/server/catalog';
import { readJson, route } from '@/server/http';
import { listPrintJobs, savePrintJob } from '@/server/print-jobs';
import { parsePrintRequest, planPrintJob } from '@/server/print-plan';
import { getShopify } from '@/server/shopify';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * OK / Generate (and Test print). The browser sends only codes + quantities (+ what it showed);
 * prices are read from Shopify again here. 409 = something changed, nothing saved.
 */
export const POST = route(async (req) => {
  const user = await requireUser();
  const request = parsePrintRequest(await readJson(req));
  const fresh = await resolveCodes(
    getShopify(),
    request.items.map((i) => i.scanIdentifier),
  );
  const plan = planPrintJob(request, fresh);
  if (!plan.ok) {
    const n = plan.problems.length + new Set(plan.changes.map((c) => c.scanIdentifier)).size;
    return NextResponse.json<PrintJobConflict>(
      {
        error:
          plan.problems.length > 0
            ? `${plan.problems.length} product${plan.problems.length === 1 ? '' : 's'} can no longer be printed.`
            : `Shopify data changed for ${n} product${n === 1 ? '' : 's'} since you added ${n === 1 ? 'it' : 'them'}.`,
        code: 'changed',
        details: { changes: plan.changes, problems: plan.problems, items: plan.items },
      },
      { status: 409 },
    );
  }
  const created = await savePrintJob(user, request.kind, plan.label, plan.items);
  return NextResponse.json<PrintJobCreated>(created, { status: 201 });
});

/** Print history: staff see their own jobs, admins everyone's (filters: user, from, to, code). */
export const GET = route(async (req) => {
  const user = await requireUser();
  const p = new URL(req.url).searchParams;
  const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+05:30`) : undefined);
  const to = date(p.get('to'));
  const result = await listPrintJobs({
    user,
    username: p.get('user') ?? undefined,
    from: date(p.get('from')),
    to: to ? new Date(to.getTime() + 24 * 3600 * 1000) : undefined,
    code: p.get('code')?.trim() || undefined,
    before: p.get('before') ?? undefined,
    take: Number(p.get('take')) || undefined,
  });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
});
