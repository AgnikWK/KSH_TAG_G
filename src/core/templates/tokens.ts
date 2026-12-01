/** `{{field}}` / `{{field|format}}` placeholders inside template text. */
import type { TagData } from '../tags/types';
import { fieldDef, fieldText, isFormatFor } from './fields';

export type Part = { kind: 'text'; text: string } | { kind: 'field'; id: string; format: string; raw: string };

const TOKEN = /\{\{([^{}|]+)(?:\|([^{}|]*))?\}\}/g;

export function parseContent(content: string): Part[] {
  const out: Part[] = [];
  let last = 0;
  for (const m of content.matchAll(TOKEN)) {
    if (m.index > last) out.push({ kind: 'text', text: content.slice(last, m.index) });
    out.push({ kind: 'field', id: m[1].trim(), format: (m[2] ?? '').trim(), raw: m[0] });
    last = m.index + m[0].length;
  }
  if (last < content.length) out.push({ kind: 'text', text: content.slice(last) });
  return out;
}

export const token = (id: string, format = '') => (format ? `{{${id}|${format}}}` : `{{${id}}}`);

/** Field ids used in the text, each once. */
export function usedFields(content: string): string[] {
  return [...new Set(parseContent(content).flatMap((p) => (p.kind === 'field' ? [p.id] : [])))];
}

/** Placeholders that can never work: unknown field, or a format the field does not have. */
export function badTokens(content: string): string[] {
  return parseContent(content).flatMap((p) => {
    if (p.kind !== 'field') return [];
    const def = fieldDef(p.id);
    return def && (p.format === '' || isFormatFor(def.kind, p.format)) ? [] : [p.raw];
  });
}

export interface Bound {
  text: string;
  /** Fields this data does not have (unknown, or a column missing from the file). */
  missing: string[];
}

export function bindContent(content: string, tag: TagData, when: Date): Bound {
  const missing: string[] = [];
  const text = parseContent(content)
    .map((p) => {
      if (p.kind === 'text') return p.text;
      const v = fieldText(p.id, p.format, tag, when);
      if (v === null) {
        missing.push(p.id);
        return '';
      }
      // A value never adds lines or tabs of its own.
      return v.replace(/[\r\n\t]+/g, ' ');
    })
    .join('');
  return { text, missing };
}
