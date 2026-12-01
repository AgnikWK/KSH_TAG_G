/**
 * Ready-made templates. They work without login or database, and are starting points for new ones.
 * The original Classic tag (qr-tag-layout.ts) is not here: it stays in code and fits every label size.
 */
import type { LabelSpec } from '../tags/label/label';
import { QR_TAG_MFG, QR_TAG_ORIGIN, STORE_NAME } from '../tags/layout/qr-tag-layout';
import { SCHEMA_VERSION, makeElement, parseTemplate, type TemplateDoc } from './schema';

export interface BuiltinTemplate {
  id: string;
  description: string;
  doc: TemplateDoc;
}

type Input = Parameters<typeof makeElement>[0];
/** An element without its id (one type at a time, so each keeps its own properties). */
type Part = Input extends infer E ? (E extends Input ? Omit<E, 'id'> : never) : never;

const SMALL: LabelSpec = { widthMm: 51, lengthMm: 32, orientation: 'horizontal' };
const MEDIUM: LabelSpec = { widthMm: 100, lengthMm: 50, orientation: 'horizontal' };
const LEGAL = `${QR_TAG_MFG}  |  ${QR_TAG_ORIGIN}`;

function builtin(slug: string, name: string, description: string, label: LabelSpec, elements: Array<Part>): BuiltinTemplate {
  const r = parseTemplate({
    schemaVersion: SCHEMA_VERSION,
    name,
    label,
    elements: elements.map((e, i) => ({ ...e, id: `e${i + 1}` })),
  });
  if (!r.ok) throw new Error(`Built-in template ${slug}: ${r.error}`);
  return { id: `builtin-${slug}`, description, doc: r.doc };
}

const text = (name: string, content: string, x: number, y: number, w: number, h: number, sizePt: number, more: object = {}) =>
  ({ type: 'text', name, content, x, y, w, h, sizePt, ...more }) as Part;
const qr = (x: number, y: number, side: number): Part => ({ type: 'code', name: 'QR code', x, y, w: side, h: side });
const rule = (x: number, y: number, w: number, strokePt = 0.5): Part => ({
  type: 'line',
  name: 'Line',
  x,
  y,
  w,
  h: 0.6,
  strokePt,
});

const smallFooter = [
  text('Code text', '{{scanIdentifier}}', 2.2, 25.75, 46.6, 2.3, 6, { bold: true, align: 'center', minSizePt: 4.5 }),
  text('Legal line', LEGAL, 2.2, 28.8, 46.6, 1.6, 4.2, { align: 'center', minSizePt: 3.4 }),
];

