import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EditorPage } from './EditorPage';

export const metadata: Metadata = { title: 'Edit template · KSH Tag Studio' };

export default function EditTemplatePage() {
  return (
    <Suspense>
      <EditorPage />
    </Suspense>
  );
}
