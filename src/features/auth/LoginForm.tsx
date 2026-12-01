'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { CircleAlert, Eye, EyeOff, KeyRound, Lock, Tag, Upload, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils/cn';

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; locked: boolean } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !pin) {
      setError({ text: 'Enter your username and PIN.', locked: false });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, pin }),
      });
      if (res.ok) {
        router.replace(next);
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      setError({ text: body?.error ?? `Sign-in failed (HTTP ${res.status}).`, locked: body?.code === 'locked' });
      setPin('');
    } catch {
      setError({ text: 'The server cannot be reached. Check the internet connection, or use Upload CSV.', locked: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-emerald-50/70 via-slate-50 to-slate-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-md">
            <Tag className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 text-xl font-semibold text-slate-900">{siteConfig.name}</h1>
          <p className="mt-1 text-sm text-slate-500">{siteConfig.store} · sign in to search and print</p>
        </div>

        <form onSubmit={submit} noValidate className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <label htmlFor="username" className="block text-sm font-medium text-slate-700">
            Username
          </label>
          <div className="relative mt-1.5">
            <UserRound
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              id="username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-11 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-[15px] text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              placeholder="Your username"
            />
          </div>

          <label htmlFor="pin" className="mt-4 block text-sm font-medium text-slate-700">
            PIN
          </label>
          <div className="relative mt-1.5">
            <KeyRound
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              id="pin"
              name="pin"
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              className="h-11 w-full rounded-lg border border-slate-300 bg-white pr-11 pl-9 font-mono text-[15px] tracking-[0.3em] text-slate-900 shadow-xs outline-none placeholder:tracking-normal placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              placeholder="Digits only"
            />
            <button
              type="button"
              onClick={() => setShowPin((s) => !s)}
              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              {showPin ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className={cn(
                'mt-4 flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm',
                error.locked ? 'bg-amber-50 text-amber-900' : 'bg-rose-50 text-rose-800',
              )}
            >
              {error.locked ? (
                <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              )}
              {error.text}
            </p>
          )}

          <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-5 w-full">
            Sign in
          </Button>
          <p className="mt-3 text-center text-xs text-slate-500">5 wrong PINs lock the account for 15 minutes.</p>
        </form>

        <div className="mt-4 rounded-xl border border-slate-200 bg-white/70 p-4 text-sm text-slate-600">
          <p>
            <strong className="font-semibold text-slate-800">No login needed</strong> to make tags from a CSV or Excel file.
          </p>
          <Link
            href="/upload"
            className="mt-2 inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:text-emerald-800"
          >
            <Upload className="size-4" aria-hidden />
            Open Upload CSV
          </Link>
        </div>
      </div>
    </div>
  );
}
