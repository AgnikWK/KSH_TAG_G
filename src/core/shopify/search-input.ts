/**
 * What staff type or scan → Shopify search strings (Admin API search syntax).
 * Checked against the live store: barcode/sku filters are case-insensitive and work quoted;
 * title words work as `title:*word*` joined with AND.
 */

export const MAX_QUERY_LENGTH = 100;
const MAX_WORDS = 6;

/** Trim, collapse spaces and cut very long input (a scanner that never sends Enter). */
export function cleanQuery(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH);
}

/** One token without spaces = a scanned or typed code (barcode or SKU). */
export function isCodeQuery(q: string): boolean {
  return q !== '' && !/\s/.test(q) && /^[\x21-\x7e]+$/.test(q);
}

/** A value inside double quotes for the search syntax (escape `\` and `"`). */
export function quoteSearchValue(value: string): string {
  return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

/** Variants whose barcode or SKU is exactly `code`. */
export function codeSearch(code: string): string {
  const v = quoteSearchValue(code);
  return `barcode:${v} OR sku:${v}`;
}

/** Variants with any of these barcodes (all sizes of an old colour share one). */
export function barcodesSearch(barcodes: readonly string[]): string {
  return barcodes.map((b) => `barcode:${quoteSearchValue(b)}`).join(' OR ');
}

/** Words of a title search, without characters that have a meaning in the search syntax. */
export function titleWords(q: string): string[] {
  return q
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}-]/gu, ''))
    .filter((w) => w.length >= 2)
    .slice(0, MAX_WORDS);
}

/** Products whose title contains every word (`null` when no usable word). */
export function titleSearch(q: string): string | null {
  const words = titleWords(q);
  return words.length === 0 ? null : words.map((w) => `title:*${w}*`).join(' AND ');
}

/** `gid://shopify/ProductVariant/123` → `123`. */
export function gidNumber(gid: string): string {
  return gid.slice(gid.lastIndexOf('/') + 1);
}

/** Price-list prices for these variants. */
export function variantIdsSearch(variantGids: readonly string[]): string {
  return variantGids.map((id) => `variant_id:${gidNumber(id)}`).join(' OR ');
}

/** Shortest text that asks for live suggestions. */
export const SUGGEST_MIN_CHARS = 2;

/**
 * The start of a code for a prefix search (letters, digits, `-`, `_` only), or null when too short.
 * Checked on the live store: `sku:bt5*` and `sku:15-M-PA*` work unquoted and ignore case.
 */
export function codePrefix(q: string): string | null {
  if (/\s/.test(q.trim())) return null;
  const t = q.trim().replace(/[^A-Za-z0-9_-]/g, '');
  return t.length >= SUGGEST_MIN_CHARS ? t : null;
}

/** Variants whose SKU or barcode starts with `prefix` (from codePrefix). */
export function prefixSearch(prefix: string): string {
  return `sku:${prefix}* OR barcode:${prefix}*`;
}
