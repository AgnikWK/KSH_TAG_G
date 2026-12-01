'use client';
/**
 * Template drafts kept in this browser. Works without login or server, and is the crash copy of the
 * editor. (Shared templates in the database come on top of this; the interface stays the same.)
 */
import { useSyncExternalStore } from 'react';
import { parseTemplate, type TemplateDoc } from '@/core/templates';

const PREFIX = 'ksh-tag-studio.template.v1.';

export interface LocalDraft {
  id: string;
  doc: TemplateDoc;
  updatedAt: number;
}

const listeners = new Set<() => void>();
let cache: LocalDraft[] | null = null;
const EMPTY: LocalDraft[] = [];

const changed = () => {
  cache = null;
  listeners.forEach((l) => l());
};

function read(key: string): LocalDraft | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(key) ?? 'null') as { doc?: unknown; updatedAt?: unknown } | null;
    const parsed = parseTemplate(v?.doc);
    if (!v || !parsed.ok) return null;
    return { id: key.slice(PREFIX.length), doc: parsed.doc, updatedAt: Number(v.updatedAt) || 0 };
  } catch {
    return null;
  }
}

export function listDrafts(): LocalDraft[] {
  if (cache) return cache;
  const out: LocalDraft[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      const d = key?.startsWith(PREFIX) ? read(key) : null;
      if (d) out.push(d);
    }
  } catch {
    // Storage is blocked: there are no drafts.
  }
  return (cache = out.sort((a, b) => b.updatedAt - a.updatedAt));
}

export const getDraft = (id: string): LocalDraft | null => read(PREFIX + id);

/** False when the browser refuses (storage full or blocked). */
export function saveDraft(id: string, doc: TemplateDoc): boolean {
  try {
    window.localStorage.setItem(PREFIX + id, JSON.stringify({ doc, updatedAt: Date.now() }));
    changed();
    return true;
  } catch {
    return false;
  }
}

export function deleteDraft(id: string): void {
  try {
    window.localStorage.removeItem(PREFIX + id);
  } finally {
    changed();
  }
}

export const newDraftId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Save a document as a new draft; null when the browser refuses. */
export function createDraft(doc: TemplateDoc): string | null {
  const id = newDraftId();
  return saveDraft(id, doc) ? id : null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab saved.
  const other = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(PREFIX)) changed();
  };
  window.addEventListener('storage', other);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', other);
  };
}

/** Drafts of this browser, newest first. */
export function useDrafts(): LocalDraft[] {
  return useSyncExternalStore(subscribe, listDrafts, () => EMPTY);
}
