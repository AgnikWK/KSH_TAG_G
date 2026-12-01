'use client';
import Link from 'next/link';
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toaster';
import {
  TEMPLATE_VALIDATION,
  labelFileTag,
  labelGeometry,
  labelName,
  parseTagCsv,
  parseTagTable,
  pdfFileName,
  renderTagsPdf,
  validateRows,
  type TagData,
} from '@/core/tags';
import {
  SAMPLE_OLD_TAG,
  SAMPLE_TAG,
  STRESS_TAG,
  compileTemplate,
  elementFields,
  extraColumn,
  isExtraField,
  messages,
  nudgeStep,
  templateLayout,
  withExtras,
  type TemplateDoc,
} from '@/core/templates';
import { downloadFile } from '@/lib/browser/download';
import { readTagFile } from '@/lib/browser/read-tag-file';
import type { LoadedFonts } from '@/lib/fonts/load-fonts';
import { useTagFonts } from '@/features/tag-studio/hooks/useTagFonts';
import { getDraft, saveDraft } from '@/features/templates/local-drafts';
import { createEditorStore, type EditorStore } from '../state/editor-store';
import { CANVAS_PAD, Canvas } from './Canvas';
import { EditorProvider, useEditor, useEditorEnv, type EditorEnv } from './EditorContext';
import { Inspector } from './Inspector';
import { LeftPanel } from './LeftPanel';
import { TopBar, type SampleOption } from './TopBar';

const MIN_ZOOM = 1.5;
const MAX_ZOOM = 60;
const AUTOSAVE_MS = 700;
/** Products of the opened file offered in "Show with". */
const MAX_FILE_ROWS = 200;

const BUILTIN_SAMPLES: Array<SampleOption & { tag: TagData }> = [
  { id: 'new', label: 'Sample: new SKU', tag: SAMPLE_TAG },
  { id: 'old', label: 'Sample: old SKU with size', tag: SAMPLE_OLD_TAG },
  { id: 'long', label: 'Sample: very long values', tag: STRESS_TAG },
];

/** The editor for one draft of this browser. */
export function TemplateEditor({ draftId }: { draftId: string }) {
  const { fonts, error, retry } = useTagFonts();
  // Read once: afterwards the editor is the source of truth.
  const [draft] = useState(() => getDraft(draftId));

  if (!draft) {
    return (
      <Message title="This template is not in this browser" text="It may have been deleted, or made on another computer.">
        <Link href="/templates" className="font-medium text-emerald-700 hover:text-emerald-800">
          All templates
        </Link>
      </Message>
    );
  }
  if (error) {
    return (
      <Message title="Fonts could not be loaded" text={error}>
        <Button onClick={retry}>Retry</Button>
      </Message>
    );
  }
  if (!fonts) return <Message title="Opening the editor…" text="" />;
  return (
    <EditorBoundary>
      <Tooltip.Provider delayDuration={400}>
        <div className="hidden lg:contents">
          <EditorBody draftId={draftId} initial={draft.doc} fonts={fonts} />
        </div>
        <div className="lg:hidden">
          <Message
            title="Use a bigger screen"
            text="Templates are designed on a computer. You can still choose and print them here."
          >
            <Link href="/templates" className="font-medium text-emerald-700">
              All templates
            </Link>
          </Message>
        </div>
      </Tooltip.Provider>
    </EditorBoundary>
  );
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-lg font-semibold text-slate-900">{title}</p>
      {text && <p className="max-w-sm text-sm text-slate-600">{text}</p>}
      {children}
    </div>
  );
}

class EditorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Message title="The editor stopped working" text="Your design is saved in this browser.">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Open it again
        </Button>
      </Message>
    );
  }
}

/** Save after a short pause, and at once when the page is left. */
function useAutosave(store: EditorStore, draftId: string) {
  const [saved, setSaved] = useState<'saved' | 'saving' | 'failed'>('saved');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const save = () => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      setSaved(saveDraft(draftId, store.getState().doc) ? 'saved' : 'failed');
    };
    const stop = store.subscribe((s, before) => {
      if (s.doc === before.doc) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(save, AUTOSAVE_MS);
      setSaved('saving');
    });
    const hidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      stop();
      save();
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [store, draftId]);

  // Nothing on disk: warn before the tab closes.
  useEffect(() => {
    if (saved !== 'failed') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saved]);
  return saved;
}

