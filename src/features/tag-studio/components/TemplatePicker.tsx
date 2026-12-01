'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Check, LayoutTemplate, TriangleAlert, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Button } from '@/components/ui/Button';
import { DEFAULT_LABEL, labelName, type FontMetrics } from '@/core/tags';
import { BUILTIN_TEMPLATES, neededColumns, type TemplateDoc } from '@/core/templates';
import { ClassicThumb, TemplateThumb } from '@/features/templates/TemplateThumb';
import { useDrafts } from '@/features/templates/local-drafts';
import { cn } from '@/lib/utils/cn';
import type { ActiveTemplate } from '../state/studio-reducer';

interface Props {
  active: ActiveTemplate | null;
  /** Null until the fonts are loaded. */
  metrics: FontMetrics | null;
  missingColumns: string[];
  /** Extra columns of the loaded file; null when there is no file yet. */
  fileColumns: string[] | null;
  onChange: (choice: { key: string; doc: TemplateDoc } | null) => void;
}

/** Which design to print: Classic, a ready-made template or a draft of this browser. */
export function TemplatePicker({ active, metrics, missingColumns, fileColumns, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const drafts = useDrafts();
  const choose = (choice: { key: string; doc: TemplateDoc } | null) => {
    onChange(choice);
    setOpen(false);
  };

  return (
    <section aria-labelledby="template-title" className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex items-center gap-3 p-3">
        <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 p-1.5">
          {active ? (
            <TemplateThumb doc={active.doc} metrics={metrics} />
          ) : (
            <ClassicThumb label={DEFAULT_LABEL} metrics={metrics} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="template-title" className="text-xs text-slate-500">
            Template
          </h2>
          <p className="truncate text-sm font-semibold text-slate-900">{active?.doc.name ?? 'Classic'}</p>
          {active && <p className="text-xs text-slate-500">{labelName(active.doc.label)}</p>}
        </div>
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <Button size="sm" disabled={!metrics}>
              Change
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40" />
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed top-1/2 left-1/2 z-50 flex max-h-[86vh] w-[min(860px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-white shadow-2xl outline-none"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <Dialog.Title className="text-base font-semibold text-slate-900">Choose a template</Dialog.Title>
                <Dialog.Close
                  aria-label="Close"
                  className="flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                  <X className="size-4" />
                </Dialog.Close>
              </div>
              <div className="min-h-0 space-y-6 overflow-y-auto p-5">
                <Group title="Ready-made">
                  <Tile
                    name="Classic"
                    sub="Every label size"
                    selected={!active}
                    onClick={() => choose(null)}
                    thumb={<ClassicThumb label={DEFAULT_LABEL} metrics={metrics} />}
                  />
                  {BUILTIN_TEMPLATES.map((b) => (
                    <Tile
                      key={b.id}
                      name={b.doc.name}
                      sub={labelName(b.doc.label)}
                      selected={active?.key === b.id}
                      onClick={() => choose({ key: b.id, doc: b.doc })}
                      thumb={<TemplateThumb doc={b.doc} metrics={metrics} />}
                    />
                  ))}
                </Group>
                {drafts.length > 0 && (
                  <Group title="My drafts (this browser)">
                    {drafts.map((d) => (
                      <Tile
                        key={d.id}
                        name={d.doc.name}
                        sub={labelName(d.doc.label)}
                        missing={fileColumns ? neededColumns(d.doc).filter((c) => !fileColumns.includes(c)) : []}
                        selected={active?.key === d.id}
                        onClick={() => choose({ key: d.id, doc: d.doc })}
                        thumb={<TemplateThumb doc={d.doc} metrics={metrics} />}
                      />
                    ))}
                  </Group>
                )}
              </div>
              <div className="flex items-center justify-end border-t border-slate-200 px-5 py-3">
                <Link
                  href="/templates"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:text-emerald-800"
                >
                  <LayoutTemplate className="size-4" aria-hidden /> Design templates
                </Link>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
      {missingColumns.length > 0 && (
        <p className="flex items-start gap-2 border-t border-slate-100 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          Your file has no column {missingColumns.map((c) => `"${c}"`).join(', ')}, which this template prints.
        </p>
      )}
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</div>
    </section>
  );
}

function Tile(p: { name: string; sub: string; thumb: ReactNode; selected: boolean; missing?: string[]; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={p.selected}
      onClick={p.onClick}
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
        p.selected ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200 hover:border-slate-400',
      )}
    >
      <span className="flex h-28 w-full items-center justify-center bg-slate-100 p-3">{p.thumb}</span>
      <span className="flex w-full items-start gap-2 p-2.5">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900">{p.name}</span>
          <span className="block text-xs text-slate-500">{p.sub}</span>
          {p.missing && p.missing.length > 0 && (
            <span className="block truncate text-xs text-amber-800">File has no {p.missing.join(', ')}</span>
          )}
        </span>
        {p.selected && <Check className="size-4 shrink-0 text-emerald-700" aria-hidden />}
      </span>
    </button>
  );
}
