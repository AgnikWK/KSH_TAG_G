'use client';
import Link from 'next/link';
import {
  CloudOff,
  FileDown,
  FlaskConical,
  History,
  Keyboard,
  RotateCcw,
  ScanBarcode,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { AppHeader } from '@/components/layout/AppHeader';
import type { NavUser } from '@/components/layout/MainNav';
import { Button } from '@/components/ui/Button';
import { labelName } from '@/core/tags';
import { LabelPicker } from '@/features/tag-studio/components/LabelPicker';
import { PrintGuide } from '@/features/tag-studio/components/PrintGuide';
import { useSearchPrint } from '../hooks/useSearchPrint';
import { ConflictDialog } from './ConflictDialog';
import { ItemsTable } from './ItemsTable';
import { SearchBar } from './SearchBar';
import { GeneratePanel, ItemPreview } from './SidePanels';

/**
 * Search & print: scan / search → list with Quantity → OK / Generate. Same two-pane layout as
 * Upload CSV: the list on the left, label size + preview + print on the right.
 */
export function SearchPrint({ user, mockShopify }: { user: NavUser; mockShopify: boolean }) {
  const sp = useSearchPrint();
  const { state, derived, summary } = sp;
  const hasItems = state.entries.length > 0;
  const tooLong = derived.filter((d) => d.status === 'error').length;

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <AppHeader
        user={user}
        actions={
          <Button
            variant="ghost"
            icon={<FileDown className="size-4" />}
            disabled={!hasItems}
            onClick={sp.downloadListCsv}
            title="Download the list as a CSV for Upload CSV (works without Shopify; you can edit it in Excel first)"
          >
            <span className="sr-only lg:not-sr-only">List as CSV</span>
          </Button>
        }
      />

      {sp.problem && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-6"
        >
          <CloudOff className="size-4 shrink-0" aria-hidden />
          <span>
            <strong className="font-semibold">
              {sp.problem.kind === 'shopify'
                ? 'Shopify is not reachable.'
                : sp.problem.kind === 'database'
                  ? 'The database is not reachable.'
                  : 'The server is not reachable.'}
            </strong>{' '}
            {sp.problem.message} You can keep printing with Upload CSV.
          </span>
          <div className="ml-auto flex gap-2">
            {hasItems && (
              <Button size="sm" icon={<FileDown className="size-3.5" />} onClick={sp.downloadListCsv}>
                List as CSV
              </Button>
            )}
            <Link
              href="/upload"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-2.5 text-sm font-medium text-white hover:bg-amber-700"
            >
              <Upload className="size-3.5" aria-hidden /> Upload CSV
            </Link>
          </div>
        </div>
      )}
      {mockShopify && (
        <div className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900 sm:px-6">
          <FlaskConical className="size-4" aria-hidden />
          Demo data: the server runs with <code className="rounded bg-sky-100 px-1 text-xs">USE_MOCK_SHOPIFY=true</code>, not the
          live store.
        </div>
      )}
      {sp.fontError && (
        <div role="alert" className="flex items-center gap-3 border-b border-rose-200 bg-rose-50 px-6 py-2 text-sm text-rose-800">
          <TriangleAlert className="size-4" aria-hidden />
          Fonts could not be loaded ({sp.fontError}). The preview needs them.
          <Button size="sm" onClick={sp.retryFonts}>
            Retry
          </Button>
        </div>
      )}

      <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <main className="flex min-w-0 flex-col bg-slate-50 lg:min-h-0">
          <div className="border-b border-slate-200 bg-slate-50 px-4 pt-4 pb-3 sm:px-6">
            <SearchBar
              search={sp.search}
              inList={(key) => state.entries.some((e) => e.item.key.toLowerCase() === key.toLowerCase())}
              onSearch={sp.runSearch}
              onSuggest={sp.suggest}
              onPick={sp.pickResult}
              onClose={sp.closeResults}
            />
            {hasItems && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-semibold text-slate-900">
                  {state.entries.length} product{state.entries.length === 1 ? '' : 's'}
                </span>
                <span className="text-slate-500">
                  {summary.labels.toLocaleString('en-IN')} label{summary.labels === 1 ? '' : 's'}
                  {summary.missingQty > 0 && ` · ${summary.missingQty} without quantity`}
                  {summary.blocked > 0 && ` · ${summary.blocked} blocked`}
                </span>
                {sp.restored > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs text-sky-800 ring-1 ring-sky-200">
                    <RotateCcw className="size-3" aria-hidden /> Restored from last time; prices are checked again at Generate
                  </span>
                )}
                <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-3.5" />} onClick={sp.clear}>
                  Clear list
                </Button>
              </div>
            )}
          </div>

          {hasItems ? (
            <div className="overflow-auto bg-white lg:min-h-0 lg:flex-1">
              <ItemsTable
                rows={derived}
                selectedKey={state.selectedKey}
                flashKey={state.flashKey}
                onSelect={sp.select}
                onQuantity={sp.setQuantity}
                onRemove={sp.remove}
              />
            </div>
          ) : (
            <EmptyList />
          )}
        </main>

        <aside
          aria-label="Label, preview and print"
          className="border-t border-slate-200 bg-slate-100/60 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l"
        >
          <div className="space-y-4 p-4 sm:p-5">
            <GeneratePanel
              summary={summary}
              labelText={labelName(sp.label)}
              busy={sp.busy}
              lastJob={sp.lastJob}
              onGenerate={(k) => void sp.generate(k)}
              onDownload={(job, what) => void sp.downloadJob(job, what)}
            />
            <ItemPreview
              d={sp.selected}
              ops={sp.preview?.ops ?? null}
              warnings={sp.preview?.warnings ?? []}
              geometry={sp.geometry}
              fontsReady={sp.fontsReady}
            />
            <LabelPicker label={sp.label} geometry={sp.geometry} tooLong={tooLong} onChange={sp.setLabel} />
            <PrintGuide label={sp.label} flow="search" />
            <Link
              href="/history"
              className="flex items-center gap-2 px-1 text-sm font-medium text-slate-600 hover:text-emerald-700"
            >
              <History className="size-4" aria-hidden /> Print history
            </Link>
          </div>
        </aside>
      </div>

      {sp.conflict && <ConflictDialog details={sp.conflict} onAccept={sp.acceptConflict} onCancel={sp.dismissConflict} />}
    </div>
  );
}

