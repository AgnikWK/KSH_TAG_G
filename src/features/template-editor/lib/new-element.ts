/** New elements with sensible sizes for the label. The store gives them their real id. */
import { DOT_MM, MIN_QR_DOTS, QR_QUIET_MODULES, type TagGeometry } from '@/core/tags';
import { fieldDef, makeElement, tidy, token, type TemplateElement } from '@/core/templates';

type Size = Pick<TagGeometry, 'w' | 'h'>;
interface Point {
  x: number;
  y: number;
}

/** Middle of the label, or centred where it was dropped but kept inside the label. */
const keepIn = (v: number, size: number, max: number) => Math.max(0, Math.min(v, max - size));
const place = (w: number, h: number, g: Size, at?: Point) => ({
  x: tidy(at ? keepIn(at.x - w / 2, w, g.w) : (g.w - w) / 2),
  y: tidy(at ? keepIn(at.y - h / 2, h, g.h) : (g.h - h) / 2),
  w: tidy(w),
  h: tidy(h),
});

/** Text size that suits the label: 7 pt on 51 × 32, bigger on bigger labels. */
const baseSize = (g: Size) => Math.round(7 * Math.min(2.5, Math.max(1, Math.min(g.w / 51, g.h / 32))) * 2) / 2;

function text(name: string, content: string, sizePt: number, g: Size, at?: Point, more: object = {}): TemplateElement {
  const h = Math.max(2, sizePt * 0.3528 * 1.15);
  const w = Math.min(g.w - 4, Math.max(12, g.w * 0.55));
  return makeElement({ type: 'text', id: 'new', name, content, sizePt, ...place(w, h, g, at), ...more });
}

export const newText = (g: Size, at?: Point) => text('Text', 'Your text', baseSize(g), g, at);

/** A field chip: prices and the Mfd date get their usual words. */
export function newFieldText(fieldId: string, at: Point | undefined, g: Size): TemplateElement {
  const label = fieldDef(fieldId)?.label ?? fieldId;
  const size = baseSize(g);
  switch (fieldId) {
    case 'ourPrice':
      return text(label, token(fieldId), size * 2, g, at, { bold: true });
    case 'mrp':
      return text(label, `MRP ${token(fieldId)}`, size, g, at, { strike: true });
    case 'youSave':
      return text(label, `You save ${token(fieldId)}`, size, g, at, { showIf: fieldId });
    case 'savePercent':
      return text(label, `${token(fieldId, 'pct')} off`, size, g, at, { showIf: fieldId });
    case 'mfd':
      return text(label, `Mfd: ${token(fieldId)}`, size, g, at);
    case 'size':
      return text(label, `Size: ${token(fieldId)}`, size, g, at, { showIf: fieldId });
    case 'color':
      return text(label, token(fieldId), size, g, at, { showIf: fieldId });
    default:
      return text(label, token(fieldId), size, g, at);
  }
}

export function newQr(g: Size): TemplateElement {
  // Room for the usual 25 × 25 code with its white border, at 6-dot squares (12.7 mm) or as big as fits.
  const ideal = (25 + 2 * QR_QUIET_MODULES) * 6 * DOT_MM;
  const least = (25 + 2 * QR_QUIET_MODULES) * MIN_QR_DOTS * DOT_MM;
  const side = Math.ceil(Math.max(least, Math.min(Math.max(ideal, Math.min(g.w, g.h) * 0.45), g.w - 1, g.h - 1)) * 100) / 100;
  return makeElement({ type: 'code', id: 'new', name: 'QR code', ...place(side, side, g) });
}

export function newBarcode(g: Size, symbology: 'code128' | 'ean13'): TemplateElement {
  const w = g.w - 2;
  const h = Math.min(12, g.h * 0.35);
  const content = symbology === 'ean13' ? '890123456789' : token('scanIdentifier');
  return makeElement({
    type: 'code',
    id: 'new',
    name: symbology === 'ean13' ? 'EAN-13' : 'Barcode',
    symbology,
    content,
    ...place(w, h, g),
  });
}

export const newLine = (g: Size): TemplateElement =>
  makeElement({ type: 'line', id: 'new', name: 'Line', ...place(g.w - 4.4, 0.6, g) });

export const newRect = (g: Size): TemplateElement =>
  makeElement({ type: 'rect', id: 'new', name: 'Box', ...place(Math.min(20, g.w / 2), Math.min(8, g.h / 3), g) });

export const newLegal = (g: Size): TemplateElement =>
  text(
    'Legal line',
    'Mfg/Mkt: K.L. Pvt. Ltd. Bengaluru-67  |  Country of Origin: INDIA',
    baseSize(g) * 0.6,
    g,
    { x: g.w / 2, y: g.h - 2.6 },
    { w: tidy(g.w - 4.4), x: 2.2, align: 'center', minSizePt: 3.4 },
  );

export function newImage(src: string, pxW: number, pxH: number, g: Size): TemplateElement {
  const k = Math.min((g.w * 0.4) / pxW, (g.h * 0.4) / pxH);
  return makeElement({ type: 'image', id: 'new', name: 'Logo', src, pxW, pxH, ...place(pxW * k, pxH * k, g) });
}
