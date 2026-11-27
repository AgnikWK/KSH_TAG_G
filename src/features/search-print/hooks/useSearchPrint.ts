'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { listCsvFileName, toInputCsv } from '@/core/print/list-csv';
import type { PrintJobConflict, PrintJobCreated, PrintKind, SearchResponse } from '@/core/print/types';
import { SUGGEST_MIN_CHARS, isPrintable, toRawRow, type ResolvedItem } from '@/core/shopify';
import {
  DEFAULT_LABEL,
  fileStamp,
  labelGeometry,
  labelName,
  layoutTag,
  parseLabel,
  validationFor,
  type DrawOp,
  type LabelSpec,
} from '@/core/tags';
import { useToast } from '@/components/ui/Toaster';
import { downloadFile } from '@/lib/browser/download';
import { useTagFonts } from '@/features/tag-studio/hooks/useTagFonts';
import { deriveEntry, initialListState, listReducer, summariseList, type ListEntry } from '../state/list-reducer';

/** Shared with Upload CSV: the label chosen last time, in this browser. */
const LABEL_KEY = 'ksh-tag-studio.label.v1';
/** The unfinished list survives a page refresh (prices are checked again at Generate). */
const LIST_KEY = 'ksh-tag-studio.search-list.v1';

const store = {
  read<T>(key: string): T | null {
    try {
      const t = window.localStorage.getItem(key);
      return t ? (JSON.parse(t) as T) : null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Private window / blocked storage: just not remembered.
    }
  },
};

export type ServiceProblem = { kind: 'shopify' | 'database' | 'config' | 'network'; message: string } | null;

export interface SearchState {
  busy: boolean;
  query: string;
  results: ResolvedItem[] | null;
  message: string | null;
  /** Where `results` came from: live suggestions while typing, or a search after Enter. */
  source: 'suggest' | 'search' | null;
  /** A suggestion request is running. */
  suggesting: boolean;
}

const IDLE: SearchState = { busy: false, query: '', results: null, message: null, source: null, suggesting: false };

interface ApiError {
  error?: string;
  code?: string;
}