function EditorBody({ draftId, initial, fonts }: { draftId: string; initial: TemplateDoc; fonts: LoadedFonts }) {
  const { toast } = useToast();
  const [store] = useState(() => createEditorStore(initial));
  const saved = useAutosave(store, draftId);
  const [ctx] = useState(() => ({ metrics: fonts.metrics, date: new Date() }));
  const [fileTags, setFileTags] = useState<{ tags: TagData[]; columns: string[] }>({ tags: [], columns: [] });
  const [sampleId, setSampleId] = useState('new');
  const [showGrid, setShowGrid] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [doc, setDoc] = useState(initial);
  useEffect(() => store.subscribe((s) => setDoc(s.doc)), [store]);

  const geometry = useMemo(() => labelGeometry(doc.label), [doc.label]);

  // ---- product shown ----
  const samples = useMemo(
    () => [
      ...BUILTIN_SAMPLES,
      ...fileTags.tags.map((tag, i) => ({ id: `f${i}`, label: `${tag.productName} · ${tag.scanIdentifier}`, tag })),
    ],
    [fileTags],
  );
  const usedColumns = useMemo(
    () => [...new Set(doc.elements.flatMap(elementFields).filter(isExtraField).map(extraColumn))].sort(),
    [doc.elements],
  );
  const columnKey = usedColumns.join('|');
  const sample = samples.find((s) => s.id === sampleId) ?? samples[0];
  const tag = useMemo(
    () => (sample.id.startsWith('f') ? sample.tag : withExtras(sample.tag, store.getState().doc)),
    // The columns in use, not the whole document: typing must not lay out every element again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sample, columnKey, store],
  );
  const extraColumns = useMemo(
    () => [...new Set([...fileTags.columns, ...usedColumns])],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fileTags, columnKey],
  );
  const issues = useMemo(() => compileTemplate(doc, tag, ctx).issues, [doc, tag, ctx]);

  const env = useMemo<EditorEnv>(
    () => ({ store, ctx, tag, extraColumns, geometry, issues }),
    [store, ctx, tag, extraColumns, geometry, issues],
  );

  const openFile = async (f: File) => {
    const r = await readTagFile(f);
    const parsed = r.ok ? (r.content.kind === 'csv' ? parseTagCsv(r.content.text) : parseTagTable(r.content.rows)) : null;
    const problem = r.ok ? parsed?.fileErrors[0] : r.error;
    const tags = (parsed ? validateRows(parsed.rows, TEMPLATE_VALIDATION) : []).flatMap((row) => row.tag ?? []);
    if (problem || !parsed || tags.length === 0) {
      toast({ tone: 'error', title: `Could not use ${f.name}`, description: problem ?? 'No usable products found.' });
      return;
    }
    setFileTags({ tags: tags.slice(0, MAX_FILE_ROWS), columns: parsed.extraColumns });
    setSampleId('f0');
    toast({
      tone: 'success',
      title: `${tags.length} products loaded`,
      description:
        parsed.extraColumns.length > 0 ? `Extra columns: ${parsed.extraColumns.join(', ')}` : 'No extra columns in this file.',
    });
  };

  const testPrint = useCallback(async () => {
    const now = store.getState().doc;
    const errors = messages(compileTemplate(now, tag, ctx).issues, 'error');
    if (errors.length > 0) {
      toast({ tone: 'error', title: 'Fix this first', description: errors.slice(0, 3).join(' · ') });
      return;
    }
    setPrinting(true);
    try {
      const bytes = await renderTagsPdf([tag], {
        mode: 'print',
        fonts: fonts.fonts,
        metrics: fonts.metrics,
        label: now.label,
        layout: templateLayout(now, ctx),
        title: `Template test – ${now.name}`,
      });
      downloadFile(bytes, pdfFileName('TEST-1-each', new Date(), 1, labelFileTag(now.label)), 'application/pdf');
      toast({
        tone: 'success',
        title: 'Test PDF downloaded',
        description: `Print at Actual size / 100% on ${labelName(now.label)} labels.`,
      });
    } catch (e) {
      toast({ tone: 'error', title: 'Could not make the PDF', description: e instanceof Error ? e.message : String(e) });
    } finally {
      setPrinting(false);
    }
  }, [store, tag, ctx, fonts, toast]);

  // ---- zoom (px per mm); null = fit the pane ----
  const pane = useRef<HTMLDivElement>(null);
  const [paneSize, setPaneSize] = useState({ w: 800, h: 600 });
  useEffect(() => {
    if (!pane.current) return;
    const ro = new ResizeObserver(([e]) => setPaneSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(pane.current);
    return () => ro.disconnect();
  }, []);
  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  const fit = clampZoom(Math.min((paneSize.w - 2 * CANVAS_PAD - 8) / geometry.w, (paneSize.h - 2 * CANVAS_PAD - 8) / geometry.h));
  const [chosen, setChosen] = useState<number | null>(null);
  const zoom = chosen ?? fit;
  const onZoom = useCallback((factor: number) => setChosen((z) => clampZoom((z ?? fit) * factor)), [fit]);
  const onFit = useCallback(() => setChosen(null), []);

  return (
    <EditorProvider value={env}>
      <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 select-none">
        <TopBar
          saved={saved}
          zoom={zoom}
          onZoom={onZoom}
          onFit={onFit}
          showGrid={showGrid}
          onGrid={() => setShowGrid((g) => !g)}
          samples={samples}
          sampleId={sample.id}
          onSample={setSampleId}
          onOpenFile={(f) => void openFile(f)}
          onTestPrint={() => void testPrint()}
          printing={printing}
        />
        <div className="grid min-h-0 flex-1 grid-cols-[256px_minmax(0,1fr)_300px]">
          <aside aria-label="Add and layers" className="flex min-h-0 flex-col border-r border-slate-200 bg-white">
            <LeftPanel />
          </aside>
          <main ref={pane} className="flex min-h-0 min-w-0 flex-col">
            <Canvas zoom={zoom} onZoom={onZoom} showGrid={showGrid} />
          </main>
          <aside aria-label="Settings" className="min-h-0 overflow-y-auto border-l border-slate-200 bg-white">
            <Inspector />
          </aside>
        </div>
        <Shortcuts onZoom={onZoom} onFit={onFit} />
      </div>
    </EditorProvider>
  );
}

