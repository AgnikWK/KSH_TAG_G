import { roundRupees } from '@/core/tags';

/** ₹ amount as on the tag: whole rupees for our price, MRP as stored (1190, 998.5). */
export const rupees = (n: number | null, whole = false) =>
  n === null ? '—' : `₹${(whole ? roundRupees(n) : Number(n.toFixed(2))).toLocaleString('en-IN')}`;

/** Focus the Quantity box of a list row. */
export function focusQuantity(key: string) {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLInputElement>(`input[data-qty-key="${CSS.escape(key)}"]`);
    el?.focus();
    el?.select();
  });
}

export const SEARCH_INPUT_ID = 'search-print-input';

export function focusSearch() {
  requestAnimationFrame(() => document.getElementById(SEARCH_INPUT_ID)?.focus());
}
