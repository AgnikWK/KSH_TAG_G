import type { Metadata } from 'next';
import { ServiceDown } from '@/components/layout/ServiceDown';
import { PrintHistory } from '@/features/admin/PrintHistory';
import { pageAuth } from '@/server/auth/page';

export const metadata: Metadata = { title: 'Print history · KSH Tag Studio' };
export const dynamic = 'force-dynamic';

/** Every OK / Generate and Test print. Staff see their own; admins see everyone's. */
export default async function HistoryPage() {
  const auth = await pageAuth('/history');
  if (!auth.ok) return <ServiceDown reason={auth.reason} />;
  return <PrintHistory user={auth.nav} />;
}
