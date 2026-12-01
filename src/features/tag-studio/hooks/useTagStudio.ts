'use client';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { assets } from '@/config/site';
import {
  ERR,
  TEMPLATE_CSV,
  expandTags,
  isDefaultLabel,
  labelFileTag,
  labelGeometry,
  labelName,
  parseLabel,
  expandedCsvFileName,
  parseTagCsv,
  layoutTag,
  pdfFileName,
  renderTagsPdf,
  summarise,
  toExpandedCsv,
  type DrawOp,
  type LabelSpec,
  type TagData,
} from '@/core/tags';
import {
  compileTemplate,
  findBuiltin,
  messages,
  neededColumns,
  publishIssues,
  templateLayout,
  type TemplateDoc,
} from '@/core/templates';
import { getDraft } from '@/features/templates/local-drafts';
import { useToast } from '@/components/ui/Toaster';
import { downloadFile, downloadUrl } from '@/lib/browser/download';
import { readTagFile } from '@/lib/browser/read-tag-file';
import { initialStudioState, selectedRow, studioReducer, visibleRows, type RowFilter } from '../state/studio-reducer';
import { useTagFonts } from './useTagFonts';

export type ExportKind = 'test' | 'print' | 'preview' | 'csv';

/** The chosen label is remembered in this browser (a convenience; the app works without it). */
const LABEL_STORAGE_KEY = 'ksh-tag-studio.label.v1';

