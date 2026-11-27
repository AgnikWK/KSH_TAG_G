import 'server-only';
import { redirect } from 'next/navigation';
import type { NavUser } from '@/components/layout/MainNav';
import { getSessionUser, type SessionUser } from './current';

export type PageAuth = { ok: true; user: SessionUser; nav: NavUser } | { ok: false; reason: string };

/**
 * For signed-in pages (server components). Not signed in → /login. If the login check itself fails
 * (database or settings), the page shows a notice that points to Upload CSV instead of crashing.
 */
export async function pageAuth(path: string, role?: 'admin'): Promise<PageAuth> {
  let user: SessionUser | null;
  try {
    user = await getSessionUser();
  } catch (e) {
    console.error('Login check failed:', e);
    return { ok: false, reason: 'Sign-in is not available right now (the database or the server settings cannot be reached).' };
  }
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (role === 'admin' && user.role !== 'admin') redirect('/');
  return { ok: true, user, nav: { username: user.username, displayName: user.displayName, role: user.role } };
}
