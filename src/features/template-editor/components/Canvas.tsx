'use client';
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ContextMenu } from 'radix-ui';
import { DrawOps } from '@/components/tags/DrawOps';
import { PT_MM } from '@/core/tags';
import {
  HANDLES,
  boxBetween,
  compileElement,
  hasValue,
  resizeBox,
  scaleWithin,
  snapMove,
  snapTargets,
  touches,
  unionBox,
  type Box,
  type Handle,
  type Issue,
  type SnapTargets,
  type TemplateElement,
  type TextElement,
} from '@/core/templates';
import { cn } from '@/lib/utils/cn';
import { newFieldText } from '../lib/new-element';
import { boxOf } from '../state/editor-store';
import { useCommands, useEditor, useEditorEnv } from './EditorContext';

/** Space around the label (screen px), with room for the rulers. */
export const CANVAS_PAD = 56;
export const FIELD_MIME = 'application/x-ksh-field';
const SNAP_PX = 6;
/** Pointer travel before a press becomes a drag. */
const DRAG_PX = 3;

type Gesture =
  | {
      kind: 'press' | 'move';
      start: Point;
      boxes: Record<string, Box>;
      group: Box;
      targets: SnapTargets;
      clicked: string;
      wasSelected: boolean;
    }
  | { kind: 'resize'; start: Point; boxes: Record<string, Box>; group: Box; targets: SnapTargets; handle: Handle; ratio: boolean }
  | { kind: 'marquee'; start: Point; base: string[] };

interface Point {
  x: number;
  y: number;
}

const CURSORS: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

/** One element: laid out again only when it, its size or the product changes; a move is just a shift. */
const ElementView = memo(function ElementView({ el, level }: { el: TemplateElement; level: Issue['level'] | null }) {
  const { ctx, tag, geometry } = useEditorEnv();
  const live = useEditor((s) => s.live?.boxes[el.id] ?? null);
  const resizing = useEditor((s) => s.live?.kind === 'resize');
  const editing = useEditor((s) => s.editing === el.id);

  const shape = useMemo(() => (live && resizing ? { ...el, ...live } : el), [el, live, resizing]);
  const skipped = el.showIf !== '' && !hasValue(el.showIf, tag, ctx.date);
  const compiled = useMemo(
    // Elements that print nothing for this product stay visible (faded), so they can be edited.
    () => compileElement({ ...shape, showIf: '' }, geometry.h, tag, ctx).element,
    [shape, geometry.h, tag, ctx],
  );
  if (el.hidden) return null;
  const dx = live && !resizing ? live.x - el.x : 0;
  const dy = live && !resizing ? live.y - el.y : 0;
  const box = live && resizing ? live : el;
  const empty = compiled.ops.length === 0;

  return (
    <g
      data-element={el.id}
      transform={dx || dy ? `translate(${dx} ${dy})` : undefined}
      opacity={skipped ? 0.25 : undefined}
      style={{ cursor: el.locked ? 'default' : 'move' }}
    >
      {!editing && <DrawOps ops={compiled.ops} height={geometry.h} />}
      {/* The whole box can be grabbed, not only the ink. */}
      <rect
        x={box.x}
        y={box.y}
        width={box.w}
        height={box.h}
        fill={level === 'error' ? 'var(--color-rose-500)' : 'transparent'}
        fillOpacity={level === 'error' ? 0.14 : undefined}
        stroke={
          level === 'error'
            ? 'var(--color-rose-500)'
            : level === 'warning'
              ? 'var(--color-amber-500)'
              : empty
                ? 'var(--color-slate-400)'
                : 'none'
        }
        strokeWidth={1}
        strokeDasharray={level === 'error' ? undefined : '3 2'}
        vectorEffect="non-scaling-stroke"
      />
      {compiled.code && (
        <rect
          data-quiet-zone
          x={compiled.code.zone.x}
          y={compiled.code.zone.y}
          width={compiled.code.zone.w}
          height={compiled.code.zone.h}
          className="opacity-0 in-data-selected:opacity-100"
          fill="none"
          stroke="var(--color-sky-400)"
          strokeWidth={1}
          strokeDasharray="2 2"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      )}
    </g>
  );
});

