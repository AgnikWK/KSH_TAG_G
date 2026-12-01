'use client';
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { CompileContext, Issue } from '@/core/templates';
import type { TagData, TagGeometry } from '@/core/tags';
import type { EditorState, EditorStore } from '../state/editor-store';

export interface EditorEnv {
  store: EditorStore;
  /** Fonts and the Mfd date. */
  ctx: CompileContext;
  /** The product shown on the canvas. */
  tag: TagData;
  /** Extra columns that can be placed (from the loaded file and the template itself). */
  extraColumns: string[];
  geometry: TagGeometry;
  /** Problems with the product shown. */
  issues: Issue[];
}

const Ctx = createContext<EditorEnv | null>(null);
export const EditorProvider = Ctx.Provider;

export function useEditorEnv(): EditorEnv {
  const env = useContext(Ctx);
  if (!env) throw new Error('useEditorEnv must be used inside <EditorProvider>');
  return env;
}

/** Subscribe to a part of the editor state. */
export function useEditor<T>(selector: (s: EditorState) => T): T {
  return useStore(useEditorEnv().store, selector);
}

/** Commands (never cause a render). */
export function useCommands(): EditorState {
  return useEditorEnv().store.getState();
}