export function useSearchPrint() {
  const router = useRouter();
  const { toast } = useToast();
  const { fonts, error: fontError, retry: retryFonts } = useTagFonts();
  const [state, dispatch] = useReducer(listReducer, initialListState);
  // Reducer dispatches (not setState) so the one-time restore below may run in an effect.
  const [label, setLabelState] = useReducer((_: LabelSpec, next: LabelSpec) => next, DEFAULT_LABEL);
  const [search, setSearch] = useState<SearchState>(IDLE);
  const [problem, setProblem] = useState<ServiceProblem>(null);
  const [busy, setBusy] = useState<PrintKind | null>(null);
  const [conflict, setConflict] = useState<PrintJobConflict['details'] | null>(null);
  const [lastJob, setLastJob] = useState<PrintJobCreated | null>(null);
  const [restored, setRestored] = useReducer((_: number, n: number) => n, 0);
  const loadedRef = useRef(false);

  // Restore label + list once.
  useEffect(() => {
    const l = parseLabel(store.read(LABEL_KEY));
    if (l) setLabelState(l);
    const saved = store.read<{ entries: ListEntry[] }>(LIST_KEY);
    if (saved?.entries?.length) {
      dispatch({ type: 'restore', entries: saved.entries });
      setRestored(saved.entries.length);
    }
    loadedRef.current = true;
  }, []);

  useEffect(() => {
    if (loadedRef.current) store.write(LIST_KEY, state.entries.length ? { entries: state.entries, savedAt: Date.now() } : null);
  }, [state.entries]);

  useEffect(() => {
    if (!state.flashKey) return;
    const t = setTimeout(() => dispatch({ type: 'unflash' }), 1600);
    return () => clearTimeout(t);
  }, [state.flashKey]);

  const setLabel = useCallback((l: LabelSpec) => {
    setLabelState(l);
    store.write(LABEL_KEY, l);
  }, []);

  const geometry = useMemo(() => labelGeometry(label), [label]);
  const opts = useMemo(() => validationFor(label), [label]);
  const derived = useMemo(() => state.entries.map((e, i) => deriveEntry(e, i, opts)), [state.entries, opts]);
  const summary = useMemo(() => summariseList(derived), [derived]);
  const selected = derived.find((d) => d.entry.item.key === state.selectedKey) ?? null;
  const preview = useMemo(() => {
    if (!fonts || !selected?.row?.tag) return null;
    const l = layoutTag(selected.row.tag, fonts.metrics, geometry);
    return { ops: l.ops as DrawOp[], warnings: l.warnings };
  }, [fonts, selected, geometry]);

  /** Handle 401 (signed out elsewhere / PIN reset) and service failures the same way everywhere. */
  const handleError = useCallback(
    (status: number, body: ApiError | null): string => {
      const message = body?.error ?? `Request failed (HTTP ${status}).`;
      if (status === 401) {
        router.replace('/login?next=/');
        return message;
      }
      if (body?.code === 'shopify' || body?.code === 'database' || body?.code === 'config') {
        setProblem({ kind: body.code, message });
      }
      return message;
    },
    [router],
  );

  // ---- search ---------------------------------------------------------------------------

  const searchSeq = useRef(0);
  const suggestSeq = useRef(0);
  const suggestAbort = useRef<AbortController | null>(null);

  /** Stop any running suggestion request (Enter, a pick, or the box was cleared). */
  const cancelSuggest = useCallback(() => {
    suggestSeq.current++;
    suggestAbort.current?.abort();
    suggestAbort.current = null;
  }, []);

  /**
   * Live suggestions while typing (called by the search box after a short pause, so a scanner that
   * types a whole code and Enter never triggers it). Fresh Shopify data, never added automatically.
   */
  const suggest = useCallback(
    async (text: string) => {
      const q = text.trim();
      cancelSuggest();
      if (q.length < SUGGEST_MIN_CHARS) {
        setSearch((s) => (s.source === 'suggest' || s.suggesting ? IDLE : s));
        return;
      }
      const seq = suggestSeq.current;
      const ctrl = new AbortController();
      suggestAbort.current = ctrl;
      setSearch((s) => ({ ...s, suggesting: true }));
      try {
        const res = await fetch(`/api/search?mode=suggest&q=${encodeURIComponent(q)}`, {
          cache: 'no-store',
          signal: ctrl.signal,
        });
        const body = (await res.json().catch(() => null)) as (SearchResponse & ApiError) | null;
        if (seq !== suggestSeq.current) return;
        if (!res.ok || !body) {
          handleError(res.status, body);
          setSearch((s) => ({ ...s, suggesting: false }));
          return;
        }
        setProblem(null);
        setSearch({ busy: false, query: q, results: body.items, message: null, source: 'suggest', suggesting: false });
      } catch {
        if (seq === suggestSeq.current) setSearch((s) => ({ ...s, suggesting: false }));
      }
    },
    [cancelSuggest, handleError],
  );

  /** Returns the keys that were added (for focusing their Quantity box). */
  const runSearch = useCallback(
    async (text: string): Promise<string[]> => {
      const q = text.trim();
      if (!q) return [];
      cancelSuggest();
      const seq = ++searchSeq.current;
      setSearch({ ...IDLE, busy: true, query: q });
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        const body = (await res.json().catch(() => null)) as (SearchResponse & ApiError) | null;
        const latest = seq === searchSeq.current;
        // A scanned code is never lost: fast scans overlap, and every exact hit is added even if a
        // newer search started meanwhile. Only the newest search may change the search box state.
        if (res.ok && body?.exact) {
          setProblem(null);
          dispatch({ type: 'add', items: body.items });
          if (latest) setSearch(IDLE);
          return body.items.map((i) => i.key);
        }
        if (!latest) return [];
        if (!res.ok || !body) {
          setSearch({ ...IDLE, query: q, message: handleError(res.status, body) });
          return [];
        }
        setProblem(null);
        setSearch({
          ...IDLE,
          source: 'search',
          query: q,
          results: body.items,
          message:
            body.items.length === 0 ? `Nothing found for “${q}”. Check the code or try words from the product name.` : null,
        });
        return [];
      } catch {
        if (seq !== searchSeq.current) return [];
        setProblem({ kind: 'network', message: 'The server cannot be reached.' });
        setSearch({ ...IDLE, query: q, message: 'The server cannot be reached. Check the internet connection.' });
        return [];
      }
    },
    [handleError, cancelSuggest],
  );

  /**
   * Add a product picked from the list. Codes are read again exactly from Shopify, so an old style
   * gets every size of its colour (a suggestion may show only some) and the prices are current.
   */
  const pickResult = useCallback(
    async (item: ResolvedItem): Promise<string[]> => {
      cancelSuggest();
      if (item.scanIdentifier) {
        const keys = await runSearch(item.scanIdentifier);
        if (keys.length > 0) return keys;
      }
      dispatch({ type: 'add', items: [item] });
      setSearch(IDLE);
      return [item.key];
    },
    [cancelSuggest, runSearch],
  );

  const closeResults = useCallback(() => {
    cancelSuggest();
    setSearch((s) => ({ ...s, results: null, message: null, source: null, suggesting: false }));
  }, [cancelSuggest]);

  // ---- list edits ------------------------------------------------------------------------

  const setQuantity = useCallback((key: string, value: string) => dispatch({ type: 'setQuantity', key, value }), []);
  const remove = useCallback((key: string) => dispatch({ type: 'remove', key }), []);
  const select = useCallback((key: string) => dispatch({ type: 'select', key }), []);
  const selectRelative = useCallback((delta: number) => dispatch({ type: 'selectRelative', delta }), []);
  const clear = useCallback(() => {
    dispatch({ type: 'clear' });
    setLastJob(null);
    setRestored(0);
  }, []);

  // ---- generate ----------------------------------------------------------------------------

  const fetchFile = useCallback(async (url: string, fileName: string, mime: string) => {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
    downloadFile(new Uint8Array(await res.arrayBuffer()), fileName, mime);
  }, []);

  const downloadJob = useCallback(
    async (job: PrintJobCreated, what: 'pdf' | 'csv' | 'both' = 'both') => {
      if (what !== 'csv') await fetchFile(job.pdfUrl, job.pdfFileName, 'application/pdf');
      if (what !== 'pdf') await fetchFile(job.csvUrl, job.csvFileName, 'text/csv;charset=utf-8');
    },
    [fetchFile],
  );

  const generate = useCallback(
    async (kind: PrintKind) => {
      const chosen = derived.filter((d) =>
        kind === 'test' ? d.status !== 'blocked' && d.status !== 'error' : d.status === 'ready',
      );
      if (chosen.length === 0) return;
      setBusy(kind);
      try {
        const res = await fetch('/api/print-jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind,
            label,
            items: chosen.map((d) => {
              const it = d.entry.item;
              return {
                scanIdentifier: it.scanIdentifier,
                quantity: kind === 'test' ? 1 : (d.quantity as number),
                shown: { productName: it.productName, color: it.color, size: it.size, ourPrice: it.ourPrice, mrp: it.mrp },
              };
            }),
          }),
        });
        const body = (await res.json().catch(() => null)) as (PrintJobCreated & PrintJobConflict & ApiError) | null;
        if (res.status === 409 && body?.details) {
          setConflict(body.details);
          return;
        }
        if (!res.ok || !body) {
          toast({
            tone: 'error',
            title: kind === 'test' ? 'Test print failed' : 'Could not generate',
            description: handleError(res.status, body),
          });
          return;
        }
        setProblem(null);
        setLastJob(body);
        await downloadJob(body, kind === 'test' ? 'pdf' : 'both');
        toast({
          tone: 'success',
          title:
            kind === 'test'
              ? `Test print PDF downloaded (${body.labelCount} pages)`
              : `Print PDF and CSV downloaded (${body.labelCount} label${body.labelCount === 1 ? '' : 's'})`,
          description: `Job #${body.jobId} saved. Print at Actual size / 100% on ${labelName(label)} labels.`,
        });
      } catch (e) {
        toast({ tone: 'error', title: 'Could not generate', description: e instanceof Error ? e.message : String(e) });
      } finally {
        setBusy(null);
      }
    },
    [derived, label, toast, handleError, downloadJob],
  );

  const acceptConflict = useCallback(() => {
    if (conflict) dispatch({ type: 'refresh', items: conflict.items });
    setConflict(null);
  }, [conflict]);

  /** Fallback: the list as a Phase 1 input CSV (open it in Upload CSV, or fix it in Excel first). */
  const downloadListCsv = useCallback(() => {
    const rows = state.entries.map((e, i) => toRawRow(e.item, i + 1, e.quantity === '' ? '' : e.quantity));
    downloadFile(toInputCsv(rows), listCsvFileName(fileStamp(new Date()), rows.length), 'text/csv;charset=utf-8');
    const blocked = state.entries.filter((e) => !isPrintable(e.item)).length;
    toast({
      tone: 'info',
      title: `List downloaded as CSV (${rows.length} product${rows.length === 1 ? '' : 's'})`,
      description:
        blocked > 0
          ? `Open it in Upload CSV. ${blocked} blocked product${blocked === 1 ? ' needs' : 's need'} the missing data typed in first.`
          : 'Open it in Upload CSV to print without Shopify.',
    });
  }, [state.entries, toast]);

  return {
    state,
    derived,
    summary,
    selected,
    preview,
    label,
    geometry,
    setLabel,
    fontsReady: fonts !== null,
    fontError,
    retryFonts,
    search,
    runSearch,
    suggest,
    pickResult,
    closeResults,
    setQuantity,
    remove,
    select,
    selectRelative,
    clear,
    busy,
    generate,
    conflict,
    acceptConflict,
    dismissConflict: () => setConflict(null),
    lastJob,
    downloadJob,
    downloadListCsv,
    problem,
    restored,
    dismissRestored: () => setRestored(0),
  };
}

export type SearchPrintModel = ReturnType<typeof useSearchPrint>;
