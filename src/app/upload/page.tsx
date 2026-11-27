import type { Metadata } from 'next';
import { TagStudio } from '@/features/tag-studio';

export const metadata: Metadata = { title: 'Upload CSV · KSH Tag Studio' };

/**
 * Phase 1: CSV / Excel → tags, entirely in the browser. Public (no login) and independent of
 * Shopify and the database, so it keeps working as the fallback when those are down.
 */
export default function UploadPage() {
  return <TagStudio />;
}
