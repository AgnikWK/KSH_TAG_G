'use client';
import { useRouter } from 'next/navigation';
import { useRef, type ReactNode } from 'react';
import { Copy, Download, FilePlus2, FolderOpen, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { AppHeader } from '@/components/layout/AppHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toaster';
import { DEFAULT_LABEL, labelName } from '@/core/tags';
import {
  BUILTIN_TEMPLATES,
  MAX_DOC_CHARS,
  blankTemplate,
  neededColumns,
  parseTemplate,
  type TemplateDoc,
} from '@/core/templates';
import { useTagFonts } from '@/features/tag-studio/hooks/useTagFonts';
import { downloadFile } from '@/lib/browser/download';
import { cn } from '@/lib/utils/cn';
import { ClassicThumb, TemplateThumb } from './TemplateThumb';
import { createDraft, deleteDraft, saveDraft, useDrafts, type LocalDraft } from './local-drafts';

const fileName = (name: string) => `${name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'template'}.ksh-template.json`;

export function TemplateGallery() {
  const router = useRouter();
  const { toast } = useToast();
  const { fonts } = useTagFonts();
  const drafts = useDrafts();
  const file = useRef<HTMLInputElement>(null);
  const metrics = fonts?.metrics ?? null;

  const start = (doc: TemplateDoc) => {
    const id = createDraft(doc);
    if (id) router.push(`/templates/edit?id=${id}`);
    else toast({ tone: 'error', title: 'This browser cannot save templates', description: 'Its storage is full or blocked.' });
  };
  const copyOf = (doc: TemplateDoc): TemplateDoc => ({ ...doc, name: `${doc.name} copy`.slice(0, 60) });
  const exportDoc = (doc: TemplateDoc) => downloadFile(JSON.stringify(doc, null, 2), fileName(doc.name), 'application/json');

  const importFile = async (f: File) => {
    let value: unknown = null;
    try {
      // Indented exports are longer than the document itself.
      if (f.size <= MAX_DOC_CHARS * 4) value = JSON.parse(await f.text());
    } catch {
      // Not JSON: reported below.
    }
    const parsed = parseTemplate(value);
    if (!parsed.ok) {
      toast({ tone: 'error', title: `Could not open ${f.name}`, description: parsed.error });
      return;
    }
    if (createDraft(parsed.doc)) toast({ tone: 'success', title: `"${parsed.doc.name}" added to your drafts` });
    else toast({ tone: 'error', title: 'This browser cannot save templates', description: 'Its storage is full or blocked.' });
  };

  const remove = (d: LocalDraft) => {
    deleteDraft(d.id);
    toast({
      tone: 'info',
      group: 'draft-removed',
      title: 'Template deleted',
      description: d.doc.name,
      action: { label: 'Undo', onClick: () => saveDraft(d.id, d.doc) },
    });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <AppHeader
        actions={
          <>
            <Button variant="ghost" icon={<FolderOpen className="size-4" />} onClick={() => file.current?.click()}>
              <span className="sr-only sm:not-sr-only">Open template file</span>
            </Button>
            <Button variant="primary" icon={<FilePlus2 className="size-4" />} onClick={() => start(blankTemplate(DEFAULT_LABEL))}>
              New template
            </Button>
          </>
        }
      />
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importFile(f);
          e.target.value = '';
        }}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-8 sm:px-6">
        <section>
          <Heading title="My drafts" text="Saved in this browser only." />
          {drafts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <p className="font-medium text-slate-900">No drafts yet</p>
              <p className="mt-1 text-sm text-slate-600">Start from a ready-made template below, or from a blank label.</p>
              <Button
                className="mt-4"
                icon={<FilePlus2 className="size-4" />}
                onClick={() => start(blankTemplate(DEFAULT_LABEL))}
              >
                Blank label
              </Button>
            </div>
          ) : (
            <Grid>
              {drafts.map((d) => (
                <Card
                  key={d.id}
                  title={d.doc.name}
                  sub={labelName(d.doc.label)}
                  columns={neededColumns(d.doc)}
                  thumb={<TemplateThumb doc={d.doc} metrics={metrics} />}
                  onOpen={() => router.push(`/templates/edit?id=${d.id}`)}
                  openLabel="Edit"
                  openIcon={<Pencil className="size-3.5" />}
                  menu={[
                    { label: 'Duplicate', icon: <Copy className="size-4" />, run: () => start(copyOf(d.doc)) },
                    { label: 'Save as file', icon: <Download className="size-4" />, run: () => exportDoc(d.doc) },
                    { label: 'Delete', icon: <Trash2 className="size-4" />, run: () => remove(d), danger: true },
                  ]}
                />
              ))}
            </Grid>
          )}
        </section>
        <section>
          <Heading title="Ready-made" text="Always available. Use one as it is, or make your own copy." />
          <Grid>
            <Card
              title="Classic"
              sub="Every label size"
              thumb={<ClassicThumb label={DEFAULT_LABEL} metrics={metrics} />}
              note="The current KSH tag. It cannot be changed; use Classic (editable) for that."
            />
            {BUILTIN_TEMPLATES.map((b) => (
              <Card
                key={b.id}
                title={b.doc.name}
                sub={labelName(b.doc.label)}
                thumb={<TemplateThumb doc={b.doc} metrics={metrics} />}
                note={b.description}
                onOpen={() => start(copyOf(b.doc))}
                openLabel="Make a copy"
                openIcon={<Copy className="size-3.5" />}
                menu={[{ label: 'Save as file', icon: <Download className="size-4" />, run: () => exportDoc(b.doc) }]}
              />
            ))}
          </Grid>
        </section>
      </main>
    </div>
  );
}

function Heading({ title, text }: { title: string; text: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600">{text}</p>
    </div>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>;

interface MenuItem {
  label: string;
  icon: ReactNode;
  run: () => void;
  danger?: boolean;
}

function Card(p: {
  title: string;
  sub: string;
  thumb: ReactNode;
  note?: string;
  columns?: string[];
  onOpen?: () => void;
  openLabel?: string;
  openIcon?: ReactNode;
  menu?: MenuItem[];
}) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        disabled={!p.onOpen}
        onClick={p.onOpen}
        className="flex h-48 items-center justify-center bg-slate-100 p-6 enabled:hover:bg-slate-200/70"
      >
        {p.thumb}
      </button>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-semibold text-slate-900" title={p.title}>
              {p.title}
            </h3>
            <p className="text-xs text-slate-500">{p.sub}</p>
          </div>
          {p.menu && (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label={`More for ${p.title}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={4}
                  className="z-40 min-w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
                >
                  {p.menu.map((m) => (
                    <DropdownMenu.Item
                      key={m.label}
                      onSelect={m.run}
                      className={cn(
                        'flex cursor-default items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-highlighted:bg-slate-100',
                        m.danger ? 'text-rose-700 data-highlighted:bg-rose-50' : 'text-slate-800',
                      )}
                    >
                      {m.icon}
                      {m.label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
        </div>
        {p.note && <p className="mt-2 text-sm text-slate-600">{p.note}</p>}
        {p.columns && p.columns.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-1">
            {p.columns.map((c) => (
              <Badge key={c} tone="info">
                needs {c}
              </Badge>
            ))}
          </p>
        )}
        {p.onOpen && (
          <Button size="sm" className="mt-4 self-start" icon={p.openIcon} onClick={p.onOpen}>
            {p.openLabel}
          </Button>
        )}
      </div>
    </li>
  );
}
