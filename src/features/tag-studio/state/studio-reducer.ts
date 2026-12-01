/**
 * Tag Studio state as a pure reducer (no React, no DOM) so every transition is unit-tested.
 */
import {
  DEFAULT_LABEL,
  TEMPLATE_VALIDATION,
  parseTagCsv,
  parseTagTable,
  revalidate,
  sameLabel,
  sanitizeCopiesInput,
  validateRows,
  validationFor,
  withCopies,
  type LabelSpec,
  type RowStatus,
  type ValidatedRow,
} from '@/core/tags';
import { applyTemplate, type CompileContext, type TemplateDoc } from '@/core/templates';

export type RowFilter = 'all' | RowStatus;

export interface ActiveTemplate {
  /** Built-in or draft id, to remember the choice. */
  key: string;
  doc: TemplateDoc;
  ctx: CompileContext;
}

export interface StudioSource {
  name: string;
  isSample: boolean;
}

export interface StudioState {
  source: StudioSource | null;
  rows: ValidatedRow[];
  /** Goes up with every load or clear, so an old Undo cannot put a row into another file's list. */
  sourceKey: number;
  /** Problems with the file as a whole; when set, no rows are shown. */
  fileErrors: string[];
  /** Non-blocking note about the file (e.g. it was not UTF-8). */
  notice: string | null;
  selectedId: string | null;
  filter: RowFilter;
  /** Extra columns of the file (custom templates can print them). */
  extraColumns: string[];
  /** The custom template in use; null = Classic. Kept like the label. */
  template: ActiveTemplate | null;
  /** Label size + orientation of Classic (a template has its own). Kept when another file is loaded or the list is cleared. */
  label: LabelSpec;
}

export type StudioAction =
  | {
      type: 'loaded';
      name: string;
      /** CSV text, or the cell table of an Excel sheet. */
      content: { kind: 'csv'; text: string } | { kind: 'table'; rows: string[][] };
      isSample?: boolean;
      notice?: string;
    }
  | { type: 'loadFailed'; name: string; error: string }
  | { type: 'setCopies'; id: string; value: string }
  | { type: 'setAllCopies'; value: string }
  | { type: 'remove'; id: string }
  /** Undo of `remove`: puts the row back at its place in the file. */
  | { type: 'restore'; row: ValidatedRow; sourceKey: number }
  | { type: 'select'; id: string }
  | { type: 'selectRelative'; delta: number }
  | { type: 'setFilter'; filter: RowFilter }
  | { type: 'setLabel'; label: LabelSpec }
  | { type: 'setTemplate'; template: ActiveTemplate | null }
  | { type: 'clear' };

export const initialStudioState: StudioState = {
  source: null,
  rows: [],
  sourceKey: 0,
  fileErrors: [],
  notice: null,
  selectedId: null,
  filter: 'all',
  extraColumns: [],
  template: null,
  label: DEFAULT_LABEL,
};

export function visibleRows(state: Pick<StudioState, 'rows' | 'filter'>): ValidatedRow[] {
  return state.filter === 'all' ? state.rows : state.rows.filter((r) => r.status === state.filter);
}

export function selectedRow(state: Pick<StudioState, 'rows' | 'selectedId'>): ValidatedRow | null {
  return state.rows.find((r) => r.id === state.selectedId) ?? null;
}

function firstSelectable(rows: ValidatedRow[]): string | null {
  return (rows.find((r) => r.status === 'ready') ?? rows[0])?.id ?? null;
}

/** How rows are checked: Classic needs its QR to fit the label, a template checks its own codes. */
function checksFor(state: Pick<StudioState, 'label' | 'template'>) {
  const t = state.template;
  return t
    ? { opts: TEMPLATE_VALIDATION, check: (r: ValidatedRow) => applyTemplate(r, t.doc, t.ctx) }
    : { opts: validationFor(state.label), check: (r: ValidatedRow) => r };
}

