'use client';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';

/** Drafts live in the browser, so there is nothing to render on the server. */
const TemplateEditor = dynamic(
  () => import('@/features/template-editor/components/TemplateEditor').then((m) => m.TemplateEditor),
  { ssr: false, loading: () => <p className="p-10 text-center text-sm text-slate-500">Opening the editor…</p> },
);

export function EditorPage() {
  const id = useSearchParams().get('id') ?? '';
  return <TemplateEditor key={id} draftId={id} />;
}
