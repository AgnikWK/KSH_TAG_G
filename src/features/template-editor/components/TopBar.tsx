'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CircleAlert,
  CircleCheck,
  FileSpreadsheet,
  Grid3x3,
  Maximize,
  Printer,
  Redo2,
  ShieldCheck,
  TriangleAlert,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Button } from '@/components/ui/Button';
import { publishIssues, type Issue } from '@/core/templates';
import { TAG_FILE_ACCEPT } from '@/lib/browser/read-tag-file';
import { cn } from '@/lib/utils/cn';
import { useCommands, useEditor, useEditorEnv } from './EditorContext';
import { IconButton } from './inputs';

export interface SampleOption {
  id: string;
  label: string;
}

interface Props {
  saved: 'saved' | 'saving' | 'failed';
  zoom: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
  showGrid: boolean;
  onGrid: () => void;
  samples: SampleOption[];
  sampleId: string;
  onSample: (id: string) => void;
  onOpenFile: (f: File) => void;
  onTestPrint: () => void;
  printing: boolean;
}

export function TopBar(p: Props) {
  const cmd = useCommands();
  const name = useEditor((s) => s.doc.name);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const divider = <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" aria-hidden />;

  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-3">
      <Link
        href="/templates"
        aria-label="Back to templates"
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
      >
        <ArrowLeft className="size-4" />
      </Link>
      <input
        aria-label="Template name"
        value={draft ?? name}
        maxLength={60}
        onFocus={() => setDraft(name)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const next = draft?.trim();
          if (next && next !== name) cmd.rename(next);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        className="h-8 w-44 min-w-24 rounded-md border border-transparent px-2 text-sm font-semibold text-slate-900 outline-none hover:border-slate-200 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
      />
      <span
        role="status"
        className={cn(
          'flex w-20 shrink-0 items-center gap-1 text-xs',
          p.saved === 'failed' ? 'font-medium text-rose-700' : 'text-slate-500',
        )}
      >
        {p.saved === 'failed' ? (
          <>
            <CircleAlert className="size-3.5" aria-hidden /> Not saved
          </>
        ) : p.saved === 'saving' ? (
          'Saving…'
        ) : (
          <>
            <Check className="size-3.5 text-emerald-600" aria-hidden /> Saved
          </>
        )}
      </span>
      {divider}
      <IconButton label="Undo" shortcut="Ctrl Z" disabled={!canUndo} onClick={cmd.undo}>
        <Undo2 className="size-4" />
      </IconButton>
      <IconButton label="Redo" shortcut="Ctrl Y" disabled={!canRedo} onClick={cmd.redo}>
        <Redo2 className="size-4" />
      </IconButton>
      {divider}
      <IconButton label="Zoom out" shortcut="Ctrl −" onClick={() => p.onZoom(1 / 1.2)}>
        <ZoomOut className="size-4" />
      </IconButton>
      <span
        className="w-12 shrink-0 text-center text-xs text-slate-600 tabular-nums"
        title="Compared with real size on a usual screen"
      >
        {Math.round((p.zoom / (96 / 25.4)) * 100)}%
      </span>
      <IconButton label="Zoom in" shortcut="Ctrl +" onClick={() => p.onZoom(1.2)}>
        <ZoomIn className="size-4" />
      </IconButton>
      <IconButton label="Fit" shortcut="Ctrl 0" onClick={p.onFit}>
        <Maximize className="size-4" />
      </IconButton>
      <IconButton label="1 mm grid" active={p.showGrid} onClick={p.onGrid}>
        <Grid3x3 className="size-4" />
      </IconButton>
      <span className="flex-1" />
      <label className="flex min-w-0 items-center gap-1.5 text-sm text-slate-600">
        <span className="hidden shrink-0 xl:inline">Show with</span>
        <select
          aria-label="Product shown"
          value={p.sampleId}
          onChange={(e) => p.onSample(e.target.value)}
          className="h-8 w-44 min-w-0 truncate rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
        >
          {p.samples.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <IconButton label="Use products from my file" onClick={() => file.current?.click()}>
        <FileSpreadsheet className="size-4" />
      </IconButton>
      <input
        ref={file}
        type="file"
        accept={TAG_FILE_ACCEPT}
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) p.onOpenFile(f);
          e.target.value = '';
        }}
      />
      {divider}
      <CheckDialog />
      <Button size="sm" variant="primary" icon={<Printer className="size-3.5" />} loading={p.printing} onClick={p.onTestPrint}>
        Test print
      </Button>
    </header>
  );
}

/** What publishing will check, with the sample products (the editor itself checks the product shown). */
function CheckDialog() {
  const { ctx, store } = useEditorEnv();
  const cmd = useCommands();
  const [found, setFound] = useState<Issue[] | null>(null);
  const errors = found?.filter((i) => i.level === 'error') ?? [];
  const warnings = found?.filter((i) => i.level === 'warning') ?? [];
  const nameOf = (id: string | null) => store.getState().doc.elements.find((e) => e.id === id)?.name;
  const row = (i: Issue, n: number) => (
    <li key={n}>
      <Dialog.Close asChild>
        <button
          type="button"
          onClick={() => i.elementId && cmd.select([i.elementId])}
          className={cn(
            'flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm',
            i.level === 'error' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900',
          )}
        >
          {i.level === 'error' ? (
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <span>
            {nameOf(i.elementId) && <strong className="font-semibold">{nameOf(i.elementId)}: </strong>}
            {i.message}
          </span>
        </button>
      </Dialog.Close>
    </li>
  );
  return (
    <Dialog.Root open={found !== null} onOpenChange={(o) => setFound(o ? publishIssues(store.getState().doc, ctx) : null)}>
      <Dialog.Trigger asChild>
        <Button size="sm" icon={<ShieldCheck className="size-3.5" />}>
          Check
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[80vh] w-[min(480px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-white p-5 shadow-2xl outline-none"
        >
          <Dialog.Title className="text-base font-semibold text-slate-900">
            {errors.length > 0
              ? `${errors.length} thing${errors.length === 1 ? '' : 's'} to fix before printing`
              : warnings.length > 0
                ? 'Printable, with notes'
                : 'Ready to print'}
          </Dialog.Title>
          <p className="mt-1 text-sm text-slate-600">Checked with a new SKU, an old SKU with a size, and very long values.</p>
          <ul className="mt-4 min-h-0 space-y-1.5 overflow-y-auto">
            {errors.map(row)}
            {warnings.map(row)}
            {found?.length === 0 && (
              <li className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                <CircleCheck className="size-4" aria-hidden /> Every check passed.
              </li>
            )}
          </ul>
          <Dialog.Close asChild>
            <Button className="mt-5 self-end">Close</Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
