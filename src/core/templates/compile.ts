/**
 * Template + one tag → drawing instructions and issues. Pure: the editor, the previews, the browser
 * PDF and the server PDF all call this, so they always show the same thing.
 *
 * Codes are always whole printer dots with their white border. An `error` means the tag must not be
 * printed (a code that cannot scan); a `warning` is worth a look (text shortened, …).
 */
import {
  DOT_MM,
  MIN_MODULE_DOTS,
  MODULE_DOTS,
  QUIET_MODULES,
  encodeCode128,
  isPrintableAscii,
  type EncodedBarcode,
} from '../tags/barcode/code128';
import { encodeEan13 } from '../tags/barcode/ean13';
import { MIN_QR_DOTS, QR_QUIET_MODULES, encodeQr } from '../tags/barcode/qr';
import { labelGeometry } from '../tags/label/label';
import {
  PT_MM,
  qrOp,
  quarterTurn,
  snapToDot,
  type BarsOp,
  type DrawOp,
  type FontId,
  type TagLayout,
} from '../tags/layout/draw-ops';
import type { FontMetrics } from '../tags/layout/font-metrics';
import type { TagData, ValidatedRow } from '../tags/types';
import { fieldDef, hasValue } from './fields';
import type { CodeElement, ImageElement, LineElement, RectElement, TemplateDoc, TemplateElement, TextElement } from './schema';
import { badTokens, bindContent } from './tokens';

export interface Issue {
  elementId: string | null;
  level: 'error' | 'warning';
  message: string;
}

/** A box in mm, top-left origin, y down (editor coordinates). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CodeInfo {
  /** Square / narrow bar (printer dots). */
  dots: number;
  /** The symbol itself and the symbol with its white border, as seen on the tag. */
  symbol: Box;
  zone: Box;
  value: string;
}

export interface CompiledElement {
  id: string;
  ops: DrawOp[];
  /** What is printed, as seen on the tag (for hit-testing and overlap checks). */
  ink: Box[];
  code: CodeInfo | null;
}

export interface CompiledTag {
  elements: CompiledElement[];
  ops: DrawOp[];
  issues: Issue[];
}

/** DejaVu cap/digit height and descender (em), as in the Classic tag. */
const ASC = 0.76;
const DESC = 0.24;
const EPS = 1e-6;
const MIN_EAN_DOTS = 4;

/** The element's own drawing area before it is turned: width, height, and how to get back to the tag. */
interface Frame {
  w: number;
  h: number;
  /** Where the local origin (bottom-left, y up) lands, in mm from the bottom-left of the tag. */
  ox: number;
  oy: number;
  rotation: 0 | 90 | 180 | 270;
}

function frameOf(el: TemplateElement, H: number): Frame {
  const left = el.x;
  const right = el.x + el.w;
  const bottom = H - el.y - el.h;
  const top = H - el.y;
  switch (el.rotation) {
    case 90:
      return { w: el.h, h: el.w, ox: left, oy: top, rotation: 90 };
    case 180:
      return { w: el.w, h: el.h, ox: right, oy: top, rotation: 180 };
    case 270:
      return { w: el.h, h: el.w, ox: right, oy: bottom, rotation: 270 };
    default:
      return { w: el.w, h: el.h, ox: left, oy: bottom, rotation: 0 };
  }
}

/** Local box (y up) → box on the tag (top-left, y down). */
function toTag(f: Frame, H: number, b: Box): Box {
  const { c, s } = quarterTurn(f.rotation);
  const px = (u: number, v: number) => f.ox + c * u + s * v;
  const py = (u: number, v: number) => f.oy - s * u + c * v;
  const xs = [px(b.x, b.y), px(b.x + b.w, b.y + b.h)];
  const ys = [py(b.x, b.y), py(b.x + b.w, b.y + b.h)];
  const x = Math.min(...xs);
  const top = Math.max(...ys);
  return { x, y: H - top, w: Math.abs(xs[0] - xs[1]), h: Math.abs(ys[0] - ys[1]) };
}

interface Drawn {
  /** Local drawing instructions (origin = frame origin). */
  ops: DrawOp[];
  /** Local boxes (y up). */
  ink: Box[];
  code?: { dots: number; symbol: Box; zone: Box; value: string };
}

