'use client';
import { CircleAlert, CircleCheck, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils/cn';
import type { DerivedEntry } from '../state/list-reducer';
import { focusQuantity, focusSearch, rupees } from './format';

interface Props {
  rows: DerivedEntry[];
  selectedKey: string | null;
  flashKey: string | null;
  onSelect: (key: string) => void;
  onQuantity: (key: string, value: string) => void;
  onRemove: (key: string) => void;
}

function StatusBadge({ d }: { d: DerivedEntry }) {
  switch (d.status) {
    case 'ready':
      return (
        <Badge tone="success">
          <CircleCheck className="size-3" aria-hidden /> Ready
        </Badge>
      );
    case 'needs-qty':
      return <Badge tone="warning">Type quantity</Badge>;
    case 'bad-qty':
      return <Badge tone="warning">1–999</Badge>;
    default:
      return (
        <Badge tone="danger">
          <CircleAlert className="size-3" aria-hidden /> {d.status === 'blocked' ? 'Blocked' : 'Not printable'}
        </Badge>
      );
  }
}

/** The products to print. Quantity is required (1–999); Enter in Quantity goes back to the scanner field. */
export function ItemsTable({ rows, selectedKey, flashKey, onSelect, onQuantity, onRemove }: Props) {
  const keys = rows.map((r) => r.entry.item.key);
  return (
    <table className="w-full border-separate border-spacing-0 text-sm">
      <thead className="sticky top-0 z-10 bg-slate-50/95 text-left text-xs font-medium tracking-wide text-slate-500 uppercase backdrop-blur">
        <tr>
          <th className="w-10 border-b border-slate-200 py-2.5 pr-2 pl-4 text-right font-medium">#</th>
          <th className="border-b border-slate-200 px-3 py-2.5 font-medium">Product</th>
          <th className="hidden border-b border-slate-200 px-3 py-2.5 text-right font-medium md:table-cell">MRP</th>
          <th className="border-b border-slate-200 px-3 py-2.5 text-right font-medium">Our price</th>
          <th className="hidden border-b border-slate-200 px-3 py-2.5 text-right font-medium xl:table-cell">Stock</th>
          <th className="border-b border-slate-200 px-3 py-2.5 font-medium">Quantity</th>
          <th className="hidden border-b border-slate-200 px-3 py-2.5 font-medium sm:table-cell">Status</th>
          <th className="w-10 border-b border-slate-200 py-2.5 pr-4 pl-1">
            <span className="sr-only">Remove</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d, i) => {
          const { item, quantity } = d.entry;
          const selected = item.key === selectedKey;
          const printable = d.status !== 'blocked' && d.status !== 'error';
          const tag = d.row?.tag ?? null;
          return (
            <tr
              key={item.key}
              onClick={() => onSelect(item.key)}
              aria-selected={selected}
              className={cn(
                'group cursor-pointer transition-colors',
                selected ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50',
                item.key === flashKey && 'animate-[pulse_0.8s_ease-in-out_2]',
              )}
            >
              <td
                className={cn(
                  'border-b border-slate-100 py-3 pr-2 pl-4 text-right align-top text-xs text-slate-400 tabular-nums',
                  selected && 'shadow-[inset_3px_0_0_var(--color-emerald-600)]',
                )}
              >
                {i + 1}
              </td>
              <td className="max-w-0 border-b border-slate-100 px-3 py-3 align-top">
                <p className="line-clamp-2 font-medium break-words text-slate-900" title={item.productTitle}>
                  {item.productName}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span className="font-mono text-slate-700">{item.scanIdentifier || 'no barcode'}</span>
                  {item.color && <span>· {item.color}</span>}
                  {item.size && <span>· {item.size}</span>}
                  {item.family === 'old' && item.skus.length > 1 && <span>· {item.skus.length} sizes</span>}
                </p>
                {d.reasons.length > 0 && <p className="mt-1 text-xs font-medium text-rose-700">{d.reasons.join(' · ')}</p>}
                {item.warnings.length > 0 && d.status !== 'blocked' && (
                  <p className="mt-1 text-xs text-amber-700">{item.warnings.join(' · ')}</p>
                )}
              </td>
              <td className="hidden border-b border-slate-100 px-3 py-3 text-right align-top text-slate-500 tabular-nums md:table-cell">
                {item.mrp === null ? (
                  <span className="text-rose-600">missing</span>
                ) : (
                  <span className="line-through decoration-slate-300">{rupees(item.mrp)}</span>
                )}
              </td>
              <td className="border-b border-slate-100 px-3 py-3 text-right align-top tabular-nums">
                <span className="font-semibold text-slate-900">{tag ? rupees(tag.ourPrice) : rupees(item.ourPrice, true)}</span>
                {tag && tag.youSave > 0 && <p className="text-xs text-emerald-700">save {rupees(tag.youSave)}</p>}
              </td>
              <td className="hidden border-b border-slate-100 px-3 py-3 text-right align-top text-xs text-slate-500 tabular-nums xl:table-cell">
                {item.stock ?? '—'}
              </td>
              <td className="border-b border-slate-100 px-3 py-2 align-top" onClick={(e) => e.stopPropagation()}>
                {printable ? (
                  <input
                    data-qty-key={item.key}
                    aria-label={`Quantity for ${item.scanIdentifier}`}
                    inputMode="numeric"
                    enterKeyHint="next"
                    autoComplete="off"
                    placeholder="Qty"
                    value={quantity}
                    onFocus={() => onSelect(item.key)}
                    onChange={(e) => onQuantity(item.key, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        focusSearch();
                      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        const j = i + (e.key === 'ArrowDown' ? 1 : -1);
                        if (keys[j]) focusQuantity(keys[j]);
                      }
                    }}
                    className={cn(
                      'h-9 w-20 rounded-lg border bg-white px-2.5 text-right font-semibold text-slate-900 tabular-nums shadow-xs outline-none',
                      'focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20',
                      d.status === 'needs-qty' || d.status === 'bad-qty' ? 'border-amber-400 bg-amber-50/60' : 'border-slate-300',
                    )}
                  />
                ) : (
                  <span className="inline-block h-9 w-20 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2.5 text-right leading-9 text-slate-300">
                    —
                  </span>
                )}
              </td>
              <td className="hidden border-b border-slate-100 px-3 py-3 align-top sm:table-cell">
                <StatusBadge d={d} />
              </td>
              <td className="border-b border-slate-100 py-2 pr-4 pl-1 text-right align-top">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(item.key);
                  }}
                  aria-label={`Remove ${item.scanIdentifier}`}
                  className="flex size-9 items-center justify-center rounded-lg text-slate-400 opacity-60 group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
