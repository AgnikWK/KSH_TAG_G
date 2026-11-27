/**
 * Search & print list state (pure, unit-tested). An entry is one tag found in Shopify plus the
 * quantity staff typed. Prices are never edited here: they come from the server.
 */
import { MAX_JOB_LABELS } from '@/core/print/types';
import { isPrintable, toRawRow, type ResolvedItem } from '@/core/shopify';
import { MAX_COPIES_DIGITS, validateRow, type ValidateOptions, type ValidatedRow } from '@/core/tags';

export interface ListEntry {
  item: ResolvedItem;
  /** Quantity text as typed: '' (required, not yet typed) or digits. */
  quantity: string;
}

export interface ListState {
  entries: ListEntry[];
  selectedKey: string | null;
  /** Briefly highlighted row (just added, or scanned again). */
  flashKey: string | null;
}

export const initialListState: ListState = { entries: [], selectedKey: null, flashKey: null };

export type ListAction =
  | { type: 'add'; items: ResolvedItem[] }
  | { type: 'setQuantity'; key: string; value: string }
  | { type: 'remove'; key: string }
  | { type: 'clear' }
  | { type: 'select'; key: string }
  | { type: 'selectRelative'; delta: number }
  | { type: 'unflash' }
  | { type: 'refresh'; items: Record<string, ResolvedItem | null> }
  | { type: 'restore'; entries: ListEntry[] };

export const NOT_FOUND = 'Not found in Shopify any more';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Quantity box: digits only, no leading zeros, at most 3 digits ("011" → "11"). "0" stays so it can be flagged. */
export function sanitizeQuantity(text: string): string {
  const digits = text.replace(/\D/g, '');
  if (digits === '') return '';
  return digits.replace(/^0+(?=\d)/, '').slice(0, MAX_COPIES_DIGITS);
}

export function listReducer(state: ListState, action: ListAction): ListState {
  switch (action.type) {
    case 'add': {
      if (action.items.length === 0) return state;
      const entries = [...state.entries];
      let focus: string | null = null;
      for (const item of action.items) {
        const existing = entries.find((e) => same(e.item.key, item.key));
        if (existing) {
          focus ??= existing.item.key;
          continue;
        }
        entries.push({ item, quantity: '' });
        focus ??= item.key;
      }
      return { entries, selectedKey: focus ?? state.selectedKey, flashKey: focus };
    }
    case 'setQuantity':
      return {
        ...state,
        entries: state.entries.map((e) => (e.item.key === action.key ? { ...e, quantity: sanitizeQuantity(action.value) } : e)),
      };
    case 'remove': {
      const i = state.entries.findIndex((e) => e.item.key === action.key);
      if (i < 0) return state;
      const entries = state.entries.filter((_, j) => j !== i);
      const selectedKey =
        state.selectedKey === action.key ? (entries[Math.min(i, entries.length - 1)]?.item.key ?? null) : state.selectedKey;
      return { ...state, entries, selectedKey, flashKey: null };
    }
    case 'clear':
      return initialListState;
    case 'select':
      return { ...state, selectedKey: action.key };
    case 'selectRelative': {
      if (state.entries.length === 0) return state;
      const i = state.entries.findIndex((e) => e.item.key === state.selectedKey);
      const next = Math.min(state.entries.length - 1, Math.max(0, (i < 0 ? 0 : i) + action.delta));
      return { ...state, selectedKey: state.entries[next].item.key };
    }
    case 'unflash':
      return state.flashKey === null ? state : { ...state, flashKey: null };
    case 'refresh':
      // After a 409: show Shopify's current data. Keys stay the same (they are the scanned codes).
      return {
        ...state,
        entries: state.entries.map((e) => {
          if (!(e.item.scanIdentifier in action.items)) return e;
          const fresh = action.items[e.item.scanIdentifier];
          if (fresh === null) return { ...e, item: { ...e.item, blocked: [NOT_FOUND] } };
          return { ...e, item: { ...fresh, key: e.item.key } };
        }),
      };
    case 'restore':
      return { entries: action.entries, selectedKey: action.entries[0]?.item.key ?? null, flashKey: null };
  }
}

// ---- derived values ----------------------------------------------------------------------

export type EntryStatus = 'ready' | 'needs-qty' | 'bad-qty' | 'blocked' | 'error';

export interface DerivedEntry {
  entry: ListEntry;
  status: EntryStatus;
  /** Blocked reasons or label errors. */
  reasons: string[];
  /** Validated Phase 1 row (for the preview); null when blocked. */
  row: ValidatedRow | null;
  quantity: number | null;
}

export function deriveEntry(entry: ListEntry, index: number, opts: ValidateOptions): DerivedEntry {
  const { item } = entry;
  if (!isPrintable(item)) return { entry, status: 'blocked', reasons: item.blocked, row: null, quantity: null };
  const row = validateRow(
    toRawRow(item, index + 1, entry.quantity === '' || entry.quantity === '0' ? '1' : entry.quantity),
    item.key,
    opts,
  );
  if (row.status === 'error') return { entry, status: 'error', reasons: row.errors, row, quantity: null };
  const n = entry.quantity === '' ? null : Number(entry.quantity);
  if (n === null) return { entry, status: 'needs-qty', reasons: [], row, quantity: null };
  if (!Number.isInteger(n) || n < 1 || n > 999)
    return { entry, status: 'bad-qty', reasons: ['Quantity must be 1–999'], row, quantity: null };
  return { entry, status: 'ready', reasons: [], row, quantity: n };
}

export interface ListSummary {
  products: number;
  ready: number;
  labels: number;
  blocked: number;
  /** Printable entries without a valid quantity yet. */
  missingQty: number;
  canGenerate: boolean;
  canTest: boolean;
  tooMany: boolean;
}

export function summariseList(derived: readonly DerivedEntry[]): ListSummary {
  const ready = derived.filter((d) => d.status === 'ready');
  const labels = ready.reduce((a, d) => a + (d.quantity ?? 0), 0);
  const missingQty = derived.filter((d) => d.status === 'needs-qty' || d.status === 'bad-qty').length;
  const printable = derived.filter((d) => d.status !== 'blocked' && d.status !== 'error').length;
  const tooMany = labels > MAX_JOB_LABELS;
  return {
    products: derived.length,
    ready: ready.length,
    labels,
    blocked: derived.filter((d) => d.status === 'blocked' || d.status === 'error').length,
    missingQty,
    canGenerate: ready.length > 0 && missingQty === 0 && !tooMany,
    canTest: printable > 0,
    tooMany,
  };
}