function recheck(state: StudioState): StudioState {
  const { opts, check } = checksFor(state);
  return { ...state, rows: state.rows.map((r) => check(revalidate(r, opts))) };
}

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  const fresh: StudioState = {
    ...initialStudioState,
    label: state.label,
    template: state.template,
    sourceKey: state.sourceKey + 1,
  };
  const { opts, check } = checksFor(state);
  switch (action.type) {
    case 'loaded': {
      const parsed = action.content.kind === 'csv' ? parseTagCsv(action.content.text) : parseTagTable(action.content.rows);
      const source = { name: action.name, isSample: action.isSample ?? false };
      if (parsed.fileErrors.length > 0) {
        return { ...fresh, source, fileErrors: parsed.fileErrors, notice: action.notice ?? null };
      }
      const rows = validateRows(parsed.rows, opts).map(check);
      if (rows.length === 0) {
        return {
          ...fresh,
          source,
          fileErrors: ['No product rows found. Fill at least one row under the header row.'],
        };
      }
      return {
        ...fresh,
        source,
        rows,
        extraColumns: parsed.extraColumns,
        notice: action.notice ?? null,
        selectedId: firstSelectable(rows),
      };
    }

    case 'loadFailed':
      return { ...fresh, source: { name: action.name, isSample: false }, fileErrors: [action.error] };

    case 'setCopies': {
      const value = sanitizeCopiesInput(action.value);
      return {
        ...state,
        rows: state.rows.map((r) => (r.id === action.id ? check(withCopies(r, value, opts)) : r)),
      };
    }

    case 'setAllCopies': {
      const value = sanitizeCopiesInput(action.value);
      if (value === '') return state;
      return { ...state, rows: state.rows.map((r) => check(withCopies(r, value, opts))) };
    }

    case 'remove': {
      const index = state.rows.findIndex((r) => r.id === action.id);
      if (index === -1) return state;
      const next = { ...state, rows: state.rows.filter((r) => r.id !== action.id) };
      // Nothing left under this filter (e.g. the last error was removed): show all rows again.
      if (visibleRows(next).length === 0) next.filter = 'all';
      if (state.selectedId === action.id) {
        // The row that moves into the removed row's place, or the one above at the end of the list.
        const shown = visibleRows(next);
        const after = new Set(state.rows.slice(index + 1).map((r) => r.id));
        next.selectedId = (shown.find((r) => after.has(r.id)) ?? shown.at(-1))?.id ?? null;
      }
      return next;
    }

    case 'restore': {
      if (action.sourceKey !== state.sourceKey || state.rows.some((r) => r.id === action.row.id)) return state;
      // The label size may have changed since the row was removed.
      const row = check(revalidate(action.row, opts));
      const at = state.rows.findIndex((r) => r.raw.line > row.raw.line);
      const rows = at === -1 ? [...state.rows, row] : [...state.rows.slice(0, at), row, ...state.rows.slice(at)];
      const filter = state.filter === 'all' || state.filter === row.status ? state.filter : 'all';
      return { ...state, rows, filter, selectedId: row.id };
    }

    case 'select':
      return state.rows.some((r) => r.id === action.id) ? { ...state, selectedId: action.id } : state;

    case 'selectRelative': {
      const rows = visibleRows(state);
      if (rows.length === 0) return state;
      const index = rows.findIndex((r) => r.id === state.selectedId);
      const next = index === -1 ? 0 : Math.min(rows.length - 1, Math.max(0, index + action.delta));
      return { ...state, selectedId: rows[next].id };
    }

    case 'setFilter': {
      const next = { ...state, filter: action.filter };
      const rows = visibleRows(next);
      // Keep the selection if it is still visible; otherwise select the first visible row.
      if (!rows.some((r) => r.id === state.selectedId)) next.selectedId = rows[0]?.id ?? state.selectedId;
      return next;
    }

    case 'setLabel': {
      if (sameLabel(action.label, state.label)) return state;
      // Every row is checked again: a code can fit one label and be too long for another.
      return recheck({ ...state, label: action.label });
    }

    case 'setTemplate':
      return recheck({ ...state, template: action.template });

    case 'clear':
      return fresh;

    default:
      return state;
  }
}
