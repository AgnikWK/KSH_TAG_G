/** Editor geometry: moving, resizing, snapping, aligning. Pure; boxes in mm, top-left origin. */
import { DOT_MM } from '../tags/barcode/code128';
import type { Box } from './compile';

export const MIN_SIZE_MM = 0.5;

/** 0.01 mm is far below a printer dot (0.085 mm) and keeps documents tidy. */
export const tidy = (n: number) => Math.round(n * 100) / 100 + 0;

export const tidyBox = (b: Box): Box => ({ x: tidy(b.x), y: tidy(b.y), w: tidy(b.w), h: tidy(b.h) });

export function unionBox(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

export const touches = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A drawn rectangle between two points, whichever way it was dragged. */
export const boxBetween = (ax: number, ay: number, bx: number, by: number): Box => ({
  x: Math.min(ax, bx),
  y: Math.min(ay, by),
  w: Math.abs(ax - bx),
  h: Math.abs(ay - by),
});

// ---- snapping ---------------------------------------------------------------------------------

export interface Guide {
  axis: 'x' | 'y';
  /** Position of the line (mm). */
  at: number;
}

export interface SnapTargets {
  x: number[];
  y: number[];
}

/** Lines to snap to: label edges, margins and centre, and edges and centres of the other elements. */
export function snapTargets(W: number, H: number, others: readonly Box[], margin = 2): SnapTargets {
  return {
    x: [0, margin, W / 2, W - margin, W, ...others.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w])],
    y: [0, margin, H / 2, H - margin, H, ...others.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h])],
  };
}

function nearest(values: number[], targets: number[], tol: number): { delta: number; at: number } | null {
  let best: { delta: number; at: number } | null = null;
  for (const v of values) {
    for (const t of targets) {
      const delta = t - v;
      if (Math.abs(delta) <= tol && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, at: t };
    }
  }
  return best;
}

/** Move `box` by (dx, dy), pulled to nearby lines. */
export function snapMove(box: Box, dx: number, dy: number, targets: SnapTargets, tol: number) {
  const x = box.x + dx;
  const y = box.y + dy;
  const sx = nearest([x, x + box.w / 2, x + box.w], targets.x, tol);
  const sy = nearest([y, y + box.h / 2, y + box.h], targets.y, tol);
  const guides: Guide[] = [];
  if (sx) guides.push({ axis: 'x', at: sx.at });
  if (sy) guides.push({ axis: 'y', at: sy.at });
  return { dx: dx + (sx?.delta ?? 0), dy: dy + (sy?.delta ?? 0), guides };
}

// ---- resizing ---------------------------------------------------------------------------------

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export interface ResizeOptions {
  /** Keep width : height. */
  ratio?: boolean;
  targets?: SnapTargets;
  tol?: number;
  min?: number;
}

/** Drag a handle by (dx, dy); the opposite side stays where it is. */
export function resizeBox(box: Box, handle: Handle, dx: number, dy: number, opts: ResizeOptions = {}) {
  const min = opts.min ?? MIN_SIZE_MM;
  const west = handle.includes('w');
  const north = handle.includes('n');
  const horizontal = west || handle.includes('e');
  const vertical = north || handle.includes('s');
  const guides: Guide[] = [];

  let edgeX = (west ? box.x : box.x + box.w) + dx;
  let edgeY = (north ? box.y : box.y + box.h) + dy;
  if (opts.targets && opts.tol && !opts.ratio) {
    const sx = horizontal ? nearest([edgeX], opts.targets.x, opts.tol) : null;
    const sy = vertical ? nearest([edgeY], opts.targets.y, opts.tol) : null;
    if (sx) {
      edgeX += sx.delta;
      guides.push({ axis: 'x', at: sx.at });
    }
    if (sy) {
      edgeY += sy.delta;
      guides.push({ axis: 'y', at: sy.at });
    }
  }
  const fixedX = west ? box.x + box.w : box.x;
  const fixedY = north ? box.y + box.h : box.y;
  let w = horizontal ? Math.max(min, west ? fixedX - edgeX : edgeX - fixedX) : box.w;
  let h = vertical ? Math.max(min, north ? fixedY - edgeY : edgeY - fixedY) : box.h;
  if (opts.ratio) {
    const k = Math.max(
      min / box.w,
      min / box.h,
      horizontal && vertical ? Math.max(w / box.w, h / box.h) : horizontal ? w / box.w : h / box.h,
    );
    w = box.w * k;
    h = box.h * k;
  }
  return { box: { x: west ? fixedX - w : box.x, y: north ? fixedY - h : box.y, w, h }, guides };
}

/** Put `inner` (part of the old group box) at the same relative place in the new one. */
export function scaleWithin(inner: Box, from: Box, to: Box): Box {
  const kx = from.w === 0 ? 1 : to.w / from.w;
  const ky = from.h === 0 ? 1 : to.h / from.h;
  return {
    x: to.x + (inner.x - from.x) * kx,
    y: to.y + (inner.y - from.y) * ky,
    w: Math.max(0.1, inner.w * kx),
    h: Math.max(0.1, inner.h * ky),
  };
}

// ---- align and distribute ---------------------------------------------------------------------

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Align to `to`: the label for one element, the selection's own box for several. */
export function alignBox(b: Box, to: Box, how: Alignment): Box {
  switch (how) {
    case 'left':
      return { ...b, x: to.x };
    case 'center':
      return { ...b, x: to.x + (to.w - b.w) / 2 };
    case 'right':
      return { ...b, x: to.x + to.w - b.w };
    case 'top':
      return { ...b, y: to.y };
    case 'middle':
      return { ...b, y: to.y + (to.h - b.h) / 2 };
    case 'bottom':
      return { ...b, y: to.y + to.h - b.h };
  }
}

/** Equal gaps between boxes; the outer two stay. Result in the order given. */
export function distribute(boxes: readonly Box[], axis: 'x' | 'y'): Box[] {
  if (boxes.length < 3) return [...boxes];
  const size = axis === 'x' ? 'w' : 'h';
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a][axis] - boxes[b][axis]);
  const first = boxes[order[0]];
  const last = boxes[order[order.length - 1]];
  const total = boxes.reduce((a, b) => a + b[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - total) / (boxes.length - 1);
  const out = [...boxes];
  let at = first[axis];
  for (const i of order) {
    out[i] = { ...boxes[i], [axis]: at };
    at += boxes[i][size] + gap;
  }
  return out;
}

/** Arrow keys: one printer dot, or 1 mm with Shift. */
export const nudgeStep = (big: boolean) => (big ? 1 : DOT_MM);
