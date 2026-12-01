'use client';
import { useId, useState, type ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { cn } from '@/lib/utils/cn';

export const inputClass =
  'h-8 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50 disabled:text-slate-400';

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-slate-200 px-4 py-3.5 last:border-b-0">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
        {action}
      </div>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

export function Row({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2">
      <label htmlFor={id} className="text-sm text-slate-600">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

interface NumberProps {
  id?: string;
  value: number | null;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Short text inside the box, e.g. "X" or "pt". */
  prefix?: string;
  suffix?: string;
  label?: string;
  disabled?: boolean;
}

/** Number box: applies on Enter or when it loses focus; ↑ ↓ step (Shift × 10). Empty or wrong text goes back. */
export function NumberInput({
  id,
  value,
  onChange,
  min = -1e6,
  max = 1e6,
  step = 1,
  prefix,
  suffix,
  label,
  disabled,
}: NumberProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === null ? '' : String(Math.round(value * 100) / 100);
  const apply = (text: string) => {
    const n = Number(text.replace(',', '.'));
    if (text.trim() === '' || !Number.isFinite(n)) return;
    const next = Math.min(max, Math.max(min, n));
    // Looking at a value (rounded to 0.01) and leaving must not change it.
    if (value === null || Math.abs(next - Math.round(value * 100) / 100) > 1e-9) onChange(next);
  };
  return (
    <div className="relative min-w-0">
      {prefix && (
        <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-slate-400">{prefix}</span>
      )}
      <input
        id={id}
        aria-label={label}
        disabled={disabled}
        inputMode="decimal"
        autoComplete="off"
        value={draft ?? shown}
        placeholder={value === null ? 'Mixed' : undefined}
        onFocus={(e) => {
          setDraft(shown);
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null) apply(draft);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          else if (e.key === 'Escape') {
            setDraft(null);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const from = Number(draft ?? shown) || 0;
            const by = step * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
            const next = Math.round(Math.min(max, Math.max(min, from + by)) * 100) / 100;
            setDraft(String(next));
            onChange(next);
          }
        }}
        className={cn(inputClass, 'tabular-nums', prefix && 'pl-6', suffix && 'pr-8')}
      />
      {suffix && (
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>
      )}
    </div>
  );
}

export function Select<T extends string | number>({
  id,
  value,
  options,
  onChange,
  label,
}: {
  id?: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <select
      id={id}
      aria-label={label}
      value={String(value)}
      onChange={(e) => {
        const hit = options.find((o) => String(o.value) === e.target.value);
        if (hit) onChange(hit.value);
      }}
      className={inputClass}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** A few choices side by side (icons or short words). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | null;
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md bg-slate-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.label}
          title={o.label}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex h-7 min-w-0 flex-1 items-center justify-center rounded px-1.5 text-xs font-medium transition-colors',
            'focus-visible:outline-2 focus-visible:outline-emerald-600',
            o.value === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
  );
}

/** Icon button with a tooltip. */
export function IconButton({
  label,
  shortcut,
  children,
  active,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string; active?: boolean }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          className={cn(
            'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900',
            'focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:pointer-events-none disabled:opacity-35',
            active && 'bg-emerald-50 text-emerald-800',
            className,
          )}
          {...props}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="z-50 rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white shadow-lg select-none"
        >
          {label}
          {shortcut && <span className="ml-1.5 text-slate-400">{shortcut}</span>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