function Shortcuts({ onZoom, onFit }: { onZoom: (f: number) => void; onFit: () => void }) {
  const { store } = useEditorEnv();
  const editing = useEditor((s) => s.editing);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]')) return;
      const s = store.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (mod) {
        if (key === 'z') run(e.shiftKey ? s.redo : s.undo);
        else if (key === 'y') run(s.redo);
        else if (key === 'c' && s.selection.length > 0) run(s.copy);
        else if (key === 'x' && s.selection.length > 0) run(s.cut);
        else if (key === 'v') run(s.paste);
        else if (key === 'd') run(s.duplicate);
        else if (key === 'a') run(() => s.select(s.doc.elements.filter((x) => !x.hidden && !x.locked).map((x) => x.id)));
        else if (key === 'b') {
          const texts = s.doc.elements.filter((x) => s.selection.includes(x.id) && x.type === 'text');
          if (texts.length > 0)
            run(() =>
              s.update(s.selection, (x) => (x.type === 'text' ? { bold: !texts.every((y) => y.type === 'text' && y.bold) } : {})),
            );
        } else if (e.code === 'BracketRight') run(() => s.order(e.shiftKey ? 'front' : 'up'));
        else if (e.code === 'BracketLeft') run(() => s.order(e.shiftKey ? 'back' : 'down'));
        else if (key === '=' || key === '+') run(() => onZoom(1.2));
        else if (key === '-') run(() => onZoom(1 / 1.2));
        else if (key === '0') run(onFit);
        return;
      }
      if (e.altKey) return;
      if (key === 'escape') run(() => (s.live ? s.setLive(null) : s.select([])));
      else if (s.selection.length === 0) return;
      else if (key === 'delete' || key === 'backspace') run(() => s.remove(s.selection));
      else if (key === 'r') run(s.rotate);
      else if (key === 'enter' && s.selection.length === 1 && t === document.body) {
        const el = s.doc.elements.find((x) => x.id === s.selection[0]);
        if (el?.type === 'text' && !el.locked) run(() => s.setEditing(el.id));
      } else if (key.startsWith('arrow') && !t?.closest('[role="tab"], [aria-roledescription="sortable"]')) {
        const d = nudgeStep(e.shiftKey);
        const [dx, dy] = { arrowleft: [-d, 0], arrowright: [d, 0], arrowup: [0, -d], arrowdown: [0, d] }[key] ?? [0, 0];
        run(() => s.nudge(dx, dy));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, editing, onZoom, onFit]);
  return null;
}
