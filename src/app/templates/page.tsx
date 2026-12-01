import type { Metadata } from 'next';
import { TemplateGallery } from '@/features/templates/TemplateGallery';

export const metadata: Metadata = { title: 'Templates · KSH Tag Studio' };

export default function TemplatesPage() {
  return <TemplateGallery />;
}
