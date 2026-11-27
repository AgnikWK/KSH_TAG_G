/**
 * Code round-trip: rasterise exactly what the PDF draws at printer resolution (1 px = 1 dot at
 * 300 dpi) and decode it with ZXing. The decoded text must equal the ScanIdentifier.
 * Tags print a QR code on every label; the old Code 128 bars are still checked for the library.
 */
import { describe, expect, it } from 'vitest';
import { DOT_MM } from '@/core/tags/barcode/code128';
import { expandTags } from '@/core/tags/csv/expand';
import { CODE128_VALIDATION, validateRow, validateRows, validationFor } from '@/core/tags/csv/validate';
import { parseTagCsv } from '@/core/tags/csv/parse';
import { LABEL_PRESETS, labelGeometry, type LabelSpec } from '@/core/tags/label/label';
import { CODE128_STANDARD_GEOMETRY, layoutTag, type BarsOp, type MatrixOp } from '@/core/tags/layout/tag-layout';
import type { TagData } from '@/core/tags/types';
import { barsToPng, decodeMatrixOp, decodePng } from '../helpers/barcode-raster';
import { metrics, readSample } from '../helpers/fixtures';

const SAMPLE = parseTagCsv(readSample('ksh_tags_sample_input.csv')).rows;

function barsOf(tag: TagData): BarsOp {
  return layoutTag(tag, metrics, CODE128_STANDARD_GEOMETRY).ops.find((o): o is BarsOp => o.kind === 'bars')!;
}

const LABELS: LabelSpec[] = LABEL_PRESETS.flatMap((p) => [
  { widthMm: p.widthMm, lengthMm: p.lengthMm, orientation: 'horizontal' as const },
  { widthMm: p.widthMm, lengthMm: p.lengthMm, orientation: 'vertical' as const },
]);

describe.each(LABELS.map((l) => [`${l.widthMm}×${l.lengthMm} ${l.orientation}`, l] as const))(
  'printed QR decodes back to the ScanIdentifier on %s',
  (_, label) => {
    const g = labelGeometry(label);
    const tags = expandTags(validateRows(SAMPLE, validationFor(label)), 1);
    it('every sample code is printable and its QR decodes', () => {
      expect(tags).toHaveLength(20);
      for (const tag of tags) {
        const ops = layoutTag(tag, metrics, g).ops;
        expect(ops.some((o) => o.kind === 'bars')).toBe(false);
        const qr = ops.find((o): o is MatrixOp => o.kind === 'matrix')!;
        expect(decodeMatrixOp(qr)).toBe(tag.scanIdentifier);
      }
    });
  },
);

describe('old Code 128 bars (library, no longer printed) decode back to the ScanIdentifier', () => {
  const tags = expandTags(validateRows(SAMPLE, CODE128_VALIDATION), 1);

  it.each(tags.map((t) => [t.scanIdentifier, t] as const))('%s', (code, tag) => {
    const op = barsOf(tag);
    // Every bar is a whole number of printer dots.
    for (const [dx, w] of op.bars) {
      expect(Math.abs(dx / DOT_MM - Math.round(dx / DOT_MM))).toBeLessThan(1e-6);
      expect(Math.abs(w / DOT_MM - Math.round(w / DOT_MM))).toBeLessThan(1e-6);
    }
    expect(decodePng(barsToPng(op))).toBe(code);
  });

  it.each(['abc def', 'A-1/2+3%', '1234567890', 'MiXeD_case.09'])('other printable values: %s', (code) => {
    const tag = validateRow(
      {
        line: 2,
        scanIdentifier: code,
        productName: 'X',
        color: '',
        size: '',
        mrp: '10',
        ourPrice: '5',
        copies: '1',
      },
      undefined,
      CODE128_VALIDATION,
    ).tag!;
    expect(decodePng(barsToPng(barsOf(tag)))).toBe(code);
  });
});