function Rulers({ W, H, zoom }: { W: number; H: number; zoom: number }) {
  const px = 1 / zoom;
  const every = zoom >= 9 ? 5 : zoom >= 4 ? 10 : 20;
  const ticks = (len: number) => Array.from({ length: Math.floor(len) + 1 }, (_, i) => i);
  const size = (i: number) => (i % every === 0 ? 9 : i % 5 === 0 ? 6 : 3.5);
  return (
    <g pointerEvents="none" aria-hidden>
      <g stroke="var(--color-slate-400)" strokeWidth={px}>
        {ticks(W).map((i) => (
          <line key={`x${i}`} x1={i} x2={i} y1={-12 * px} y2={(-12 - size(i)) * px} />
        ))}
        {ticks(H).map((i) => (
          <line key={`y${i}`} y1={i} y2={i} x1={-12 * px} x2={(-12 - size(i)) * px} />
        ))}
      </g>
      <g fill="var(--color-slate-500)" fontSize={10 * px} fontFamily="var(--font-sans)">
        {ticks(W)
          .filter((i) => i % every === 0)
          .map((i) => (
            <text key={i} x={i} y={-26 * px} textAnchor="middle">
              {i}
            </text>
          ))}
        {ticks(H)
          .filter((i) => i % every === 0)
          .map((i) => (
            <text key={i} x={-25 * px} y={i + 3.5 * px} textAnchor="end">
              {i}
            </text>
          ))}
      </g>
    </g>
  );
}

