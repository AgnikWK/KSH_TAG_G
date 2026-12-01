/**
 * Editor state (zustand, no React or DOM here so every command is unit-tested).
 *
 * The document is immutable and shares what did not change, so undo steps are just references.
 * While dragging only `live` changes: the document (and the undo list) changes once, on release.
 */
import { createStore } from 'zustand/vanilla';
import {
  MAX_ELEMENTS,
  ROTATIONS,
  alignBox,
  distribute,
  tidy,
  tidyBox,
  unionBox,
  type Alignment,
  type Box,
  type Guide,
  type TemplateDoc,
  type TemplateElement,
} from '@/core/templates';
import { labelGeometry, type LabelSpec } from '@/core/tags';

export const HISTORY_LIMIT = 200;

/** What can be changed on an element, whatever its type. */
export type ElementPatch = Record<string, unknown>;

export interface Live {
  kind: 'move' | 'resize';
  boxes: Record<string, Box>;
  guides: Guide[];
}

export interface EditorState {
  doc: TemplateDoc;
  selection: string[];
  /** Text element being typed in on the canvas. */
  editing: string | null;
  live: Live | null;
  past: TemplateDoc[];
  future: TemplateDoc[];
  clipboard: TemplateElement[];
  pasteCount: number;

  load: (doc: TemplateDoc) => void;
  select: (ids: string[]) => void;
  toggle: (id: string) => void;
  setEditing: (id: string | null) => void;
  setLive: (live: Live | null) => void;
  commitLive: () => void;

  /** `merge`: same key as the last change = one undo step (typing, holding an arrow key). */
  update: (ids: string[], patch: ElementPatch | ((e: TemplateElement) => ElementPatch), merge?: string) => void;
  setBoxes: (boxes: Record<string, Box>, merge?: string) => void;
  rename: (name: string) => void;
  setLabel: (label: LabelSpec) => void;
  add: (element: TemplateElement) => void;
  remove: (ids: string[]) => void;
  duplicate: () => void;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  rotate: () => void;
  nudge: (dx: number, dy: number) => void;
  align: (how: Alignment) => void;
  distribute: (axis: 'x' | 'y') => void;
  /** 'front' / 'back' / one step. */
  order: (to: 'front' | 'back' | 'up' | 'down') => void;
  /** New stacking, bottom first. */
  reorder: (ids: string[]) => void;
  undo: () => void;
  redo: () => void;
}

export type EditorStore = ReturnType<typeof createEditorStore>;

let counter = 0;
export function newId(taken: ReadonlySet<string>): string {
  let id: string;
  do {
    counter += 1;
    id = `el${Date.now().toString(36)}${counter.toString(36)}`;
  } while (taken.has(id));
  return id;
}

export const boxOf = (e: Box): Box => ({ x: e.x, y: e.y, w: e.w, h: e.h });

