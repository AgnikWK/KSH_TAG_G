import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/features/auth/LoginForm';
import { getSessionUser } from '@/server/auth/current';

export const metadata: Metadata = { title: 'Sign in · KSH Tag Studio' };
export const dynamic = 'force-dynamic';

/** Only same-site paths are allowed after login (no open redirect). */
function safeNext(next: string | string[] | undefined): string {
  const v = Array.isArray(next) ? next[0] : next;
  return v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/login') ? v : '/';
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  let signedIn = false;
  try {
    signedIn = (await getSessionUser()) !== null;
  } catch {
    // Database down: show the form anyway; the login request will explain.
  }
  if (signedIn) redirect(next);
  return <LoginForm next={next} />;
}
