'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileText, Inbox, Loader2, Search, X } from 'lucide-react';
import { AppHeader } from '@/components/layout/AppHeader';
import type { NavUser } from '@/components/layout/MainNav';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toaster';
import type { PrintJobDetail, PrintJobSummary } from '@/core/print/types';
import { isDefaultLabel, labelName } from '@/core/tags';
import { downloadFile } from '@/lib/browser/download';
import { cn } from '@/lib/utils/cn';

const when = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

const inputCls =
  'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20';

interface Filters {
  user: string;
  code: string;
  from: string;
  to: string;
}

const EMPTY: Filters = { user: '', code: '', from: '', to: '' };

async function fetchJobs(f: Filters, before?: string): Promise<{ jobs: PrintJobSummary[]; nextBefore: string | null }> {
  const p = new URLSearchParams();
  if (f.user) p.set('user', f.user);
  if (f.code) p.set('code', f.code);
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  if (before) p.set('before', before);
  const res = await fetch(`/api/print-jobs?${p}`, { cache: 'no-store' });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}

function omit<T>(o: Record<string, T>, key: string): Record<string, T> {
  const copy = { ...o };
  delete copy[key];
  return copy;
}

export function PrintHistory({ user }: { user: NavUser }) {
  const { toast } = useToast();
  const admin = user.role === 'admin';
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [jobs, setJobs] = useState<PrintJobSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, PrintJobDetail | 'loading'>>({});

  /** Fetch a page and show it. Callers set `loading` first; state changes only after the request. */
  const load = useCallback(
    (f: Filters, before?: string, alive: () => boolean = () => true) =>
      fetchJobs(f, before).then(
        (page) => {
          if (!alive()) return;
          setJobs((js) => (before ? [...js, ...page.jobs] : page.jobs));
          setNext(page.nextBefore);
          setError(null);
          setLoading(false);
        },
        (e: unknown) => {
          if (!alive()) return;
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        },
      ),
    [],
  );

  useEffect(() => {
    let alive = true;
    void load(filters, undefined, () => alive);
    return () => {
      alive = false;
    };
  }, [filters, load]);

  const toggle = async (id: string) => {
    if (open[id]) {
      setOpen((o) => omit(o, id));
      return;
    }
    setOpen((o) => ({ ...o, [id]: 'loading' }));
    try {
      const res = await fetch(`/api/print-jobs/${id}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
      setOpen((o) => ({ ...o, [id]: body }));
    } catch (e) {
      setOpen((o) => omit(o, id));
      toast({ tone: 'error', title: 'Could not open the job', description: e instanceof Error ? e.message : String(e) });
    }
  };

  const download = async (id: string, what: 'pdf' | 'csv') => {
    try {
      const res = await fetch(`/api/print-jobs/${id}/${what}`, { cache: 'no-store' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `ksh-job-${id}.${what}`;
      downloadFile(new Uint8Array(await res.arrayBuffer()), name, what === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8');
    } catch (e) {
      toast({ tone: 'error', title: 'Download failed', description: e instanceof Error ? e.message : String(e) });
    }
  };

  const filtered = filters.user || filters.code || filters.from || filters.to;

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Print history</h1>
            <p className="mt-1 text-sm text-slate-500">
              {admin ? 'Every print job by everyone.' : 'Your print jobs.'} The PDF and CSV can be downloaded again, identical to
              the first time.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setOpen({});
            setLoading(true);
            setFilters({ ...draft, user: draft.user.trim(), code: draft.code.trim() });
          }}
          className="mt-5 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          {admin && (
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              User
              <input
                className={cn(inputCls, 'w-36')}
                value={draft.user}
                onChange={(e) => setDraft({ ...draft, user: e.target.value })}
                placeholder="username"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Code
            <input
              className={cn(inputCls, 'w-56 font-mono')}
              value={draft.code}
              onChange={(e) => setDraft({ ...draft, code: e.target.value })}
              placeholder="e.g. bt539cfe"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            From
            <input
              type="date"
              className={inputCls}
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            To
            <input
              type="date"
              className={inputCls}
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
          <Button type="submit" variant="primary" icon={<Search className="size-4" />}>
            Filter
          </Button>
          {filtered && (
            <Button
              variant="ghost"
              icon={<X className="size-4" />}
              onClick={() => {
                setDraft(EMPTY);
                setLoading(true);
                setFilters(EMPTY);
              }}
            >
              Reset
            </Button>
          )}
        </form>

        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="w-8 px-3 py-2.5" />
                  <th className="px-3 py-2.5 font-medium">Job</th>
                  <th className="px-3 py-2.5 font-medium">When</th>
                  {admin && <th className="px-3 py-2.5 font-medium">By</th>}
                  <th className="px-3 py-2.5 text-right font-medium">Products</th>
                  <th className="px-3 py-2.5 text-right font-medium">Labels</th>
                  <th className="hidden px-3 py-2.5 font-medium md:table-cell">Label</th>
                  <th className="px-3 py-2.5 text-right font-medium">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((j) => {
                  const detail = open[j.id];
                  return (
                    <Fragment key={j.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => void toggle(j.id)}
                            aria-expanded={!!detail}
                            aria-label={`Show products of job ${j.id}`}
                            className="flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                          >
                            {detail === 'loading' ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : detail ? (
                              <ChevronDown className="size-4" />
                            ) : (
                              <ChevronRight className="size-4" />
                            )}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="font-semibold text-slate-900 tabular-nums">#{j.id}</span>{' '}
                          {j.kind === 'test' ? <Badge tone="info">Test</Badge> : <Badge tone="success">Print</Badge>}
                          <p className="mt-0.5 max-w-xs truncate font-mono text-xs text-slate-500" title={j.codes.join(', ')}>
                            {j.codes.slice(0, 3).join(', ')}
                            {j.codes.length > 3 && ` +${j.codes.length - 3}`}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{when(j.createdAt)}</td>
                        {admin && <td className="px-3 py-2.5 text-slate-700">{j.user.displayName || j.user.username}</td>}
                        <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">{j.itemCount}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                          {j.labelCount.toLocaleString('en-IN')}
                        </td>
                        <td className="hidden px-3 py-2.5 text-slate-600 md:table-cell">
                          {labelName(j.label)}
                          {!isDefaultLabel(j.label) && j.label.orientation === 'vertical' ? ' · vertical' : ''}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => void download(j.id, 'pdf')}>
                              PDF
                            </Button>
                            <Button size="sm" icon={<FileText className="size-3.5" />} onClick={() => void download(j.id, 'csv')}>
                              CSV
                            </Button>
                          </div>
                        </td>
                      </tr>
                      {detail && detail !== 'loading' && (
                        <tr className="bg-slate-50/60">
                          <td />
                          <td colSpan={admin ? 7 : 6} className="px-3 pt-1 pb-4">
                            <table className="w-full text-xs">
                              <thead className="text-left text-slate-500">
                                <tr>
                                  <th className="py-1.5 pr-3 font-medium">Code</th>
                                  <th className="py-1.5 pr-3 font-medium">Name</th>
                                  <th className="py-1.5 pr-3 font-medium">Colour / size</th>
                                  <th className="py-1.5 pr-3 text-right font-medium">MRP</th>
                                  <th className="py-1.5 pr-3 text-right font-medium">Our price</th>
                                  <th className="py-1.5 text-right font-medium">Qty</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200/70">
                                {detail.items.map((it) => (
                                  <tr key={it.position}>
                                    <td className="py-1.5 pr-3 font-mono text-slate-800">{it.scanIdentifier}</td>
                                    <td className="py-1.5 pr-3 text-slate-800">{it.productName}</td>
                                    <td className="py-1.5 pr-3 text-slate-600">
                                      {[it.color, it.size].filter(Boolean).join(' · ') || '—'}
                                    </td>
                                    <td className="py-1.5 pr-3 text-right text-slate-600 tabular-nums">₹{it.mrp}</td>
                                    <td className="py-1.5 pr-3 text-right text-slate-800 tabular-nums">
                                      ₹{Math.floor(it.ourPrice + 0.5)}
                                    </td>
                                    <td className="py-1.5 text-right font-semibold text-slate-900 tabular-nums">{it.quantity}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!loading && jobs.length === 0 && !error && (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center text-sm text-slate-500">
              <Inbox className="size-8 text-slate-300" aria-hidden />
              {filtered ? 'No print jobs match these filters.' : 'No print jobs yet. They appear here after OK / Generate.'}
            </div>
          )}
          {error && <p className="px-6 py-6 text-center text-sm text-rose-700">{error}</p>}
          {(loading || next) && (
            <div className="flex justify-center border-t border-slate-100 p-3">
              {loading ? (
                <Loader2 className="size-5 animate-spin text-slate-400" aria-label="Loading" />
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    setLoading(true);
                    void load(filters, next ?? undefined);
                  }}
                >
                  Load more
                </Button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