const NOTHING: Drawn = { ops: [], ink: [] };

// ---- text -------------------------------------------------------------------------------------

function drawText(el: TextElement, f: Frame, text: string, m: FontMetrics, issue: (l: Issue['level'], t: string) => void): Drawn {
  if (text.trim() === '') return NOTHING;
  const font: FontId = el.bold ? 'B' : 'R';
  const missing = m.unsupportedChars(text, font);
  if (missing.length > 0) issue('warning', `These characters cannot be printed: ${missing.join(' ')}`);

  const width = (t: string, size: number) => (m.measure(t, font, size) + el.tracking * t.length) * PT_MM;
  const lineMm = (size: number) => size * PT_MM * el.lineHeight;
  const blockMm = (n: number, size: number) => (n - 1) * lineMm(size) + size * PT_MM * (ASC + DESC);
  // Glyph widths add up (no kerning): every word is measured once, in em, and wrapping is plain numbers.
  const emOf = (t: string) => m.measure(t, font, 1);
  const spaceEm = emOf(' ');
  const typed = text.split('\n').map((para) => {
    // Without wrapping a typed line is one unbreakable word.
    const words = el.fit === 'wrap' ? para.split(' ') : [para];
    return { words, em: words.map(emOf) };
  });
  /** The lines at a size as [paragraph, first word, after last word], and whether any is wider than the box. */
  const layLines = (size: number) => {
    const max = (f.w + EPS) / PT_MM;
    const gap = spaceEm * size + el.tracking;
    const lines: Array<[number, number, number]> = [];
    let wide = false;
    typed.forEach(({ words, em }, p) => {
      const wordPt = (i: number) => em[i] * size + el.tracking * words[i].length;
      let start = 0;
      let w = wordPt(0);
      for (let i = 1; i < words.length; i++) {
        const next = w + gap + wordPt(i);
        if (next <= max) {
          w = next;
          continue;
        }
        if (w > max) wide = true;
        lines.push([p, start, i]);
        start = i;
        w = wordPt(i);
      }
      if (w > max) wide = true;
      lines.push([p, start, words.length]);
    });
    return { lines, wide };
  };

  let size = el.sizePt;
  const min = el.fit === 'clip' ? el.sizePt : Math.min(el.minSizePt, el.sizePt);
  let laid = layLines(size);
  while ((laid.wide || blockMm(laid.lines.length, size) > f.h + EPS) && size > min) {
    size = Math.max(min, Math.round((size - 0.25) * 100) / 100);
    laid = layLines(size);
  }
  let lines = laid.lines.map(([p, from, to]) => typed[p].words.slice(from, to).join(' '));

  let cut = false;
  const room = Math.max(1, Math.floor((f.h - size * PT_MM * (ASC + DESC) + EPS) / lineMm(size)) + 1);
  if (lines.length > room) {
    lines = [...lines.slice(0, room - 1), lines.slice(room - 1).join(' ')];
    cut = el.fit !== 'wrap';
  }
  lines = lines.map((l) => {
    if (width(l, size) <= f.w + EPS) return l;
    cut = true;
    let t = l;
    while (t.length > 1 && width(`${t}…`, size) > f.w) t = t.slice(0, -1).trimEnd();
    return `${t}…`;
  });
  const blockH = blockMm(lines.length, size);
  if (cut) issue('warning', 'Text is shortened to fit its box');
  else if (blockH > f.h + EPS) issue('warning', 'Text is taller than its box');

  const ops: DrawOp[] = [];
  const ink: Box[] = [];
  const top = el.valign === 'top' ? f.h : el.valign === 'middle' ? (f.h + blockH) / 2 : blockH;
  lines.forEach((line, i) => {
    if (line.trim() === '') return;
    const w = width(line, size);
    const x = el.align === 'left' ? 0 : el.align === 'center' ? (f.w - w) / 2 : f.w - w;
    const y = top - size * PT_MM * ASC - i * lineMm(size);
    ops.push({
      kind: 'text',
      text: line,
      x,
      y,
      font,
      size,
      gray: el.color === 'white' ? 1 : 0,
      width: w,
      ...(el.tracking ? { track: el.tracking } : {}),
    });
    if (el.strike) {
      const t = Math.max(0.45, size * 0.09) * PT_MM;
      const ly = y + size * PT_MM * ASC * 0.42;
      ops.push({ kind: 'rect', x: x - 0.2, y: ly - t / 2, w: w + 0.4, h: t, gray: el.color === 'white' ? 1 : 0 });
    }
    ink.push({ x, y: y - size * PT_MM * DESC, w, h: size * PT_MM * (ASC + DESC) });
  });
  return { ops, ink };
}

