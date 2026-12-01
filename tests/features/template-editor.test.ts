import { describe, expect, it } from 'vitest';
import {
  BUILTIN_TEMPLATES,
  HANDLES,
  ROTATIONS,
  SAMPLE_TAG,
  alignBox,
  blankTemplate,
  compileTemplate,
  distribute,
  makeElement,
  parseTemplate,
  resizeBox,
  scaleWithin,
  snapMove,
  snapTargets,
  unionBox,
} from '@/core/templates';
import { HISTORY_LIMIT, boxOf, createEditorStore } from '@/features/template-editor/state/editor-store';
import { metrics } from '../helpers/fixtures';

const LABEL = { widthMm: 100, lengthMm: 50, orientation: 'horizontal' } as const;
const rect = (id: string, x: number, y: number, w = 10, h = 5, more: object = {}) =>
  makeElement({ type: 'rect', id, x, y, w, h, ...more });
const setup = (...els: ReturnType<typeof rect>[]) => {
  const store = createEditorStore({ ...blankTemplate(LABEL), elements: els });
  const get = () => store.getState();
  const el = (id: string) => get().doc.elements.find((e) => e.id === id)!;
  return { get, el, ids: () => get().doc.elements.map((e) => e.id) };
};
const abc = () => setup(rect('a', 0, 0), rect('b', 20, 10), rect('c', 60, 30));

describe('geometry', () => {
  const box = { x: 10, y: 10, w: 20, h: 10 };

  it('every handle keeps the opposite side in place and never flips', () => {
    for (const h of HANDLES) {
      for (const [dx, dy] of [
        [3, 2],
        [-4, -3],
        [500, 500],
        [-500, -500],
      ]) {
        const r = resizeBox(box, h, dx, dy).box;
        expect(r.w).toBeGreaterThanOrEqual(0.5);
        expect(r.h).toBeGreaterThanOrEqual(0.5);
        if (h.includes('w')) expect(r.x + r.w).toBeCloseTo(30);
        else expect(r.x).toBe(10);
        if (h.includes('n')) expect(r.y + r.h).toBeCloseTo(20);
        else expect(r.y).toBe(10);
      }
    }
  });

  it('keeps the proportions when asked', () => {
    for (const h of HANDLES) {
      const r = resizeBox(box, h, 7, -3, { ratio: true }).box;
      expect(r.w / r.h).toBeCloseTo(2);
    }
  });

  it('snaps a move to the label centre, and leaves it alone when far', () => {
    const t = snapTargets(100, 50, []);
    const near = snapMove(box, 29.7, 0, t, 0.5);
    expect(near.dx).toBeCloseTo(30);
    expect(near.guides).toContainEqual({ axis: 'x', at: 50 });
    expect(snapMove(box, 25, 3, t, 0.5)).toEqual({ dx: 25, dy: 3, guides: [] });
  });

  it('snaps a resized edge to another element', () => {
    const t = snapTargets(100, 50, [{ x: 40, y: 0, w: 10, h: 10 }]);
    expect(resizeBox(box, 'e', 9.8, 0, { targets: t, tol: 0.5 })).toMatchObject({
      box: { w: 30 },
      guides: [{ axis: 'x', at: 40 }],
    });
  });

  it('aligns, distributes and scales groups', () => {
    const to = { x: 0, y: 0, w: 100, h: 50 };
    expect(alignBox(box, to, 'right').x).toBe(80);
    expect(alignBox(box, to, 'middle').y).toBe(20);
    const d = distribute([box, { ...box, x: 80 }, { ...box, x: 31 }], 'x');
    expect(d.map((b) => b.x)).toEqual([10, 80, 45]);
    expect(scaleWithin(box, { x: 0, y: 0, w: 40, h: 20 }, { x: 0, y: 0, w: 80, h: 40 })).toEqual({ x: 20, y: 20, w: 40, h: 20 });
    expect(unionBox([])).toBeNull();
  });
});