export const BUILTIN_TEMPLATES: readonly BuiltinTemplate[] = [
  builtin('classic-copy', 'Classic (editable)', 'The Classic QR tag as a template you can change.', SMALL, [
    text('Store name', STORE_NAME, 2.2, 2.2, 46.6, 2, 5.2, { bold: true, tracking: 0.6 }),
    rule(2.2, 4.4, 46.6),
    text('Product name', '{{productName}}', 2.2, 5.9, 46.6, 2.5, 7, { bold: true, minSizePt: 5 }),
    qr(0.3, 8.45, 17.3),
    text('Size', 'Size: {{size}}', 18, 9.5, 30.8, 2.1, 5.6, { bold: true, showIf: 'size' }),
    text('MRP', 'MRP {{mrp}}', 18, 11.9, 30.8, 2, 5.5, { strike: true }),
    text('Tax line', '(Incl. of all taxes)', 18, 14.2, 30.8, 1.6, 4.2, { minSizePt: 3.6 }),
    text('Our price', '{{ourPrice}}', 18, 16.2, 30.8, 4.8, 13, { bold: true, minSizePt: 9 }),
    text('Mfd', 'Mfd: {{mfd}}', 18, 21.5, 30.8, 1.8, 4.6),
    ...smallFooter,
  ]),
  builtin('big-price', 'Big price', 'A very large price, with the saving in a black band.', SMALL, [
    text('Product name', '{{productName}}', 2.2, 2.2, 46.6, 2.6, 7, { bold: true, minSizePt: 5 }),
    rule(2.2, 5, 46.6),
    qr(0.3, 8.45, 17.3),
    text('Our price', '{{ourPrice}}', 18, 6.4, 30.8, 7.9, 22, { bold: true, minSizePt: 12 }),
    text('MRP', 'MRP {{mrp}}', 18, 14.6, 30.8, 2, 5.5, { strike: true }),
    text('Tax line', '(Incl. of all taxes)   Mfd: {{mfd}}', 18, 16.9, 30.8, 1.6, 4.2, { minSizePt: 3.4 }),
    { type: 'rect', name: 'Saving band', x: 18, y: 19.2, w: 30.8, h: 4, fill: 'black', strokePt: 0, showIf: 'youSave' },
    text('You save', 'YOU SAVE {{youSave}}  ({{savePercent|pct}})', 18.6, 19.4, 29.6, 3.6, 7, {
      bold: true,
      color: 'white',
      align: 'center',
      valign: 'middle',
      showIf: 'youSave',
    }),
    ...smallFooter,
  ]),
  builtin('minimal', 'Minimal QR', 'QR, name and prices. Nothing else.', SMALL, [
    qr(0.3, 0.6, 22.4),
    text('Product name', '{{productName}}', 23.4, 2.6, 25.4, 5.4, 7, { bold: true, fit: 'wrap', minSizePt: 5 }),
    text('Our price', '{{ourPrice}}', 23.4, 9, 25.4, 6, 17, { bold: true, minSizePt: 10 }),
    text('MRP', 'MRP {{mrp}}', 23.4, 15.6, 25.4, 2.1, 5.5, { strike: true }),
    text('Tax line', '(Incl. of all taxes)', 23.4, 18, 25.4, 1.6, 4.2, { minSizePt: 3.4 }),
    text('Code text', '{{scanIdentifier}}', 2.2, 24.2, 46.6, 2.2, 5.5, { align: 'center' }),
    text('Legal line', LEGAL, 2.2, 28.4, 46.6, 1.6, 4.2, { align: 'center', minSizePt: 3.4 }),
  ]),
  builtin('size-first', 'Size first', 'The size stands out, for racks sorted by size.', SMALL, [
    text('Store name', STORE_NAME, 2.2, 2.2, 46.6, 2, 5.2, { bold: true, tracking: 0.6 }),
    rule(2.2, 4.4, 46.6),
    text('Product name', '{{productName}}', 2.2, 5.9, 46.6, 2.5, 6.5, { minSizePt: 5 }),
    qr(0.3, 8.45, 17.3),
    { type: 'rect', name: 'Size box', x: 18, y: 9.4, w: 30.8, h: 5.6, fill: 'none', strokePt: 1, showIf: 'size' },
    text('Size', '{{size|upper}}', 18.8, 9.8, 29.2, 4.8, 12, {
      bold: true,
      align: 'center',
      valign: 'middle',
      minSizePt: 6,
      showIf: 'size',
    }),
    text('Our price', '{{ourPrice}}', 18, 15.8, 16, 4.6, 12, { bold: true, minSizePt: 8 }),
    text('MRP', 'MRP {{mrp}}', 34.5, 16, 14.3, 2, 5.2, { strike: true, align: 'right' }),
    text('Tax line', '(Incl. of all taxes)', 34.5, 18.3, 14.3, 1.6, 4, { align: 'right', minSizePt: 3.4 }),
    text('Mfd', 'Mfd: {{mfd}}   {{color}}', 18, 21.5, 30.8, 1.8, 4.6),
    ...smallFooter,
  ]),
  builtin('shelf-code128', 'Shelf label (line barcode)', 'A wide label with a Code 128 barcode.', MEDIUM, [
    text('Store name', STORE_NAME, 4, 3, 60, 3, 8, { bold: true, tracking: 0.8 }),
    text('Mfd', 'Mfd: {{mfd}}', 66, 3, 30, 3, 7, { align: 'right' }),
    rule(4, 6.8, 92, 0.8),
    text('Product name', '{{productName}}', 4, 8.2, 54, 10, 13, { bold: true, fit: 'wrap', minSizePt: 8 }),
    text('Size', '{{color}}  {{size}}', 4, 18.6, 54, 3.2, 8),
    text('Our price', '{{ourPrice}}', 60, 8, 36, 9.8, 26, { bold: true, align: 'right', minSizePt: 16 }),
    text('MRP', 'MRP {{mrp}} (Incl. of all taxes)', 60, 18.4, 36, 3.2, 7.5, { align: 'right' }),
    { type: 'code', name: 'Barcode', symbology: 'code128', x: 2, y: 23.2, w: 96, h: 14 },
    text('Code text', '{{scanIdentifier}}', 4, 38.6, 92, 3.6, 9, { bold: true, align: 'center' }),
    text('Legal line', LEGAL, 4, 44, 92, 2.6, 6.5, { align: 'center' }),
  ]),
];

export function findBuiltin(id: string): BuiltinTemplate | null {
  return BUILTIN_TEMPLATES.find((t) => t.id === id) ?? null;
}

/** An empty design. */
export function blankTemplate(label: LabelSpec, name = 'New template'): TemplateDoc {
  return { schemaVersion: SCHEMA_VERSION, name, label, elements: [] };
}