function EmptyList() {
  return (
    <div className="flex flex-1 items-start justify-center px-4 py-10 sm:px-6 lg:min-h-0 lg:overflow-y-auto">
      <div className="w-full max-w-xl text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200">
          <ScanBarcode className="size-7" aria-hidden />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Scan the first product</h1>
        <p className="mt-1 text-sm text-slate-600">
          Name, colour, size range and prices come from Shopify. You only type how many tags.
        </p>
        <ol className="mt-6 grid gap-3 text-left sm:grid-cols-3">
          {[
            ['1', 'Scan or search', 'Scanner (QR or barcode), SKU, or words from the name.'],
            ['2', 'Type the quantity', 'Enter jumps back to the scanner for the next product.'],
            ['3', 'OK / Generate', 'Print PDF + CSV download; saved in History.'],
          ].map(([n, t, d]) => (
            <li key={n} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="flex size-6 items-center justify-center rounded-full bg-emerald-700 text-xs font-semibold text-white">
                {n}
              </span>
              <p className="mt-2 text-sm font-semibold text-slate-900">{t}</p>
              <p className="mt-0.5 text-xs text-slate-500">{d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Keyboard className="size-3.5" aria-hidden /> Try{' '}
          <code className="rounded bg-white px-1 ring-1 ring-slate-200">bt539cfe</code> or{' '}
          <code className="rounded bg-white px-1 ring-1 ring-slate-200">men shirt</code>
        </p>
        <p className="mt-4 text-sm text-slate-600">
          Have a CSV or Excel file instead?{' '}
          <Link href="/upload" className="font-medium text-emerald-700 hover:text-emerald-800">
            Upload CSV
          </Link>
        </p>
      </div>
    </div>
  );
}
