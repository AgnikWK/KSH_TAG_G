/**
 * Golden record of the Classic tag, taken before Template Studio. It must never change by accident:
 * printed tags and History re-downloads depend on it. Update it only for a wanted design change.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { expandTags } from '@/core/tags/csv/expand';
import { parseTagCsv } from '@/core/tags/csv/parse';
import { CODE128_VALIDATION, validateRows, validationFor } from '@/core/tags/csv/validate';
import { LABEL_PRESETS, labelGeometry, type LabelSpec } from '@/core/tags/label/label';
import { CODE128_STANDARD_GEOMETRY, layoutTag } from '@/core/tags/layout/tag-layout';
import { renderTagsPdf } from '@/core/tags/pdf/render-pdf';
import { fonts, header, metrics, readSample } from '../helpers/fixtures';

const DATE = new Date(2026, 10, 27);
const SAMPLE = [
  ...parseTagCsv(readSample('ksh_tags_sample_input.csv')).rows,
  ...parseTagCsv([header, `LONG-1,${'Very long product name '.repeat(6)},Navy,12-18M,1999.5,999.5,1`].join('\n')).rows,
];
const LABELS: LabelSpec[] = LABEL_PRESETS.flatMap((p) =>
  (['horizontal', 'vertical'] as const).map((orientation) => ({ widthMm: p.widthMm, lengthMm: p.lengthMm, orientation })),
);

const hash = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x)))
    .digest('hex')
    .slice(0, 24);

describe('Classic tag golden record', () => {
  it('drawing instructions are unchanged on every label size', () => {
    const out: Record<string, string[]> = {};
    for (const label of LABELS) {
      const g = labelGeometry(label);
      out[`${label.widthMm}x${label.lengthMm} ${label.orientation}`] = validateRows(SAMPLE, validationFor(label)).map((r) =>
        r.tag ? `${r.raw.scanIdentifier} ${hash(layoutTag(r.tag, metrics, g, DATE))}` : `${r.raw.scanIdentifier} ${r.errors}`,
      );
    }
    out['code128 reference'] = validateRows(SAMPLE, CODE128_VALIDATION).map((r) =>
      r.tag ? `${r.raw.scanIdentifier} ${hash(layoutTag(r.tag, metrics, CODE128_STANDARD_GEOMETRY, DATE))}` : `${r.errors}`,
    );
    expect(out).toMatchSnapshot();
  });

  it('the PDF drawing streams are unchanged', async () => {
    const out: Record<string, string> = {};
    for (const label of LABELS) {
      const tags = expandTags(validateRows(SAMPLE, validationFor(label)), 1);
      const doc = await PDFDocument.load(
        await renderTagsPdf(tags, { mode: 'print', fonts, metrics, label, date: DATE, title: 'golden' }),
      );
      const h = createHash('sha256');
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        if (!(obj instanceof PDFRawStream)) continue;
        // Page content and tag XObjects only; embedded fonts are covered by the files themselves.
        const text = Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1');
        if (/^(q\b|[\d.]+ g\b)/.test(text)) h.update(text);
      }
      out[`${label.widthMm}x${label.lengthMm} ${label.orientation}`] = `${doc.getPageCount()} ${h.digest('hex').slice(0, 24)}`;
    }
    expect(out).toMatchSnapshot();
  });
});
