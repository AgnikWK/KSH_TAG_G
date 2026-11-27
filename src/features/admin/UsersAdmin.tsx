'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  CircleCheck,
  CircleX,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { AppHeader } from '@/components/layout/AppHeader';
import type { NavUser } from '@/components/layout/MainNav';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toaster';
import type { HealthResponse } from '@/core/print/types';
import { cn } from '@/lib/utils/cn';

interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'staff';
  disabled: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

const inputCls =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20';

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(
        new Date(iso),
      )
    : 'Never';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

export function UsersAdmin({ user: me }: { user: NavUser }) {
  const { toast } = useToast();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinFor, setPinFor] = useState<AdminUser | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ users: AdminUser[] }>('/api/admin/users').then(
      (b) => alive && setUsers(b.users),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
    };
  }, []);

  const patch = async (u: AdminUser, change: Record<string, unknown>, done: string) => {
    try {
      const { user } = await api<{ user: AdminUser }>(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify(change),
      });
      setUsers((us) => us?.map((x) => (x.id === user.id ? user : x)) ?? null);
      toast({ tone: 'success', title: done });
      return true;
    } catch (e) {
      toast({ tone: 'error', title: 'Could not save', description: e instanceof Error ? e.message : String(e) });
      return false;
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader user={me} />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900">Users</h1>
          <p className="mt-1 text-sm text-slate-500">
            Staff can search, print and see their own history. Admins also manage users and see everyone&apos;s history.
          </p>

          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            {users === null ? (
              <div className="flex justify-center p-10">
                {error ? (
                  <p className="text-sm text-rose-700">{error}</p>
                ) : (
                  <Loader2 className="size-5 animate-spin text-slate-400" />
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {users.map((u) => {
                  const self = u.username === me.username;
                  return (
                    <li
                      key={u.id}
                      className={cn('flex flex-wrap items-center gap-3 px-4 py-3.5', u.disabled && 'bg-slate-50/80')}
                    >
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                          u.disabled ? 'bg-slate-200 text-slate-500' : 'bg-slate-800 text-white',
                        )}
                      >
                        {(u.displayName || u.username).slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                          {u.displayName || u.username}
                          {u.role === 'admin' ? (
                            <Badge tone="success">
                              <ShieldCheck className="size-3" aria-hidden /> Admin
                            </Badge>
                          ) : (
                            <Badge>Staff</Badge>
                          )}
                          {u.disabled && <Badge tone="danger">Disabled</Badge>}
                          {u.locked && (
                            <Badge tone="warning">
                              <Lock className="size-3" aria-hidden /> Locked
                            </Badge>
                          )}
                          {self && <span className="text-xs font-normal text-slate-400">(you)</span>}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          <span className="font-mono">{u.username}</span> · last sign-in {when(u.lastLoginAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {u.locked && (
                          <Button size="sm" onClick={() => void patch(u, { unlock: true }, `${u.username} unlocked`)}>
                            Unlock
                          </Button>
                        )}
                        <Button size="sm" icon={<KeyRound className="size-3.5" />} onClick={() => setPinFor(u)}>
                          Reset PIN
                        </Button>
                        {!self && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void patch(
                                  u,
                                  { role: u.role === 'admin' ? 'staff' : 'admin' },
                                  `${u.username} is now ${u.role === 'admin' ? 'staff' : 'an admin'}`,
                                )
                              }
                            >
                              {u.role === 'admin' ? 'Make staff' : 'Make admin'}
                            </Button>
                            <Button
                              size="sm"
                              variant={u.disabled ? 'secondary' : 'danger'}
                              onClick={() =>
                                void patch(
                                  u,
                                  { disabled: !u.disabled },
                                  u.disabled ? `${u.username} enabled` : `${u.username} disabled and signed out`,
                                )
                              }
                            >
                              {u.disabled ? 'Enable' : 'Disable'}
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <AddUser onAdded={(u) => setUsers((us) => (us ? [...us, u] : [u]))} />
          <SystemStatus />
        </div>
      </main>

      {pinFor && (
        <ResetPinDialog
          user={pinFor}
          onClose={() => setPinFor(null)}
          onSave={async (pin) => {
            if (await patch(pinFor, { pin }, `New PIN saved for ${pinFor.username}; old sessions signed out`)) setPinFor(null);
          }}
        />
      )}
    </div>
  );
}

function AddUser({ onAdded }: { onAdded: (u: AdminUser) => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState({ username: '', displayName: '', pin: '', role: 'staff' as 'staff' | 'admin' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api<{ user: AdminUser }>('/api/admin/users', { method: 'POST', body: JSON.stringify(form) });
      onAdded(user);
      toast({ tone: 'success', title: `${user.username} added`, description: 'Give them their username and PIN.' });
      setForm({ username: '', displayName: '', pin: '', role: 'staff' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <UserPlus className="size-4 text-emerald-700" aria-hidden /> Add a user
      </h2>
      <div className="mt-3 space-y-3">
        <label className="block text-xs font-medium text-slate-600">
          Username
          <input
            className={cn(inputCls, 'mt-1 font-mono')}
            value={form.username}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
            placeholder="e.g. ravi"
          />
        </label>
        <label className="block text-xs font-medium text-slate-600">
          Name (shown in history)
          <input
            className={cn(inputCls, 'mt-1')}
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
            placeholder="e.g. Ravi Kumar"
          />
        </label>
        <label className="block text-xs font-medium text-slate-600">
          PIN (4–8 digits)
          <input
            className={cn(inputCls, 'mt-1 font-mono tracking-widest')}
            inputMode="numeric"
            autoComplete="new-password"
            value={form.pin}
            maxLength={8}
            onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })}
          />
        </label>
        <fieldset>
          <legend className="text-xs font-medium text-slate-600">Role</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {(['staff', 'admin'] as const).map((r) => (
              <label
                key={r}
                className={cn(
                  'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm',
                  form.role === r
                    ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-600'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                )}
              >
                <input
                  type="radio"
                  name="role"
                  className="sr-only"
                  checked={form.role === r}
                  onChange={() => setForm({ ...form, role: r })}
                />
                {r === 'admin' ? <ShieldCheck className="size-4" aria-hidden /> : <UserRound className="size-4" aria-hidden />}
                {r === 'admin' ? 'Admin' : 'Staff'}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
        <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!form.username || !form.pin}>
          Add user
        </Button>
      </div>
    </form>
  );
}

function ResetPinDialog({
  user,
  onClose,
  onSave,
}: {
  user: AdminUser;
  onClose: () => void;
  onSave: (pin: string) => Promise<void>;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-title"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await onSave(pin);
          setBusy(false);
        }}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
      >
        <h2 id="pin-title" className="text-base font-semibold text-slate-900">
          New PIN for {user.displayName || user.username}
        </h2>
        <p className="mt-1 text-sm text-slate-500">4–8 digits. Their open sessions are signed out and any lock is cleared.</p>
        <input
          autoFocus
          className={cn(inputCls, 'mt-4 font-mono text-base tracking-[0.3em]')}
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={pin.length < 4}>
            Save PIN
          </Button>
        </div>
      </form>
    </div>
  );
}

function SystemStatus() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const fetchHealth = useCallback(
    () =>
      fetch('/api/health', { cache: 'no-store' })
        .then((r) => r.json() as Promise<HealthResponse>)
        .then(setHealth, () => setHealth(null))
        .finally(() => setLoading(false)),
    [],
  );
  const check = () => {
    setLoading(true);
    void fetchHealth();
  };
  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Activity className="size-4 text-emerald-700" aria-hidden /> System status
        </h2>
        <Button size="sm" variant="ghost" aria-label="Check again" onClick={() => void check()} disabled={loading}>
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
        </Button>
      </div>
      {health ? (
        <ul className="mt-3 space-y-2.5">
          {Object.values(health.checks).map((c) => (
            <li key={c.label} className="flex items-start gap-2 text-sm">
              {c.ok ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <CircleX className="mt-0.5 size-4 shrink-0 text-rose-600" aria-hidden />
              )}
              <span className="min-w-0">
                <span className="font-medium text-slate-800">{c.label}</span>
                <span className="block truncate text-xs text-slate-500" title={c.detail}>
                  {c.detail}
                </span>
              </span>
            </li>
          ))}
          {health.mode === 'mock' && <li className="text-xs text-sky-700">Using demo data (USE_MOCK_SHOPIFY=true).</li>}
        </ul>
      ) : (
        !loading && <p className="mt-3 text-sm text-rose-700">The server did not answer.</p>
      )}
    </section>
  );
}
