import type { Metadata } from 'next';
import { ServiceDown } from '@/components/layout/ServiceDown';
import { UsersAdmin } from '@/features/admin/UsersAdmin';
import { pageAuth } from '@/server/auth/page';

export const metadata: Metadata = { title: 'Users · KSH Tag Studio' };
export const dynamic = 'force-dynamic';

export default async function UsersPage() {
  const auth = await pageAuth('/admin/users', 'admin');
  if (!auth.ok) return <ServiceDown reason={auth.reason} />;
  return <UsersAdmin user={auth.nav} />;
}