// ---- codes ------------------------------------------------------------------------------------

function pickDots(el: CodeElement, biggest: number, min: number): number | null {
  if (biggest < min) return null;
  if (el.dots === 0) return biggest;
  return el.dots >= min && el.dots <= biggest ? el.dots : null;
}

/** Long values are cut in messages. */ const short = (v: string) => (v.length > 32 ? `${v.slice(0, 30)}…` : v);
function drawCode(el: CodeElement, f: Frame, value: string, issue: (l: Issue['level'], t: string) => void): Drawn {
  const name = el.symbology === 'qr' ? 'QR code' : 'Barcode';
  if (value === '') {
    issue('error', `${name} has nothing to hold`);
    return NOTHING;
  }
  if (!isPrintableAscii(value)) {
    issue('error', `${name} has characters it cannot hold`);
    return NOTHING;
  }
  // The symbol's corner must land on the tag's dot grid, whichever way the element is turned.
  const { c, s } = quarterTurn(f.rotation);
  const onGrid = (v: number, origin: number, sign: number) => sign * (snapToDot(origin + sign * v) - origin);
  const gridX = (u: number) => (c !== 0 ? onGrid(u, f.ox, c) : onGrid(u, f.oy, -s));
  const gridY = (v: number) => (c !== 0 ? onGrid(v, f.oy, c) : onGrid(v, f.ox, s));
  const minText = (dots: number) => `${(dots * DOT_MM).toFixed(2)} mm`;

  if (el.symbology === 'qr') {
    let n: number;
    try {
      n = encodeQr(value, el.ecl).n;
    } catch {
      issue('error', 'The value is too long for a QR code');
      return NOTHING;
    }
    const dots = pickDots(el, Math.floor((Math.min(f.w, f.h) + EPS) / ((n + 2 * QR_QUIET_MODULES) * DOT_MM)), MIN_QR_DOTS);
    if (dots === null) {
      issue(
        'error',
        el.dots > 0 && el.dots < MIN_QR_DOTS
          ? `QR squares must be at least ${MIN_QR_DOTS} dots (${minText(MIN_QR_DOTS)})`
          : `QR box is too small: "${short(value)}" needs ${Math.ceil((n + 2 * QR_QUIET_MODULES) * Math.max(MIN_QR_DOTS, el.dots) * DOT_MM * 10) / 10} mm`,
      );
      return NOTHING;
    }
    const side = n * dots * DOT_MM;
    const op = qrOp(value, dots, 0, 0, el.ecl);
    op.x = gridX((f.w - side) / 2);
    op.y = gridY((f.h - side) / 2);
    const symbol = { x: op.x, y: op.y, w: side, h: side };
    return { ops: [op], ink: [symbol], code: { dots, symbol, zone: grow(symbol, QR_QUIET_MODULES * dots * DOT_MM), value } };
  }

  let enc: EncodedBarcode;
  const ean = el.symbology === 'ean13';
  try {
    enc = ean ? encodeEan13(value) : encodeCode128(value);
  } catch {
    issue('error', ean ? `"${short(value)}" is not an EAN-13 number (12 or 13 digits)` : 'The value cannot be a barcode');
    return NOTHING;
  }
  const min = ean ? MIN_EAN_DOTS : MIN_MODULE_DOTS;
  const quietN = ean ? 11 : QUIET_MODULES;
  const total = enc.modules + 2 * quietN;
  const dots = pickDots(el, Math.min(el.dots || MODULE_DOTS[0], Math.floor((f.w + EPS) / (total * DOT_MM))), min);
  if (dots === null) {
    issue(
      'error',
      el.dots > 0 && el.dots < min
        ? `Bars must be at least ${min} dots (${minText(min)})`
        : `Barcode box is too narrow: "${short(value)}" needs ${Math.ceil(total * Math.max(min, el.dots) * DOT_MM)} mm`,
    );
    return NOTHING;
  }
  if (f.h < 5) issue('warning', 'Barcode is less than 5 mm tall and may be hard to scan');
  const bar = dots * DOT_MM;
  const width = enc.modules * bar;
  const bars: Array<[number, number]> = [];
  let off = 0;
  enc.sbs.forEach((k, i) => {
    if (i % 2 === 0) bars.push([off * bar, k * bar]);
    off += k;
  });
  const x = gridX((f.w - width) / 2);
  const op: BarsOp = { kind: 'bars', x, y: 0, height: f.h, module: bar, dots, bars, width, value };
  const symbol = { x, y: 0, w: width, h: f.h };
  const quiet = quietN * bar;
  return {
    ops: [op],
    ink: [symbol],
    code: { dots, symbol, zone: { ...symbol, x: x - quiet, w: width + 2 * quiet }, value },
  };
}