export function createEditorStore(initial: TemplateDoc) {
  let lastMerge: string | null = null;

  return createStore<EditorState>()((set, get) => {
    /** Change the document as one undo step. */
    const commit = (doc: TemplateDoc, more: Partial<EditorState> = {}, merge: string | null = null) => {
      const { doc: before, past } = get();
      if (doc === before) return;
      const merged = merge !== null && merge === lastMerge && past.length > 0;
      lastMerge = merge;
      set({ doc, past: merged ? past : [...past, before].slice(-HISTORY_LIMIT), future: [], ...more });
    };
    const mapElements = (ids: ReadonlySet<string>, fn: (e: TemplateElement) => TemplateElement): TemplateDoc => {
      const { doc } = get();
      let changed = false;
      const elements = doc.elements.map((e) => {
        if (!ids.has(e.id)) return e;
        const next = fn(e);
        if (next !== e) changed = true;
        return next;
      });
      return changed ? { ...doc, elements } : doc;
    };
    /** Selected and not locked, in stacking order. */
    const movable = () => {
      const { doc, selection } = get();
      return doc.elements.filter((e) => selection.includes(e.id) && !e.locked);
    };
    const insert = (elements: TemplateElement[], offset: number) => {
      const { doc } = get();
      const room = MAX_ELEMENTS - doc.elements.length;
      const taken = new Set(doc.elements.map((e) => e.id));
      const added = elements.slice(0, Math.max(0, room)).map((e) => {
        const id = newId(taken);
        taken.add(id);
        return { ...e, id, x: tidy(e.x + offset), y: tidy(e.y + offset), locked: false };
      });
      if (added.length === 0) return;
      commit({ ...doc, elements: [...doc.elements, ...added] }, { selection: added.map((e) => e.id), editing: null });
    };
    const travel = (from: 'past' | 'future') => {
      const s = get();
      const stack = s[from];
      if (stack.length === 0) return;
      const doc = from === 'past' ? stack[stack.length - 1] : stack[0];
      lastMerge = null;
      set({
        doc,
        past: from === 'past' ? s.past.slice(0, -1) : [...s.past, s.doc],
        future: from === 'past' ? [s.doc, ...s.future] : s.future.slice(1),
        selection: s.selection.filter((id) => doc.elements.some((e) => e.id === id)),
        editing: null,
        live: null,
      });
    };

    return {
      doc: initial,
      selection: [],
      editing: null,
      live: null,
      past: [],
      future: [],
      clipboard: [],
      pasteCount: 0,

      load: (doc) => {
        lastMerge = null;
        set({ doc, selection: [], editing: null, live: null, past: [], future: [] });
      },
      select: (ids) => {
        lastMerge = null;
        set({ selection: ids, editing: null });
      },
      toggle: (id) => {
        const { selection } = get();
        set({ selection: selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id], editing: null });
      },
      setEditing: (id) => set({ editing: id, ...(id ? { selection: [id] } : {}) }),
      setLive: (live) => set({ live }),
      commitLive: () => {
        const { live } = get();
        set({ live: null });
        if (live) get().setBoxes(live.boxes);
      },

      update: (ids, patch, merge) =>
        commit(
          mapElements(new Set(ids), (e) => {
            const p = typeof patch === 'function' ? patch(e) : patch;
            const same = Object.entries(p).every(([k, v]) => (e as Record<string, unknown>)[k] === v);
            return same ? e : ({ ...e, ...p } as TemplateElement);
          }),
          {},
          merge ?? null,
        ),
      setBoxes: (boxes, merge) => {
        const ids = Object.keys(boxes);
        get().update(ids, (e) => tidyBox(boxes[e.id]) as unknown as ElementPatch, merge);
      },
      rename: (name) => commit({ ...get().doc, name }, {}, 'rename'),
      setLabel: (label) => {
        const { doc } = get();
        if (
          doc.label.widthMm === label.widthMm &&
          doc.label.lengthMm === label.lengthMm &&
          doc.label.orientation === label.orientation
        )
          return;
        commit({ ...doc, label });
      },
      add: (element) => insert([element], 0),
      remove: (ids) => {
        const { doc, selection } = get();
        const gone = new Set(doc.elements.filter((e) => ids.includes(e.id) && !e.locked).map((e) => e.id));
        if (gone.size === 0) return;
        commit(
          { ...doc, elements: doc.elements.filter((e) => !gone.has(e.id)) },
          { selection: selection.filter((id) => !gone.has(id)), editing: null },
        );
      },
      duplicate: () => {
        const { doc, selection } = get();
        insert(
          doc.elements.filter((e) => selection.includes(e.id)),
          2,
        );
      },
      copy: () => {
        const { doc, selection } = get();
        const clipboard = doc.elements.filter((e) => selection.includes(e.id));
        if (clipboard.length > 0) set({ clipboard, pasteCount: 0 });
      },
      cut: () => {
        get().copy();
        get().remove(get().selection);
      },
      paste: () => {
        const { clipboard, pasteCount } = get();
        if (clipboard.length === 0) return;
        insert(clipboard, 2 * (pasteCount + 1));
        set({ pasteCount: pasteCount + 1 });
      },
      rotate: () => {
        const ids = movable().map((e) => e.id);
        // Around its own centre; the box is stored as seen, so a quarter turn swaps the sides.
        get().update(ids, (e) => ({
          rotation: ROTATIONS[(ROTATIONS.indexOf(e.rotation) + 1) % 4],
          ...tidyBox({ x: e.x + (e.w - e.h) / 2, y: e.y + (e.h - e.w) / 2, w: e.h, h: e.w }),
        }));
      },
      nudge: (dx, dy) => {
        const boxes = Object.fromEntries(movable().map((e) => [e.id, { ...boxOf(e), x: e.x + dx, y: e.y + dy }]));
        // Not tidied to 0.01 mm: a printer dot is 0.0847 mm and the steps must add up.
        const round = (n: number) => Math.round(n * 10_000) / 10_000;
        get().update(Object.keys(boxes), (e) => ({ x: round(boxes[e.id].x), y: round(boxes[e.id].y) }), 'nudge');
      },
      align: (how) => {
        const els = movable();
        const g = labelGeometry(get().doc.label);
        const to = els.length > 1 ? unionBox(els) : { x: 0, y: 0, w: g.w, h: g.h };
        if (to) get().setBoxes(Object.fromEntries(els.map((e) => [e.id, alignBox(boxOf(e), to, how)])));
      },
      distribute: (axis) => {
        const els = movable();
        const boxes = distribute(els.map(boxOf), axis);
        get().setBoxes(Object.fromEntries(els.map((e, i) => [e.id, boxes[i]])));
      },
      order: (to) => {
        const { doc, selection } = get();
        const picked = new Set(selection);
        const els = [...doc.elements];
        if (to === 'front' || to === 'back') {
          const sel = els.filter((e) => picked.has(e.id));
          const rest = els.filter((e) => !picked.has(e.id));
          get().reorder((to === 'front' ? [...rest, ...sel] : [...sel, ...rest]).map((e) => e.id));
          return;
        }
        const step = to === 'up' ? -1 : 1;
        // Go from the end they move towards, so neighbours in the selection do not swap with each other.
        for (let i = to === 'up' ? els.length - 2 : 1; i >= 0 && i < els.length; i += step) {
          const j = i - step;
          if (picked.has(els[i].id) && !picked.has(els[j].id)) [els[i], els[j]] = [els[j], els[i]];
        }
        get().reorder(els.map((e) => e.id));
      },
      reorder: (ids) => {
        const { doc } = get();
        const byId = new Map(doc.elements.map((e) => [e.id, e]));
        const elements = ids.flatMap((id) => byId.get(id) ?? []);
        if (elements.length !== doc.elements.length || elements.every((e, i) => e === doc.elements[i])) return;
        commit({ ...doc, elements });
      },
      undo: () => travel('past'),
      redo: () => travel('future'),
    };
  });
}