describe('editor store', () => {
  it('a drag is one undo step, whatever the number of moves', () => {
    const { get, el } = abc();
    for (let i = 1; i <= 50; i++) get().setLive({ kind: 'move', boxes: { a: { x: i, y: i, w: 10, h: 5 } }, guides: [] });
    expect(el('a').x).toBe(0);
    get().commitLive();
    expect(el('a')).toMatchObject({ x: 50, y: 50 });
    expect(get().past).toHaveLength(1);
    get().undo();
    expect(el('a').x).toBe(0);
    get().redo();
    expect(el('a').x).toBe(50);
  });

  it('typing and nudging merge into one step; a change of selection starts a new one', () => {
    const { get, el } = abc();
    get().select(['a']);
    for (let i = 0; i < 300; i++) get().nudge(25.4 / 300, 0);
    // 300 dots are exactly one inch: the steps do not drift.
    expect(Math.abs(el('a').x - 25.4)).toBeLessThan(0.02);
    expect(get().past).toHaveLength(1);
    get().select(['b']);
    get().nudge(1, 0);
    expect(get().past).toHaveLength(2);
  });

  it('a change that changes nothing is not an undo step', () => {
    const { get } = abc();
    get().update(['a'], { x: 0 });
    get().setLabel({ ...LABEL });
    get().reorder(['a', 'b', 'c']);
    expect(get().past).toHaveLength(0);
  });

  it('undo goes back 100 steps and forward again; a new change clears redo; the list is limited', () => {
    const { get, el } = abc();
    for (let i = 1; i <= 100; i++) get().update(['a'], { x: i });
    for (let i = 0; i < 100; i++) get().undo();
    expect(el('a').x).toBe(0);
    get().undo();
    for (let i = 0; i < 100; i++) get().redo();
    expect(el('a').x).toBe(100);
    get().undo();
    get().update(['a'], { x: 7 });
    expect(get().future).toEqual([]);
    for (let i = 0; i < HISTORY_LIMIT + 50; i++) get().update(['a'], { x: 200 + i });
    expect(get().past).toHaveLength(HISTORY_LIMIT);
  });

  it('copy, paste, cut and duplicate make new ids and select the new elements', () => {
    const { get, ids } = abc();
    get().select(['a', 'b']);
    get().copy();
    get().paste();
    get().paste();
    expect(ids()).toHaveLength(7);
    expect(new Set(ids()).size).toBe(7);
    expect(get().selection).toHaveLength(2);
    get().duplicate();
    expect(ids()).toHaveLength(9);
    get().cut();
    expect(ids()).toHaveLength(7);
    expect(parseTemplate(get().doc).ok).toBe(true);
  });

  it('locked elements are not moved, removed, aligned or turned', () => {
    const { get, el } = setup(rect('a', 3, 3, 10, 5, { locked: true }), rect('b', 20, 10));
    const before = el('a');
    get().select(['a']);
    get().nudge(1, 1);
    get().align('right');
    get().rotate();
    get().remove(['a']);
    expect(el('a')).toBe(before);
  });

  it('four quarter turns bring an element back, and each step stays printable', () => {
    const { get, el } = setup(rect('a', 30, 20, 12, 5));
    get().select(['a']);
    const start = boxOf(el('a'));
    for (const r of [90, 180, 270, 0]) {
      get().rotate();
      expect(el('a').rotation).toBe(r);
      expect(ROTATIONS).toContain(el('a').rotation);
      expect(parseTemplate(get().doc).ok).toBe(true);
    }
    expect(boxOf(el('a'))).toEqual(start);
  });

  it('stacking order: front, back, one up, one down, also for several', () => {
    const { get, ids } = setup(rect('a', 0, 0), rect('b', 0, 0), rect('c', 0, 0), rect('d', 0, 0));
    get().select(['a', 'b']);
    get().order('up');
    expect(ids()).toEqual(['c', 'a', 'b', 'd']);
    get().order('up');
    get().order('up');
    expect(ids()).toEqual(['c', 'd', 'a', 'b']);
    get().order('down');
    expect(ids()).toEqual(['c', 'a', 'b', 'd']);
    get().order('back');
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
    get().order('front');
    expect(ids()).toEqual(['c', 'd', 'a', 'b']);
  });

  it('aligns one element to the label and several to each other', () => {
    const { get, el } = abc();
    get().select(['a']);
    get().align('center');
    expect(el('a').x).toBe(45);
    get().select(['b', 'c']);
    get().align('top');
    expect(el('c').y).toBe(10);
  });

  it('undo drops selected ids that no longer exist', () => {
    const { get } = abc();
    get().add(rect('new', 1, 1));
    expect(get().selection).toHaveLength(1);
    get().undo();
    expect(get().selection).toEqual([]);
  });

  it('untouched elements keep their identity (so they are not laid out again)', () => {
    const { get, el } = abc();
    const b = el('b');
    get().update(['a'], { x: 5 });
    expect(el('b')).toBe(b);
  });

  it('Classic rebuilt through editor commands prints the same as the built-in', () => {
    const target = BUILTIN_TEMPLATES[0].doc;
    const store = createEditorStore(blankTemplate(target.label, target.name));
    for (const e of target.elements) {
      store.getState().add(makeElement({ ...e, x: 1, y: 1 }));
      const id = store.getState().selection[0];
      store.getState().setBoxes({ [id]: boxOf(e) });
    }
    const ctx = { metrics, date: new Date(2026, 10, 27) };
    expect(compileTemplate(store.getState().doc, SAMPLE_TAG, ctx).ops).toEqual(compileTemplate(target, SAMPLE_TAG, ctx).ops);
  });
});
