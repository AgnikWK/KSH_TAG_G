'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  History,
  LayoutTemplate,
  LogIn,
  LogOut,
  ScanBarcode,
  ShieldCheck,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export interface NavUser {
  username: string;
  displayName: string;
  role: 'admin' | 'staff';
}

interface Tab {
  href: string;
  label: string;
  icon: typeof ScanBarcode;
  /** Shown only to signed-in users / admins. */
  need?: 'user' | 'admin';
}

const TABS: Tab[] = [
  { href: '/', label: 'Search & print', icon: ScanBarcode },
  { href: '/upload', label: 'Upload CSV', icon: Upload },
  { href: '/templates', label: 'Templates', icon: LayoutTemplate },
  { href: '/history', label: 'History', icon: History, need: 'user' },
  { href: '/admin/users', label: 'Users', icon: Users, need: 'admin' },
];

/**
 * Page tabs and the account menu. Pages rendered on the server pass the user; the public Upload CSV page
 * asks /api/auth/me quietly (and still works when the server or database is down).
 */
let mePromise: Promise<NavUser | null> | null = null;
const fetchMe = () =>
  (mePromise ??= fetch('/api/auth/me', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<{ user?: NavUser }>) : null))
    .then((b) => b?.user ?? null)
    .catch(() => null));

/** The given user, or (on public pages, `given` undefined) the signed-in user if there is one. */
function useNavUser(given: NavUser | null | undefined): NavUser | null {
  const [fetched, setFetched] = useState<NavUser | null>(null);
  useEffect(() => {
    if (given !== undefined) return;
    let alive = true;
    void fetchMe().then((u) => alive && setFetched(u));
    return () => {
      alive = false;
    };
  }, [given]);
  return given === undefined ? fetched : given;
}

export function PageTabs({ user: given }: { user?: NavUser | null }) {
  const pathname = usePathname();
  const user = useNavUser(given);

  const tabs = TABS.filter((t) => !t.need || (t.need === 'user' ? !!user : user?.role === 'admin'));
  const active = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <nav aria-label="Pages" className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={active(t.href) ? 'page' : undefined}
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600',
            active(t.href) ? 'bg-emerald-50 text-emerald-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
          )}
        >
          <t.icon className="size-4" aria-hidden />
          <span className={cn(t.href !== '/' && 'sr-only md:not-sr-only')}>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function AccountMenu({ user: given }: { user?: NavUser | null }) {
  const user = useNavUser(given);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  if (!user) {
    return (
      <Link
        href="/login"
        className="ml-1 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      >
        <LogIn className="size-4" aria-hidden />
        <span className="sr-only sm:not-sr-only">Sign in</span>
      </Link>
    );
  }

  const logout = async () => {
    setBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  };

  const initials = (user.displayName || user.username).slice(0, 2).toUpperCase();
  return (
    <div ref={ref} className="relative ml-1 shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg pr-1.5 pl-1 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-slate-800 text-[11px] font-semibold text-white">
          {initials}
        </span>
        <ChevronDown className="size-3.5 text-slate-500" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 px-3.5 py-3">
            <UserRound className="size-4 text-slate-400" aria-hidden />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{user.displayName || user.username}</p>
              <p className="flex items-center gap-1 truncate text-xs text-slate-500">
                {user.username}
                {user.role === 'admin' && (
                  <>
                    {' · '}
                    <ShieldCheck className="size-3 text-emerald-700" aria-hidden /> Admin
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={logout}
            className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <LogOut className="size-4" aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
