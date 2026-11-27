import Link from 'next/link';
import { CloudOff, Upload } from 'lucide-react';
import { AppHeader } from './AppHeader';

/** Shown instead of a signed-in page when the server cannot check the login. Upload CSV always works. */
export function ServiceDown({ reason }: { reason: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader user={null} />
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <CloudOff className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-slate-900">Search & print is offline</h1>
          <p className="mt-2 text-sm text-slate-600">{reason}</p>
          <p className="mt-2 text-sm text-slate-600">You can still make tags from a CSV or Excel file.</p>
          <Link
            href="/upload"
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
          >
            <Upload className="size-4" aria-hidden />
            Open Upload CSV
          </Link>
        </div>
      </main>
    </div>
  );
}
