/**
 * Generate-time checks (pure, unit-tested): the request is compared with what Shopify says *now*.
 * Any change in name / colour / size / price / MRP, or an item that can no longer be printed,
 * stops the job before anything is saved, so a tag is never printed with a price staff did not see.
 */
import { z } from 'zod';
import { MAX_JOB_ITEMS, MAX_JOB_LABELS, type ItemChange, type PrintJobRequest, type ShownValues } from '@/core/print/types';
import { isPrintable, rupeesText, toRawRow, type ResolvedItem } from '@/core/shopify';
import { parseLabel, validateRow, validationFor, type LabelSpec, type ValidatedRow } from '@/core/tags';
import { HttpError } from './http';

const shownSchema = z.object({
  productName: z.string().max(500),
  color: z.string().max(200),
  size: z.string().max(100),
  ourPrice: z.number().positive().nullable(),
  mrp: z.number().positive().nullable(),
});

const requestSchema = z.object({
  kind: z.enum(['print', 'test']),
  label: z.unknown(),
  items: z
    .array(
      z.object({
        scanIdentifier: z.string().trim().min(1).max(64),
        quantity: z.number().int().min(1).max(999),
        shown: shownSchema,
      }),
    )
    .min(1, 'Add at least one product.')
    .max(MAX_JOB_ITEMS, `At most ${MAX_JOB_ITEMS} products per print job.`),
});

/** Parse and check the request body (quantities 1–999, label, label total). */
export function parsePrintRequest(body: unknown): PrintJobRequest {
  const r = requestSchema.safeParse(body);
  if (!r.success) {
    const issue = r.error.issues[0];
    const msg = issue.path.includes('quantity') ? 'Every quantity must be a whole number from 1 to 999.' : issue.message;
    throw new HttpError(400, msg, 'invalid');
  }
  const label = parseLabel(r.data.label);
  if (!label) throw new HttpError(400, 'Unknown label size.', 'invalid');
  const codes = r.data.items.map((i) => i.scanIdentifier.toLowerCase());
  if (new Set(codes).size !== codes.length) throw new HttpError(400, 'A product is in the list twice.', 'invalid');
  const items = r.data.kind === 'test' ? r.data.items.map((i) => ({ ...i, quantity: 1 })) : r.data.items;
  const total = items.reduce((a, i) => a + i.quantity, 0);
  if (total > MAX_JOB_LABELS) {
    throw new HttpError(400, `${total} labels is too many for one job (max ${MAX_JOB_LABELS}). Split the list.`, 'too_many');
  }
  return { kind: r.data.kind, label, items };
}

const show = (field: keyof ShownValues, v: string | number | null): string =>
  v === null ? '—' : field === 'ourPrice' || field === 'mrp' ? `₹${rupeesText(Number(v))}` : String(v) || '—';

const sameMoney = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 0.005);

export function diffShown(code: string, shown: ShownValues, item: ResolvedItem): ItemChange[] {
  const out: ItemChange[] = [];
  for (const f of ['productName', 'color', 'size'] as const) {
    if (shown[f] !== item[f]) out.push({ scanIdentifier: code, field: f, before: show(f, shown[f]), after: show(f, item[f]) });
  }
  for (const f of ['ourPrice', 'mrp'] as const) {
    if (!sameMoney(shown[f], item[f]))
      out.push({ scanIdentifier: code, field: f, before: show(f, shown[f]), after: show(f, item[f]) });
  }
  return out;
}

export interface PlannedItem {
  item: ResolvedItem;
  quantity: number;
  row: ValidatedRow;
}

export type PrintPlan =
  | { ok: true; label: LabelSpec; items: PlannedItem[]; labelCount: number }
  | {
      ok: false;
      changes: ItemChange[];
      problems: Array<{ scanIdentifier: string; reasons: string[] }>;
      items: Record<string, ResolvedItem | null>;
    };

export function planPrintJob(req: PrintJobRequest, fresh: Map<string, ResolvedItem | null>): PrintPlan {
  const opts = validationFor(req.label);
  const changes: ItemChange[] = [];
  const problems: Array<{ scanIdentifier: string; reasons: string[] }> = [];
  const items: PlannedItem[] = [];

  req.items.forEach((it, i) => {
    const item = fresh.get(it.scanIdentifier) ?? null;
    if (!item) {
      problems.push({ scanIdentifier: it.scanIdentifier, reasons: ['Not found in Shopify any more'] });
      return;
    }
    changes.push(...diffShown(it.scanIdentifier, it.shown, item));
    if (!isPrintable(item)) {
      problems.push({ scanIdentifier: it.scanIdentifier, reasons: item.blocked });
      return;
    }
    const row = validateRow(toRawRow(item, i + 1, String(it.quantity)), `item-${i + 1}`, opts);
    if (row.status !== 'ready') {
      problems.push({ scanIdentifier: it.scanIdentifier, reasons: row.errors.length ? row.errors : ['Cannot be printed'] });
      return;
    }
    items.push({ item, quantity: it.quantity, row });
  });

  if (changes.length > 0 || problems.length > 0) {
    return {
      ok: false,
      changes,
      problems,
      items: Object.fromEntries(req.items.map((it) => [it.scanIdentifier, fresh.get(it.scanIdentifier) ?? null])),
    };
  }
  return { ok: true, label: req.label, items, labelCount: items.reduce((a, p) => a + p.quantity, 0) };
}