function readStoredLabel(): LabelSpec | null {
  try {
    const text = window.localStorage.getItem(LABEL_STORAGE_KEY);
    return text ? parseLabel(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

const TEMPLATE_STORAGE_KEY = 'ksh-tag-studio.upload-template.v1';

function storeTemplateKey(key: string | null) {
  try {
    if (key) window.localStorage.setItem(TEMPLATE_STORAGE_KEY, key);
    else window.localStorage.removeItem(TEMPLATE_STORAGE_KEY);
  } catch {
    // Not remembered.
  }
}

function readTemplate(): { key: string; doc: TemplateDoc } | null {
  try {
    const key = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
    const doc = key ? (findBuiltin(key)?.doc ?? getDraft(key)?.doc) : undefined;
    return key && doc ? { key, doc } : null;
  } catch {
    return null;
  }
}

function storeLabel(label: LabelSpec) {
  try {
    window.localStorage.setItem(LABEL_STORAGE_KEY, JSON.stringify(label));
  } catch {
    // Private window or blocked storage: the choice just is not remembered.
  }
}

/** Everything the Tag Studio screen needs: state, derived data and commands. */
export function useTagStudio() {
  const [state, dispatch] = useReducer(studioReducer, initialStudioState);
  const { fonts, error: fontError, retry: retryFonts } = useTagFonts();
  const { toast } = useToast();
  const [busy, setBusy] = useState<ExportKind | null>(null);

  const summary = useMemo(() => summarise(state.rows), [state.rows]);
  const rows = useMemo(() => visibleRows(state), [state]);
  const selected = selectedRow(state);

  const { template } = state;
  /** The label to print on: the template's own, or the one chosen for Classic. */
  const label = template?.doc.label ?? state.label;
  const geometry = useMemo(() => labelGeometry(label), [label]);
  /** One tag as it will print. */
  const layout = useMemo(() => {
    if (!fonts) return null;
    if (!template) return (tag: TagData) => layoutTag(tag, fonts.metrics, geometry);
    return (tag: TagData) => {
      const c = compileTemplate(template.doc, tag, template.ctx);
      return { ops: c.ops, warnings: messages(c.issues, 'warning') };
    };
  }, [fonts, template, geometry]);

  // Restore the last label size once, after the first render (the static HTML uses the default).
  useEffect(() => {
    const stored = readStoredLabel();
    if (stored) dispatch({ type: 'setLabel', label: stored });
  }, []);

  const setLabel = useCallback((label: LabelSpec) => {
    dispatch({ type: 'setLabel', label });
    storeLabel(label);
  }, []);

  const setTemplate = useCallback(
    (choice: { key: string; doc: TemplateDoc } | null) => {
      if (!fonts) return;
      const ctx = { metrics: fonts.metrics, date: new Date() };
      if (choice) {
        const errors = messages(publishIssues(choice.doc, ctx), 'error');
        if (errors.length > 0) {
          toast({
            tone: 'error',
            title: `"${choice.doc.name}" is not ready to print`,
            description: errors.slice(0, 2).join(' · '),
          });
          return;
        }
      }
      dispatch({ type: 'setTemplate', template: choice ? { ...choice, ctx } : null });
      storeTemplateKey(choice?.key ?? null);
    },
    [fonts, toast],
  );

  // Restore the last template once the fonts (needed to check rows) are there.
  const restored = useRef(false);
  useEffect(() => {
    if (!fonts || restored.current) return;
    restored.current = true;
    const stored = readTemplate();
    if (!stored) return;
    const ctx = { metrics: fonts.metrics, date: new Date() };
    if (messages(publishIssues(stored.doc, ctx), 'error').length > 0) return;
    dispatch({ type: 'setTemplate', template: { ...stored, ctx } });
  }, [fonts]);

  /** Columns the template prints that the file does not have. */
  const missingColumns = useMemo(
    () => (template && state.rows.length > 0 ? neededColumns(template.doc).filter((c) => !state.extraColumns.includes(c)) : []),
    [template, state.rows.length, state.extraColumns],
  );

  /** Rows whose barcode does not fit the chosen label; `sizeOnly` = that is their only error. */
  const { tooLong, sizeErrors } = useMemo(() => {
    const isSize = (e: string) => e.startsWith(ERR.barcodeTooLong);
    const long = state.rows.filter((r) => r.errors.some(isSize));
    return { tooLong: long.length, sizeErrors: long.filter((r) => r.errors.every(isSize)).length };
  }, [state.rows]);

  const counts = useMemo<Record<RowFilter, number>>(
    () => ({ all: summary.total, ready: summary.ready, error: summary.errors, skipped: summary.skipped }),
    [summary],
  );

  /** Layout warnings per row (text too wide, characters the font cannot print). */
  const warnings = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!layout) return map;
    for (const r of state.rows) {
      if (!r.tag) continue;
      const w = layout(r.tag).warnings;
      if (w.length) map.set(r.id, w);
    }
    return map;
  }, [state.rows, layout]);

  const previewOps: DrawOp[] | null = useMemo(
    () => (layout && selected?.tag ? layout(selected.tag).ops : null),
    [layout, selected],
  );

  // ---- loading -----------------------------------------------------------------------------

  const [loading, setLoading] = useState(false);

  const openFile = useCallback(
    async (file: File) => {
      setLoading(true);
      try {
        const result = await readTagFile(file);
        if (!result.ok) {
          dispatch({ type: 'loadFailed', name: file.name, error: result.error });
          toast({ tone: 'error', title: `Could not open ${file.name}`, description: result.error });
          return;
        }
        dispatch({ type: 'loaded', name: file.name, content: result.content, notice: result.notice });
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  const fetchSampleCsv = useCallback(async () => {
    const res = await fetch(assets.sampleCsv.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  }, []);

  const loadSample = useCallback(async () => {
    try {
      dispatch({
        type: 'loaded',
        name: assets.sampleCsv.fileName,
        content: { kind: 'csv', text: await fetchSampleCsv() },
        isSample: true,
      });
    } catch (e) {
      toast({ tone: 'error', title: 'Could not load the sample', description: e instanceof Error ? e.message : String(e) });
    }
  }, [fetchSampleCsv, toast]);

  // Excel template / sample (colour-coded). ExcelJS is loaded only when one is requested.
  const [preparing, setPreparing] = useState<'sample' | 'template' | null>(null);
  const downloadWorkbook = useCallback(
    async (which: 'sample' | 'template') => {
      setPreparing(which);
      try {
        const { buildTagsWorkbook, XLSX_MIME } = await import('@/core/tags/xlsx');
        const rows = which === 'sample' ? parseTagCsv(await fetchSampleCsv()).rows : [];
        const bytes = await buildTagsWorkbook(rows);
        const name = which === 'sample' ? assets.sampleXlsx.fileName : assets.templateXlsx.fileName;
        downloadFile(bytes, name, XLSX_MIME);
        toast({
          tone: 'success',
          title: which === 'sample' ? 'Sample Excel downloaded' : 'Excel template downloaded',
          description: 'Fill one row per product (green columns are required), save, then open it here.',
        });
      } catch (e) {
        toast({ tone: 'error', title: 'Could not make the Excel file', description: e instanceof Error ? e.message : String(e) });
      } finally {
        setPreparing(null);
      }
    },
    [fetchSampleCsv, toast],
  );
  const downloadSampleXlsx = useCallback(() => downloadWorkbook('sample'), [downloadWorkbook]);
  const downloadTemplateXlsx = useCallback(() => downloadWorkbook('template'), [downloadWorkbook]);

  // Plain CSV versions stay available.
  const downloadSampleCsv = useCallback(() => downloadUrl(assets.sampleCsv.url, assets.sampleCsv.fileName), []);
  const downloadTemplateCsv = useCallback(
    () => downloadFile(TEMPLATE_CSV, assets.templateCsv.fileName, 'text/csv;charset=utf-8'),
    [],
  );

  // ---- row edits ---------------------------------------------------------------------------

  const setCopies = useCallback((id: string, value: string) => dispatch({ type: 'setCopies', id, value }), []);
  const setAllCopies = useCallback((value: string) => dispatch({ type: 'setAllCopies', value }), []);
  const select = useCallback((id: string) => dispatch({ type: 'select', id }), []);
  const selectRelative = useCallback((delta: number) => dispatch({ type: 'selectRelative', delta }), []);
  const setFilter = useCallback((filter: RowFilter) => dispatch({ type: 'setFilter', filter }), []);
  const remove = useCallback(
    (id: string) => {
      const row = state.rows.find((r) => r.id === id);
      if (!row) return;
      const { sourceKey } = state;
      dispatch({ type: 'remove', id });
      toast({
        tone: 'info',
        group: 'row-removed',
        title: 'Product removed',
        description: [row.raw.productName, row.raw.scanIdentifier].filter(Boolean).join(' · ') || `Row ${row.raw.line}`,
        action: { label: 'Undo', onClick: () => dispatch({ type: 'restore', row, sourceKey }) },
      });
    },
    [state, toast],
  );
  const clear = useCallback(() => dispatch({ type: 'clear' }), []);

  // ---- exports -----------------------------------------------------------------------------

  const exportFile = useCallback(
    async (kind: ExportKind) => {
      const now = new Date();
      if (kind === 'csv') {
        const tags = expandTags(state.rows);
        downloadFile(toExpandedCsv(tags), expandedCsvFileName(now, tags.length), 'text/csv;charset=utf-8');
        toast({ tone: 'success', title: 'Expanded CSV downloaded', description: `${tags.length} rows, one per label.` });
        return;
      }
      if (!fonts) return;
      setBusy(kind);
      try {
        // Let the button show its spinner before the PDF work starts.
        await new Promise((r) => setTimeout(r, 0));
        const tags = kind === 'print' ? expandTags(state.rows) : expandTags(state.rows, 1);
        const bytes = await renderTagsPdf(tags, {
          mode: kind === 'preview' ? 'preview' : 'print',
          fonts: fonts.fonts,
          metrics: fonts.metrics,
          title: `KSH tags – ${state.source?.name ?? ''}`,
          label,
          ...(template ? { layout: templateLayout(template.doc, { ...template.ctx, date: now }) } : {}),
        });
        const fileKind = kind === 'print' ? 'print' : kind === 'test' ? 'TEST-1-each' : 'preview';
        const sizeTag = isDefaultLabel(label) ? undefined : labelFileTag(label);
        downloadFile(bytes, pdfFileName(fileKind, now, tags.length, sizeTag), 'application/pdf');
        toast(
          kind === 'preview'
            ? {
                tone: 'info',
                title: `Preview PDF downloaded (${tags.length} pages)`,
                description: 'For checking on screen only. Do not print this one.',
              }
            : {
                tone: 'success',
                title: `${kind === 'test' ? 'Test print' : 'Print'} PDF downloaded (${tags.length} pages)`,
                description: `Print at Actual size / 100% on ${labelName(label)} labels.`,
              },
        );
      } catch (e) {
        toast({ tone: 'error', title: 'Could not make the PDF', description: e instanceof Error ? e.message : String(e) });
      } finally {
        setBusy(null);
      }
    },
    [state.rows, state.source, label, template, fonts, toast],
  );

  return {
    state,
    rows,
    selected,
    summary,
    counts,
    warnings,
    previewOps,
    geometry,
    label,
    metrics: fonts?.metrics ?? null,
    setTemplate,
    missingColumns,
    tooLong,
    sizeErrors,
    setLabel,
    fontsReady: fonts !== null,
    fontError,
    retryFonts,
    busy,
    openFile,
    loadSample,
    downloadSampleCsv,
    downloadTemplateCsv,
    downloadSampleXlsx,
    downloadTemplateXlsx,
    preparing,
    loading,
    setCopies,
    setAllCopies,
    select,
    selectRelative,
    setFilter,
    remove,
    clear,
    exportFile,
  };
}

export type TagStudio = ReturnType<typeof useTagStudio>;
