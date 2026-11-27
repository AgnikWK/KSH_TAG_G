'use client';
import { useEffect } from 'react';
import { ArrowRight, CircleAlert, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { PrintJobConflict } from '@/core/print/types';

const FIELD: Record<string, string> = {
  productName: 'Name',
  color: 'Colour',
  size: 'Size',
  ourPrice: 'Our price',
  mrp: 'MRP',
};

/**
 * Shopify changed between adding a product and pressing Generate (or a product cannot be printed any
 * more). Nothing was printed or saved; staff see exactly what changed and take the new data.
 */
export function ConflictDialog({
  details,
  onAccept,
  onCancel,
}: {
  details: PrintJobConflict['details'];
  onAccept: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-[1px] sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="conflict-title"
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start gap-3 border-b border-slate-100 p-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <RefreshCw className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="conflict-title" className="text-base font-semibold text-slate-900">
              Shopify data changed. Nothing was printed
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Check the new values, then press <strong>OK / Generate</strong> again.
            </p>
          </div>
        </div>
        <div className="max-h-[50vh] space-y-4 overflow-y-auto p-5">
          {details.changes.length > 0 && (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">Product</th>
                  <th className="pb-2 font-medium">Field</th>
                  <th className="pb-2 font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {details.changes.map((c) => (
                  <tr key={`${c.scanIdentifier}-${c.field}`}>
                    <td className="py-2 pr-3 font-mono text-xs text-slate-700">{c.scanIdentifier}</td>
                    <td className="py-2 pr-3 text-slate-600">{FIELD[c.field] ?? c.field}</td>
                    <td className="py-2">
                      <span className="text-slate-400 line-through">{c.before}</span>
                      <ArrowRight className="mx-1.5 inline size-3.5 text-slate-400" aria-hidden />
                      <span className="font-semibold text-slate-900">{c.after}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {details.problems.length > 0 && (
            <ul className="space-y-1.5 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
              {details.problems.map((p) => (
                <li key={p.scanIdentifier} className="flex items-start gap-2">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="font-mono text-xs">{p.scanIdentifier}</span>: {p.reasons.join(', ')} (will not be printed)
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" autoFocus onClick={onAccept}>
            Use the new data
          </Button>
        </div>
      </div>
    </div>
  );
}
