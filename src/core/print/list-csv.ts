import Papa from 'papaparse';
import type { RawRow } from '../tags/types';

/** Same columns, in the same order, as the Phase 1 input template (samples/ksh_tags_template.csv). */
export const INPUT_COLUMNS = ['ScanIdentifier', 'ProductName', 'Color', 'Size', 'MRP', 'OurPrice', 'Copies'] as const;

/**
 * The Search & print list as a Phase 1 *input* CSV (one row per product, Copies = Quantity).
 * Staff can fix it in Excel (e.g. type a missing MRP) and print it from Upload CSV: the fallback
 * when Shopify or the server is not available. UTF-8, CRLF, trailing newline, like Phase 1 files.
 */
export function toInputCsv(rows: readonly RawRow[]): string {
  const data = rows.map((r) => [r.scanIdentifier, r.productName, r.color, r.size, r.mrp, r.ourPrice, r.copies ?? '']);
  return `${Papa.unparse({ fields: [...INPUT_COLUMNS], data }, { newline: '\r\n', quotes: false })}\r\n`;
}

/** `ksh-tags_list_<YYYY-MM-DD_HHmm>_<products>.csv` */
export function listCsvFileName(stamp: string, products: number): string {
  return `ksh-tags_list_${stamp}_${products}.csv`;
}
