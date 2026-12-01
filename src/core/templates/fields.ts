/**
 * Dynamic values a template can print: the KSH fields, values worked out from them, and any extra
 * column of the uploaded file (`x:Brand`). Formats are a fixed list: no expressions, no code.
 */
import { MONTHS, formatMrp, formatRupees } from '../tags/layout/draw-ops';
import { roundRupees } from '../tags/csv/validate';
import type { TagData } from '../tags/types';

export type FieldKind = 'text' | 'money' | 'number' | 'date';

export interface FieldDef {
  id: string;
  label: string;
  kind: FieldKind;
}

export const FIELDS: readonly FieldDef[] = [
  { id: 'scanIdentifier', label: 'Scan code', kind: 'text' },
  { id: 'productName', label: 'Product name', kind: 'text' },
  { id: 'color', label: 'Color', kind: 'text' },
  { id: 'size', label: 'Size', kind: 'text' },
  { id: 'mrp', label: 'MRP', kind: 'money' },
  { id: 'ourPrice', label: 'Our price', kind: 'money' },
  { id: 'youSave', label: 'You save', kind: 'money' },
  { id: 'savePercent', label: 'You save %', kind: 'number' },
  { id: 'mfd', label: 'Mfd month', kind: 'date' },
];

const BY_ID = new Map(FIELDS.map((f) => [f.id, f]));
const EXTRA_PREFIX = 'x:';

export const extraFieldId = (column: string) => `${EXTRA_PREFIX}${column}`;
export const isExtraField = (id: string) => id.startsWith(EXTRA_PREFIX) && id.length > EXTRA_PREFIX.length;
export const extraColumn = (id: string) => id.slice(EXTRA_PREFIX.length);

export function fieldDef(id: string): FieldDef | null {
  if (isExtraField(id)) return { id, label: extraColumn(id), kind: 'text' };
  return BY_ID.get(id) ?? null;
}

export interface FormatDef {
  id: string;
  label: string;
}

/** Formats besides the default ('') one. */
export const FORMATS: Record<FieldKind, readonly FormatDef[]> = {
  text: [
    { id: 'upper', label: 'UPPER CASE' },
    { id: 'lower', label: 'lower case' },
  ],
  money: [
    { id: 'rs0', label: '₹595' },
    { id: 'rs2', label: '₹595.00' },
    { id: 'n0', label: '595' },
    { id: 'n2', label: '595.00' },
  ],
  number: [{ id: 'pct', label: '50%' }],
  date: [
    { id: 'mon-yy', label: 'Nov-26' },
    { id: 'mon-yyyy', label: 'Nov 2026' },
    { id: 'mm/yyyy', label: '11/2026' },
  ],
};

export function isFormatFor(kind: FieldKind, format: string): boolean {
  return FORMATS[kind].some((f) => f.id === format);
}

function money(n: number, format: string): string {
  switch (format) {
    case 'rs0':
      return formatRupees(roundRupees(n));
    case 'n0':
      return String(roundRupees(n));
    case 'n2':
      return n.toFixed(2);
    default:
      return formatMrp(n);
  }
}

function monthText(d: Date, format: string): string {
  const m = d.getMonth();
  const y = d.getFullYear();
  if (format === 'mon-yyyy') return `${MONTHS[m]} ${y}`;
  if (format === 'mm/yyyy') return `${String(m + 1).padStart(2, '0')}/${y}`;
  return `${MONTHS[m]}-${String(y).slice(-2)}`;
}

function textCase(v: string, format: string): string {
  return format === 'upper' ? v.toUpperCase() : format === 'lower' ? v.toLowerCase() : v;
}

/** Text of a field for one tag. Null = the field does not exist for this data (unknown, or a missing column). */
export function fieldText(id: string, format: string, tag: TagData, when: Date): string | null {
  if (isExtraField(id)) {
    const col = extraColumn(id);
    return tag.extra && Object.hasOwn(tag.extra, col) ? textCase(tag.extra[col], format) : null;
  }
  switch (id) {
    case 'scanIdentifier':
    case 'productName':
    case 'color':
    case 'size':
      return textCase(tag[id], format);
    case 'mrp':
      return money(tag.mrp, format || 'rs2');
    case 'ourPrice':
      return money(tag.ourPrice, format || 'rs0');
    case 'youSave':
      return money(tag.youSave, format || 'rs0');
    case 'savePercent': {
      const pct = String(Math.floor((tag.youSave / tag.mrp) * 100));
      return format === 'pct' ? `${pct}%` : pct;
    }
    case 'mfd':
      return monthText(when, format);
    default:
      return null;
  }
}

/** Has something to print (used by "show only if"). A saving of 0 counts as empty. */
export function hasValue(id: string, tag: TagData, when: Date): boolean {
  if (id === 'youSave' || id === 'savePercent') return tag.youSave > 0;
  return (fieldText(id, '', tag, when) ?? '').trim() !== '';
}
