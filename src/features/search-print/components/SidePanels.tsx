'use client';
import { CircleAlert, Download, FileText, ImageOff, Info, Printer, ScanLine, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { PrintJobCreated, PrintKind } from '@/core/print/types';
import { MAX_JOB_LABELS } from '@/core/print/types';
import type { DrawOp, TagGeometry } from '@/core/tags';
import { TagPreview } from '@/features/tag-studio/components/TagPreview';
import type { DerivedEntry, ListSummary } from '../state/list-reducer';
import { rupees } from './format';

const MAX_PREVIEW_PX = 360;

export function ItemPreview({
  d,
  ops,
  warnings,
  geometry,
  fontsReady,
}: {
  d: DerivedEntry | null;
  ops: DrawOp[] | null;
  warnings: string[];
  geometry: TagGeometry;
  fontsReady: boolean;
}) {
  const { w, h } = geometry;
  const frameStyle = h > w ? { maxWidth: `${Math.round((MAX_PREVIEW_PX * w) / h)}px` } : undefined;
  const item = d?.entry.item;
  return (
    <section aria-labelledby="sp-preview" className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
        <h2 id="sp-preview" className="text-sm font-semibold text-slate-900">
          Tag preview
        </h2>
        {item && <span className="truncate font-mono text-xs text-slate-500">{item.scanIdentifier}</span>}
      </div>
      <div className="p-4">
        <div
          className="mx-auto overflow-hidden rounded-md bg-white shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.08)]"
          style={frameStyle}
        >
          {ops ? (
            <TagPreview ops={ops} width={w} height={h} />
          ) : (
            <div
              className="flex flex-col items-center justify-center gap-2 bg-slate-50 p-4 text-center text-sm text-slate-500"
              style={{ aspectRatio: `${w} / ${h}` }}
            >
              {d && (d.status === 'blocked' || d.status === 'error') ? (
                <>
                  <CircleAlert className="size-6 text-rose-500" aria-hidden />
                  <span className="text-rose-700">Not printable: {d.reasons.join(', ')}</span>
                </>
              ) : (
                <>
                  <ImageOff className="size-6" aria-hidden />
                  {!fontsReady ? 'Loading fonts…' : 'Scan a product to see its tag here.'}
                </>
              )}
            </div>
          )}
        </div>
        {item && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-slate-500">Shopify</dt>
            <dd className="truncate text-slate-800" title={item.productTitle}>
              {item.productTitle}
            </dd>
            <dt className="text-slate-500">Type</dt>
            <dd className="text-slate-800">
              {item.family === 'old'
                ? `Old Wishkaro style · ${item.skus.length} size${item.skus.length === 1 ? '' : 's'}`
                : item.family === 'new'
                  ? 'New KSH Surplus'
                  : 'Unknown'}
            </dd>
            <dt className="text-slate-500">Prices</dt>
            <dd className="text-slate-800">
              KSH price list: {rupees(item.ourPrice)} · MRP {rupees(item.mrp)}
            </dd>
            <dt className="text-slate-500">KSH stock</dt>
            <dd className="text-slate-800">{item.stock ?? '—'} (information only)</dd>
          </dl>
        )}
        {d?.status === 'blocked' && item?.blocked.includes('No MRP') && (
          <p className="mt-3 flex gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            The MRP (compare-at price) is missing in the KSH price list. Add it in Shopify, or use “Download list as CSV”, type
            the MRP and print it from Upload CSV.
          </p>
        )}
        {warnings.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            {warnings.map((w) => (
              <li key={w} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {w}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function GeneratePanel({
  summary,
  labelText,
  busy,
  lastJob,
  onGenerate,
  onDownload,
}: {
  summary: ListSummary;
  labelText: string;
  busy: PrintKind | null;
  lastJob: PrintJobCreated | null;
  onGenerate: (kind: PrintKind) => void;
  onDownload: (job: PrintJobCreated, what: 'pdf' | 'csv') => void;
}) {
  const hint = summary.tooMany
    ? `At most ${MAX_JOB_LABELS.toLocaleString('en-IN')} labels per job. Split the list.`
    : summary.missingQty > 0
      ? `Type the quantity for ${summary.missingQty} product${summary.missingQty === 1 ? '' : 's'}.`
      : summary.ready === 0
        ? 'Scan or search a product to start.'
        : null;
  return (
    <section aria-labelledby="sp-generate" className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <h2 id="sp-generate" className="text-sm font-semibold text-slate-900">
        Print
      </h2>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <dt className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">Products</dt>
          <dd className="text-lg font-semibold text-slate-900 tabular-nums">{summary.ready}</dd>
        </div>
        <div className="rounded-lg bg-emerald-50 px-2 py-2">
          <dt className="text-[11px] font-medium tracking-wide text-emerald-700 uppercase">Labels</dt>
          <dd className="text-lg font-semibold text-emerald-800 tabular-nums">{summary.labels.toLocaleString('en-IN')}</dd>
        </div>
        <div className={summary.blocked ? 'rounded-lg bg-rose-50 px-2 py-2' : 'rounded-lg bg-slate-50 px-2 py-2'}>
          <dt
            className={
              summary.blocked
                ? 'text-[11px] font-medium tracking-wide text-rose-700 uppercase'
                : 'text-[11px] font-medium tracking-wide text-slate-500 uppercase'
            }
          >
            Blocked
          </dt>
          <dd
            className={
              summary.blocked
                ? 'text-lg font-semibold text-rose-700 tabular-nums'
                : 'text-lg font-semibold text-slate-400 tabular-nums'
            }
          >
            {summary.blocked}
          </dd>
        </div>
      </dl>

      <Button
        variant="primary"
        size="lg"
        className="mt-4 w-full"
        icon={<Printer className="size-4" />}
        disabled={!summary.canGenerate || busy !== null}
        loading={busy === 'print'}
        onClick={() => onGenerate('print')}
      >
        OK / Generate
        {summary.canGenerate ? ` · ${summary.labels.toLocaleString('en-IN')} label${summary.labels === 1 ? '' : 's'}` : ''}
      </Button>
      <p className="mt-2 min-h-4 text-center text-xs text-slate-500">
        {hint ?? `Downloads the print PDF and the CSV for ${labelText} labels.`}
      </p>
      <Button
        className="mt-2 w-full"
        icon={<ScanLine className="size-4" />}
        disabled={!summary.canTest || busy !== null}
        loading={busy === 'test'}
        onClick={() => onGenerate('test')}
      >
        Test print (1 each)
      </Button>
      {summary.blocked > 0 && (
        <p className="mt-3 text-xs text-rose-700">
          {summary.blocked} blocked product{summary.blocked === 1 ? ' is' : 's are'} not printed.
        </p>
      )}

      {lastJob && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
          <p className="flex items-center gap-2 text-xs text-emerald-900">
            <Badge tone="success">Saved</Badge>
            {lastJob.kind === 'test' ? 'Test print' : 'Print job'} #{lastJob.jobId} · {lastJob.labelCount} label
            {lastJob.labelCount === 1 ? '' : 's'}
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => onDownload(lastJob, 'pdf')}>
              PDF again
            </Button>
            {lastJob.kind === 'print' && (
              <Button size="sm" icon={<FileText className="size-3.5" />} onClick={() => onDownload(lastJob, 'csv')}>
                CSV again
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