// ---- shapes -----------------------------------------------------------------------------------

function drawLine(el: LineElement, f: Frame): Drawn {
  const t = el.strokePt * PT_MM;
  const box = f.w >= f.h ? { x: 0, y: f.h / 2 - t / 2, w: f.w, h: t } : { x: f.w / 2 - t / 2, y: 0, w: t, h: f.h };
  return { ops: [{ kind: 'rect', ...box, gray: 0 }], ink: [box] };
}

function drawRect(el: RectElement, f: Frame): Drawn {
  const ops: DrawOp[] = [];
  const ink: Box[] = [];
  const add = (b: Box, gray: number) => {
    ops.push({ kind: 'rect', ...b, gray });
    ink.push(b);
  };
  if (el.fill !== 'none') add({ x: 0, y: 0, w: f.w, h: f.h }, el.fill === 'white' ? 1 : 0);
  if (el.strokePt > 0 && el.fill !== 'black') {
    const t = Math.min(el.strokePt * PT_MM, f.w / 2, f.h / 2);
    add({ x: 0, y: 0, w: f.w, h: t }, 0);
    add({ x: 0, y: f.h - t, w: f.w, h: t }, 0);
    add({ x: 0, y: 0, w: t, h: f.h }, 0);
    add({ x: f.w - t, y: 0, w: t, h: f.h }, 0);
  }
  return { ops, ink };
}

function drawImage(el: ImageElement, f: Frame): Drawn {
  const k = Math.min(f.w / el.pxW, f.h / el.pxH);
  const box = { x: (f.w - el.pxW * k) / 2, y: (f.h - el.pxH * k) / 2, w: el.pxW * k, h: el.pxH * k };
  return { ops: [{ kind: 'image', ...box, src: el.src }], ink: [box] };
}

// ---- boxes ------------------------------------------------------------------------------------

const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });

const overlaps = (a: Box, b: Box, tol = 0.02) =>
  a.x < b.x + b.w - tol && b.x < a.x + a.w - tol && a.y < b.y + b.h - tol && b.y < a.y + a.h - tol;

const inside = (b: Box, W: number, H: number, tol = 0.05) =>
  b.x >= -tol && b.y >= -tol && b.x + b.w <= W + tol && b.y + b.h <= H + tol;

/** Move local instructions to the tag. */
function place(ops: DrawOp[], f: Frame): DrawOp[] {
  if (ops.length === 0) return ops;
  if (f.rotation !== 0) return [{ kind: 'group', x: f.ox, y: f.oy, rotation: f.rotation, ops }];
  return ops.map((op) => {
    if (op.kind === 'line') return { ...op, x1: op.x1 + f.ox, x2: op.x2 + f.ox, y1: op.y1 + f.oy, y2: op.y2 + f.oy };
    return { ...op, x: op.x + f.ox, y: op.y + f.oy };
  });
}

// ---- compile ----------------------------------------------------------------------------------

export interface CompileContext {
  metrics: FontMetrics;
  /** Date of "Mfd". */
  date: Date;
}

