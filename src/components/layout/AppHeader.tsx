import type { ReactNode } from 'react';
import Link from 'next/link';
import { Tag } from 'lucide-react';
import { siteConfig } from '@/config/site';
import { AccountMenu, PageTabs, type NavUser } from './MainNav';

/**
 * Top bar: logo, page tabs, page-specific buttons (`actions`) and the account menu.
 * `user` = the signed-in user (server pages); leave it out on public pages.
 */
export function AppHeader({ actions, user }: { actions?: ReactNode; user?: NavUser | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label={`${siteConfig.name} home`}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white shadow-sm">
            <Tag className="size-4.5" aria-hidden />
          </span>
          <span className="hidden leading-tight 2xl:block">
            <span className="block text-[15px] font-semibold text-slate-900">{siteConfig.name}</span>
            <span className="block text-xs text-slate-500">{siteConfig.store}</span>
          </span>
        </Link>
        <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" aria-hidden />
        <div className="min-w-0 flex-1">
          <PageTabs user={user} />
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{actions}</div>}
        <AccountMenu user={user} />
      </div>
    </header>
  );
}
