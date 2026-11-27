import type { Metadata } from 'next';
import { ServiceDown } from '@/components/layout/ServiceDown';
import { SearchPrint } from '@/features/search-print';
import { pageAuth } from '@/server/auth/page';
import { isMockShopify } from '@/server/env';

export const metadata: Metadata = { title: 'Search & print · KSH Tag Studio' };
export const dynamic = 'force-dynamic';

/** Phase 2: scan / search a product, type the quantity, OK → print PDF + expanded CSV. */
export default async function SearchPrintPage() {
  const auth = await pageAuth('/');
  if (!auth.ok) return <ServiceDown reason={auth.reason} />;
  return <SearchPrint user={auth.nav} mockShopify={isMockShopify()} />;
}
