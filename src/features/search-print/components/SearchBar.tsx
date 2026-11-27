'use client';
import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Loader2, Plus, ScanBarcode, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { isPrintable, parentCode, type ResolvedItem } from '@/core/shopify';
import { cn } from '@/lib/utils/cn';
import type { SearchState } from '../hooks/useSearchPrint';
import { SEARCH_INPUT_ID, focusQuantity, rupees } from './format';

interface Props {
  search: SearchState;
  inList: (key: string) => boolean;
  onSearch: (q: string) => Promise<string[]>;
  onSuggest: (q: string) => void;
  onPick: (item: ResolvedItem) => Promise<string[]>;
  onClose: () => void;
}

/** Pause after the last key press before asking for suggestions. A scanner types a whole code
 *  and Enter well within this time, so scanning never opens the list. */
const SUGGEST_DELAY_MS = 280;

/** The part of `text` that matches `query` (case-insensitive), in bold. */
function Match({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-amber-100 px-0.5 text-inherit">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  );
}

/**
 * The scanner field. A scanner (QR or barcode) types the code and presses Enter: an exact match is added
 * straight away and the cursor jumps to its Quantity. While a person types, live suggestions from
 * Shopify appear (codes that start with the text, titles that contain the words); ↑ ↓ and Enter or a
 * click adds one. Enter without choosing still looks the typed text up exactly (scanner behaviour).
 */
export function SearchBar({ search, inList, onSearch, onSuggest, onPick, onClose }: Props) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  /** The person moved through the list with ↑ ↓ (then Enter adds that row instead of searching). */
  const [navigated, setNavigated] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const results = search.results;
  const open = results !== null && results.length > 0;
  const suggesting = search.source === 'suggest';

  // New results → highlight the first one again (derived during render, not in an effect).
  const [shownResults, setShownResults] = useState(results);
  if (shownResults !== results) {
    setShownResults(results);
    setActive(0);
    setNavigated(false);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const change = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    const q = value.trim();
    timer.current = setTimeout(() => onSuggest(q), q.length === 0 ? 0 : SUGGEST_DELAY_MS);
  };
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const submit = async () => {
    const q = text.trim();
    if (!q) return;
    if (timer.current) clearTimeout(timer.current);
    // Clear at once, like a till: a scanner may send the next code before this lookup returns.
    setText('');
    const added = await onSearch(q);
    // If the next code is already being typed or scanned, leave the field and the cursor alone.
    const input = document.getElementById(SEARCH_INPUT_ID) as HTMLInputElement | null;
    const idle = !input || input.value.trim() === '';
    if (!idle) return;
    if (added.length > 0) focusQuantity(added[0]);
    else setText(q); // a list to choose from, or nothing found: keep the words so they can be edited
  };

  const pick = async (item: ResolvedItem) => {
    if (timer.current) clearTimeout(timer.current);
    setText('');
    const keys = await onPick(item);
    const input = document.getElementById(SEARCH_INPUT_ID) as HTMLInputElement | null;
    if (keys[0] && (!input || input.value.trim() === '')) focusQuantity(keys[0]);
  };

  return (
    <div className="relative">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          // Suggestions: Enter adds the highlighted row only after ↑ ↓ (otherwise it is a scan/exact lookup).
          // Results of a search after Enter: Enter adds the highlighted row.
          const choose = open && results[active] && (suggesting ? navigated : text.trim() === search.query);
          if (choose) void pick(results[active]);
          else void submit();
        }}
        className="flex items-center gap-2"
      >
        <label htmlFor={SEARCH_INPUT_ID} className="sr-only">
          Scan a tag (QR or barcode), or type a SKU or product name
        </label>
        <div className="relative flex-1">
          <ScanBarcode
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-emerald-700"
            aria-hidden
          />
          <input
            id={SEARCH_INPUT_ID}
            value={text}
            onChange={(e) => change(e.target.value)}
            onBlur={() => onClose()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
                if (!open) setText('');
              } else if (open && e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => (navigated ? Math.min(results.length - 1, a + 1) : a));
                setNavigated(true);
              } else if (open && e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
                setNavigated(true);
              }
            }}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            role="combobox"
            aria-expanded={open}
            aria-controls="search-results"
            aria-activedescendant={open ? `search-result-${active}` : undefined}
            placeholder="Scan a tag, or type a SKU or product name, then Enter"
            className="h-12 w-full rounded-xl border border-slate-300 bg-white pr-24 pl-11 text-[15px] text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/15"
          />
          <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
            {search.busy || search.suggesting ? (
              <Loader2 className="mr-2 size-4 animate-spin text-slate-400" aria-label="Searching" />
            ) : text ? (
              <button
                type="button"
                onClick={() => {
                  setText('');
                  onClose();
                }}
                aria-label="Clear search"
                className="flex size-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="size-4" />
              </button>
            ) : null}
            <kbd className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 sm:inline-flex">
              <CornerDownLeft className="size-3" aria-hidden />
              Enter
            </kbd>
          </div>
        </div>
        <button
          type="submit"
          disabled={!text.trim()}
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
        >
          <Search className="size-4" aria-hidden />
          <span className="sr-only sm:not-sr-only">Find</span>
        </button>
      </form>

      {search.message && !open && (
        <p role="status" className="mt-2 rounded-lg bg-white px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">
          {search.message}
        </p>
      )}

      {open && (
        <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
            <span>
              {suggesting ? (
                <>
                  <span className="font-semibold text-emerald-700">Live from Shopify</span> · {results.length} suggestion
                  {results.length === 1 ? '' : 's'} for “{search.query}” · ↑ ↓ then Enter, or click
                </>
              ) : (
                <>
                  {results.length} match{results.length === 1 ? '' : 'es'} for “{search.query}” · ↑ ↓ to choose, Enter to add
                </>
              )}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded px-1.5 py-0.5 hover:bg-slate-100"
              aria-label="Close results"
            >
              Esc
            </button>
          </div>
          <ul id="search-results" ref={listRef} role="listbox" className="max-h-[min(60vh,420px)] overflow-y-auto py-1">
            {results.map((item, i) => {
              const added = inList(item.key);
              const printable = isPrintable(item);
              return (
                <li
                  key={item.key}
                  id={`search-result-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void pick(item);
                  }}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 px-4 py-2.5',
                    i === active ? 'bg-emerald-50' : 'hover:bg-slate-50',
                    !printable && !added && 'opacity-60',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">
                      <Match text={item.productName} query={search.query} />
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono text-slate-700">
                        {item.scanIdentifier ? (
                          <Match text={item.scanIdentifier} query={search.query} />
                        ) : (
                          <>
                            <Match text={parentCode(item.skus[0] ?? '')} query={search.query} />
                            <span className="ml-1 font-sans text-rose-600">no barcode</span>
                          </>
                        )}
                      </span>
                      {item.color && <span>{item.color}</span>}
                      {item.size && <span>{item.size}</span>}
                      {item.stock !== null && <span>{item.stock} in stock</span>}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-slate-900 tabular-nums">{rupees(item.ourPrice, true)}</p>
                    <p className="text-xs text-slate-400 tabular-nums">MRP {rupees(item.mrp)}</p>
                  </div>
                  <div className="w-24 shrink-0 text-right">
                    {added ? (
                      <Badge>In list</Badge>
                    ) : printable ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <Plus className="size-3.5" aria-hidden /> Add
                      </span>
                    ) : (
                      <Badge tone="danger">{item.blocked[0]}</Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