/** Selection outline, handles and snap lines: the only part drawn again on every drag step. */
function SelectionOverlay({ zoom }: { zoom: number }) {
  const { geometry } = useEditorEnv();
  const elements = useEditor((s) => s.doc.elements);
  const selection = useEditor((s) => s.selection);
  const live = useEditor((s) => s.live);
  const editing = useEditor((s) => s.editing);
  const picked = elements.filter((e) => selection.includes(e.id) && !e.hidden);
  const boxes = picked.map((e) => live?.boxes[e.id] ?? boxOf(e));
  const group = unionBox(boxes);
  const resizable = picked.length > 0 && picked.every((e) => !e.locked);
  const px = 1 / zoom;
  const outline = {
    fill: 'none',
    stroke: 'var(--color-emerald-600)',
    strokeWidth: 1.5,
    vectorEffect: 'non-scaling-stroke',
  } as const;

  return (
    <g>
      {live?.guides.map((g, i) => (
        <line
          key={i}
          x1={g.axis === 'x' ? g.at : -2}
          x2={g.axis === 'x' ? g.at : geometry.w + 2}
          y1={g.axis === 'y' ? g.at : -2}
          y2={g.axis === 'y' ? g.at : geometry.h + 2}
          stroke="var(--color-fuchsia-500)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ))}
      <g pointerEvents="none">
        {boxes.map((b, i) => (
          <rect
            key={picked[i].id}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            {...outline}
            strokeWidth={boxes.length > 1 ? 1 : 1.5}
          />
        ))}
        {group && boxes.length > 1 && (
          <rect x={group.x} y={group.y} width={group.w} height={group.h} {...outline} strokeDasharray="4 3" />
        )}
      </g>
      {group && resizable && !editing && live?.kind !== 'move' && (
        <g>
          {HANDLES.filter((h) => {
            // Small boxes keep only the corners (thin ones: the two ends), so the box itself can still be grabbed.
            const w = group.w * zoom;
            const hgt = group.h * zoom;
            if (h === 'n' || h === 's') return w > 34 && hgt > 14;
            if (h === 'e' || h === 'w') return hgt > 34 || hgt <= 14;
            return hgt > 14;
          }).map((h) => {
            const cx = h.includes('w') ? group.x : h.includes('e') ? group.x + group.w : group.x + group.w / 2;
            const cy = h.includes('n') ? group.y : h.includes('s') ? group.y + group.h : group.y + group.h / 2;
            return (
              <g key={h} data-handle={h} style={{ cursor: CURSORS[h] }}>
                <rect x={cx - 8 * px} y={cy - 8 * px} width={16 * px} height={16 * px} fill="transparent" />
                <rect
                  x={cx - 4 * px}
                  y={cy - 4 * px}
                  width={8 * px}
                  height={8 * px}
                  rx={2 * px}
                  fill="#fff"
                  stroke="var(--color-emerald-600)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}

/** Typing on the canvas. Shows the text with its {{fields}}; Esc or a click outside finishes. */
function InlineText({ el, zoom }: { el: TextElement; zoom: number }) {
  const cmd = useCommands();
  const turned = el.rotation % 180 !== 0;
  return (
    <textarea
      autoFocus
      aria-label="Text"
      value={el.content}
      maxLength={1000}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => cmd.update([el.id], { content: e.target.value }, `type-${el.id}`)}
      onBlur={() => cmd.setEditing(null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) cmd.setEditing(null);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-20 resize-none rounded-sm bg-white p-0 leading-tight text-black shadow-lg ring-2 ring-emerald-600 outline-none"
      style={{
        left: CANVAS_PAD + el.x * zoom,
        top: CANVAS_PAD + el.y * zoom,
        width: Math.max(120, (turned ? el.h : el.w) * zoom),
        height: Math.max(28, (turned ? el.w : el.h) * zoom + 4),
        fontFamily: 'var(--font-tag)',
        fontWeight: el.bold ? 700 : 400,
        fontSize: Math.max(11, Math.min(el.sizePt * PT_MM * zoom, 60)),
        textAlign: el.align,
      }}
    />
  );
}

export function Canvas({ zoom, onZoom, showGrid }: { zoom: number; onZoom: (factor: number) => void; showGrid: boolean }) {
  const { store, geometry, issues } = useEditorEnv();
  const cmd = useCommands();
  const elements = useEditor((s) => s.doc.elements);
  const selection = useEditor((s) => s.selection);
  const editingId = useEditor((s) => s.editing);
  const svg = useRef<SVGSVGElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const { w: W, h: H } = geometry;
  const pad = CANVAS_PAD / zoom;

  const levels = useMemo(() => {
    const map = new Map<string, Issue['level']>();
    for (const i of issues) if (i.elementId && map.get(i.elementId) !== 'error') map.set(i.elementId, i.level);
    return map;
  }, [issues]);

  const toMm = (e: { clientX: number; clientY: number }): Point => {
    const r = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom - pad, y: (e.clientY - r.top) / zoom - pad };
  };

  // Ctrl/⌘ + wheel zooms. (React's onWheel cannot stop the browser's own page zoom.)
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      onZoom(Math.exp(-e.deltaY * 0.002));
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [onZoom]);

  const targetsFor = (ids: Set<string>) =>
    snapTargets(
      W,
      H,
      store.getState().doc.elements.filter((e) => !ids.has(e.id) && !e.hidden),
    );

  const dragged = (ids: string[]) => {
    const els = store.getState().doc.elements.filter((e) => ids.includes(e.id) && !e.locked && !e.hidden);
    return { els, boxes: Object.fromEntries(els.map((e) => [e.id, boxOf(e)])), group: unionBox(els.map(boxOf)) };
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button === 1) return;
    const target = e.target as Element;
    const start = toMm(e);
    const s = store.getState();
    if (s.editing) (document.activeElement as HTMLElement | null)?.blur();

    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') as Handle | null | undefined;
    if (handle && e.button === 0) {
      const { els, boxes, group } = dragged(s.selection);
      if (!group) return;
      const one = els.length === 1 ? els[0] : null;
      const square = one?.type === 'image' || (one?.type === 'code' && one.symbology === 'qr');
      const corner = handle.length === 2;
      gesture.current = {
        kind: 'resize',
        start,
        boxes,
        group,
        handle,
        targets: targetsFor(new Set(Object.keys(boxes))),
        ratio: corner && (square || els.length > 1),
      };
      svg.current!.setPointerCapture(e.pointerId);
      return;
    }

    const id = target.closest('[data-element]')?.getAttribute('data-element') ?? null;
    const el = id ? s.doc.elements.find((x) => x.id === id) : null;
    if (!id || !el || (el.locked && e.button === 0 && !s.selection.includes(id))) {
      if (e.button !== 0) return;
      const base = e.shiftKey ? s.selection : [];
      if (!e.shiftKey) cmd.select([]);
      gesture.current = { kind: 'marquee', start, base };
      svg.current!.setPointerCapture(e.pointerId);
      return;
    }
    const wasSelected = s.selection.includes(id);
    if (e.button === 2) {
      if (!wasSelected) cmd.select([id]);
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      cmd.toggle(id);
      return;
    }
    if (!wasSelected) cmd.select([id]);
    const { boxes, group } = dragged(store.getState().selection);
    if (!group) return;
    gesture.current = {
      kind: 'press',
      start,
      boxes,
      group,
      targets: targetsFor(new Set(Object.keys(boxes))),
      clicked: id,
      wasSelected,
    };
    svg.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!g) return;
    const at = toMm(e);
    let dx = at.x - g.start.x;
    let dy = at.y - g.start.y;
    const tol = e.altKey ? 0 : SNAP_PX / zoom;

    if (g.kind === 'marquee') {
      const box = boxBetween(g.start.x, g.start.y, at.x, at.y);
      setMarquee(box);
      const hit = store
        .getState()
        .doc.elements.filter((x) => !x.locked && !x.hidden && touches(x, box))
        .map((x) => x.id);
      const next = [...new Set([...g.base, ...hit])];
      const now = store.getState().selection;
      if (next.length !== now.length || next.some((id, i) => id !== now[i])) cmd.select(next);
      return;
    }
    if (g.kind === 'resize') {
      const r = resizeBox(g.group, g.handle, dx, dy, { targets: g.targets, tol, ratio: g.ratio !== e.shiftKey });
      cmd.setLive({
        kind: 'resize',
        boxes: Object.fromEntries(Object.entries(g.boxes).map(([id, b]) => [id, scaleWithin(b, g.group, r.box)])),
        guides: r.guides,
      });
      return;
    }
    if (g.kind === 'press') {
      if (Math.hypot(dx, dy) * zoom < DRAG_PX) return;
      g.kind = 'move';
    }
    // Shift: only straight across or straight down.
    if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const m = snapMove(g.group, dx, dy, g.targets, tol);
    cmd.setLive({
      kind: 'move',
      boxes: Object.fromEntries(Object.entries(g.boxes).map(([id, b]) => [id, { ...b, x: b.x + m.dx, y: b.y + m.dy }])),
      guides: m.guides,
    });
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    setMarquee(null);
    if (!g) return;
    if (g.kind === 'move' || g.kind === 'resize') cmd.commitLive();
    // A plain click on one of several selected elements selects just that one.
    else if (g.kind === 'press' && g.wasSelected && store.getState().selection.length > 1) cmd.select([g.clicked]);
  };

  const onPointerCancel = () => {
    gesture.current = null;
    setMarquee(null);
    cmd.setLive(null);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    // Pointer capture makes the canvas the target: look at what is under the pointer.
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const id = under?.closest('[data-element]')?.getAttribute('data-element');
    const el = elements.find((x) => x.id === id);
    if (el?.type === 'text' && !el.locked) cmd.setEditing(el.id);
  };

  const editing = elements.find((e): e is TextElement => e.id === editingId && e.type === 'text') ?? null;
  const picked = new Set(selection);

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          ref={scroller}
          className="relative min-h-0 flex-1 overflow-auto bg-slate-200/70"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(FIELD_MIME)) e.preventDefault();
          }}
          onDrop={(e) => {
            const field = e.dataTransfer.getData(FIELD_MIME);
            if (!field) return;
            e.preventDefault();
            const p = toMm(e);
            cmd.add(newFieldText(field, p, geometry));
          }}
        >
          <div className="flex min-h-full w-max min-w-full items-center justify-center">
            <div className="relative">
              <svg
                ref={svg}
                data-testid="canvas"
                width={W * zoom + 2 * CANVAS_PAD}
                height={H * zoom + 2 * CANVAS_PAD}
                viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`}
                className="tag-svg block touch-none select-none"
                textRendering="geometricPrecision"
                role="img"
                aria-label="Tag design"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerCancel}
                onDoubleClick={onDoubleClick}
              >
                <defs>
                  <pattern id="mm-grid" width={1} height={1} patternUnits="userSpaceOnUse">
                    <path d="M1 0H0V1" fill="none" stroke="var(--color-slate-200)" strokeWidth={1 / zoom} />
                  </pattern>
                </defs>
                <Rulers W={W} H={H} zoom={zoom} />
                <rect width={W} height={H} fill="#fff" className="drop-shadow-sm" />
                {showGrid && <rect width={W} height={H} fill="url(#mm-grid)" pointerEvents="none" />}
                <rect
                  x={2}
                  y={2}
                  width={Math.max(0, W - 4)}
                  height={Math.max(0, H - 4)}
                  fill="none"
                  stroke="var(--color-sky-300)"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
                {elements.map((el) => (
                  <g key={el.id} data-selected={picked.has(el.id) ? '' : undefined}>
                    <ElementView el={el} level={levels.get(el.id) ?? null} />
                  </g>
                ))}
                <rect
                  width={W}
                  height={H}
                  fill="none"
                  stroke="var(--color-slate-400)"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
                <SelectionOverlay zoom={zoom} />
                {marquee && (
                  <rect
                    {...{ x: marquee.x, y: marquee.y, width: marquee.w, height: marquee.h }}
                    fill="var(--color-emerald-500)"
                    fillOpacity={0.1}
                    stroke="var(--color-emerald-600)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              {editing && <InlineText el={editing} zoom={zoom} />}
            </div>
          </div>
          {elements.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-6 text-center text-sm text-slate-600">
              Click a field or shape on the left to add it, or drag a field onto the label.
            </div>
          )}
        </div>
      </ContextMenu.Trigger>
      <CanvasMenu />
    </ContextMenu.Root>
  );
}

function CanvasMenu() {
  const { store } = useEditorEnv();
  const cmd = useCommands();
  const count = useEditor((s) => s.selection.length);
  const canPaste = useEditor((s) => s.clipboard.length > 0);
  const one = useEditor((s) => (s.selection.length === 1 ? s.doc.elements.find((e) => e.id === s.selection[0]) : undefined));
  const item = (label: string, run: () => void, shortcut = '', disabled = false, danger = false) => (
    <ContextMenu.Item
      disabled={disabled}
      onSelect={run}
      className={cn(
        'flex cursor-default items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-sm outline-none data-disabled:opacity-40 data-highlighted:bg-slate-100',
        danger ? 'text-rose-700 data-highlighted:bg-rose-50' : 'text-slate-800',
      )}
    >
      {label}
      <span className="text-xs text-slate-400">{shortcut}</span>
    </ContextMenu.Item>
  );
  const none = count === 0;
  const line = <ContextMenu.Separator className="my-1 h-px bg-slate-200" />;
  return (
    <ContextMenu.Portal>
      <ContextMenu.Content className="z-50 min-w-52 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {item('Cut', cmd.cut, 'Ctrl X', none)}
        {item('Copy', cmd.copy, 'Ctrl C', none)}
        {item('Paste', cmd.paste, 'Ctrl V', !canPaste)}
        {item('Duplicate', cmd.duplicate, 'Ctrl D', none)}
        {line}
        {item('Bring to front', () => cmd.order('front'), 'Ctrl Shift ]', none)}
        {item('Send to back', () => cmd.order('back'), 'Ctrl Shift [', none)}
        {item('Turn 90°', cmd.rotate, 'R', none)}
        {line}
        {item(one?.locked ? 'Unlock' : 'Lock', () => one && cmd.update([one.id], { locked: !one.locked }), '', !one)}
        {item('Delete', () => cmd.remove(store.getState().selection), 'Del', none, true)}
      </ContextMenu.Content>
    </ContextMenu.Portal>
  );
}