/** One element alone (the editor re-uses the result while other elements change). */
export function compileElement(
  el: TemplateElement,
  H: number,
  tag: TagData,
  ctx: CompileContext,
): { element: CompiledElement; issues: Issue[] } {
  const issues: Issue[] = [];
  const issue = (level: Issue['level'], message: string) => issues.push({ elementId: el.id, level, message });
  const empty: CompiledElement = { id: el.id, ops: [], ink: [], code: null };
  if (el.hidden) return { element: empty, issues };
  if (el.showIf && !hasValue(el.showIf, tag, ctx.date)) return { element: empty, issues };

  const f = frameOf(el, H);
  let drawn: Drawn;
  if (el.type === 'text' || el.type === 'code') {
    for (const bad of badTokens(el.content)) issue('error', `Unknown field ${bad}`);
    const bound = bindContent(el.content, tag, ctx.date);
    for (const id of bound.missing) {
      const def = fieldDef(id);
      if (def) issue('error', `The data has no "${def.label}" column`);
    }
    drawn = el.type === 'text' ? drawText(el, f, bound.text, ctx.metrics, issue) : drawCode(el, f, bound.text.trim(), issue);
  } else if (el.type === 'line') drawn = drawLine(el, f);
  else if (el.type === 'rect') drawn = drawRect(el, f);
  else drawn = drawImage(el, f);

  return {
    element: {
      id: el.id,
      ops: place(drawn.ops, f),
      ink: drawn.ink.map((b) => toTag(f, H, b)),
      code: drawn.code ? { ...drawn.code, symbol: toTag(f, H, drawn.code.symbol), zone: toTag(f, H, drawn.code.zone) } : null,
    },
    issues,
  };
}

/** Checks between elements: things outside the label, and things on top of a code or its white border. */
export function layoutIssues(doc: TemplateDoc, compiled: CompiledElement[], W: number, H: number): Issue[] {
  const issues: Issue[] = [];
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  compiled.forEach((c, i) => {
    if (c.code) {
      if (!inside(c.code.zone, W, H)) {
        issues.push({ elementId: c.id, level: 'error', message: 'The code or its white border is outside the label' });
      }
      compiled.forEach((o, j) => {
        if (i === j) return;
        const el = byId.get(o.id);
        // A plain white box below the code is just background.
        const background = el?.type === 'rect' && el.fill === 'white' && el.strokePt === 0 && j < i;
        if (!background && o.ink.some((b) => overlaps(b, c.code!.zone))) {
          issues.push({
            elementId: c.id,
            level: 'error',
            message: `"${el?.name || el?.type || 'Something'}" touches the code or its white border`,
          });
        }
      });
    } else if (c.ink.some((b) => !inside(b, W, H))) {
      issues.push({ elementId: c.id, level: 'warning', message: 'Part of this is outside the label' });
    }
  });
  return issues;
}

export function compileTemplate(doc: TemplateDoc, tag: TagData, ctx: CompileContext): CompiledTag {
  const { w: W, h: H } = labelGeometry(doc.label);
  const parts = doc.elements.map((el) => compileElement(el, H, tag, ctx));
  const elements = parts.map((p) => p.element);
  return {
    elements,
    ops: elements.flatMap((e) => e.ops),
    issues: [...parts.flatMap((p) => p.issues), ...layoutIssues(doc, elements, W, H)],
  };
}

/** For renderTagsPdf({ layout, label: doc.label }). */
export function templateLayout(doc: TemplateDoc, ctx: CompileContext): (tag: TagData) => TagLayout {
  return (tag) => {
    const c = compileTemplate(doc, tag, ctx);
    return { ops: c.ops, warnings: messages(c.issues, 'warning') };
  };
}

export function messages(issues: Issue[], level: Issue['level']): string[] {
  return [...new Set(issues.filter((i) => i.level === level).map((i) => i.message))];
}

/** A row checked with TEMPLATE_VALIDATION, then against the template: a code that cannot be printed makes it an error row. */
export function applyTemplate(row: ValidatedRow, doc: TemplateDoc, ctx: CompileContext): ValidatedRow {
  if (!row.tag) return row;
  const errors = messages(compileTemplate(doc, row.tag, ctx).issues, 'error');
  return errors.length === 0 ? row : { ...row, status: 'error', errors, copies: 0, tag: null };
}
