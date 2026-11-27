import { SUGGEST_MIN_CHARS, cleanQuery, isCodeQuery, isPrintable, resolveVariants, type ResolvedItem } from '@/core/shopify';
import type { ShopifyReader } from './shopify/reader';

export interface SearchResult {
  query: string;
  /** The query was a code and matched a barcode/SKU exactly (a scanner hit: add it straight away). */
  exact: boolean;
  items: ResolvedItem[];
}

/** Most tags returned for one title search. */
export const MAX_RESULTS = 30;

/**
 * Search & print lookup: a code (scanner or typed) is looked up exactly by barcode/SKU; if that finds
 * nothing, or the text has spaces, the words are searched in product titles.
 */
export async function searchCatalog(reader: ShopifyReader, text: string): Promise<SearchResult> {
  const q = cleanQuery(text);
  if (q === '') return { query: q, exact: false, items: [] };
  if (isCodeQuery(q)) {
    const items = resolveVariants(await reader.findByCode(q));
    if (items.length > 0) {
      // Put the tag whose ScanIdentifier is exactly the code first.
      const want = q.toLowerCase();
      items.sort((a, b) => Number(b.scanIdentifier.toLowerCase() === want) - Number(a.scanIdentifier.toLowerCase() === want));
      return { query: q, exact: true, items };
    }
  }
  // Printable tags first, then known products that are blocked, unknown product types last.
  const rank = (i: ResolvedItem) => (isPrintable(i) ? 0 : i.family !== 'unknown' ? 1 : 2);
  const items = resolveVariants(await reader.searchTitle(q))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map((x) => x.item)
    .slice(0, MAX_RESULTS);
  return { query: q, exact: false, items };
}

/**
 * Generate time: read every code again from Shopify (the browser never decides prices).
 * Returns the tag whose ScanIdentifier is the code, or `null` when Shopify no longer has it.
 */
export async function resolveCodes(reader: ShopifyReader, codes: readonly string[]): Promise<Map<string, ResolvedItem | null>> {
  const unique = [...new Set(codes)];
  const out = new Map<string, ResolvedItem | null>();
  // A few at a time: well inside Shopify's rate limit, and fast enough for 20-50 products.
  const CONCURRENCY = 4;
  for (let i = 0; i < unique.length; i += CONCURRENCY) {
    const batch = unique.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map((code) => reader.findByCode(code)));
    batch.forEach((code, j) => {
      const want = code.toLowerCase();
      const item = resolveVariants(results[j]).find((it) => it.scanIdentifier.toLowerCase() === want) ?? null;
      out.set(code, item);
    });
  }
  return out;
}

/** Most suggestions shown under the search box. */
export const MAX_SUGGESTIONS = 12;

/**
 * Live suggestions while staff type (e.g. "bt5" → every bt5… style, "pant" → titles with "pant").
 * Order: exact code, then codes starting with the text, then the rest; printable before blocked.
 * Picking one looks the code up exactly again, so the full size range and prices are always current.
 */
export async function suggestCatalog(reader: ShopifyReader, text: string): Promise<SearchResult> {
  const q = cleanQuery(text);
  if (q.length < SUGGEST_MIN_CHARS) return { query: q, exact: false, items: [] };
  const lower = q.toLowerCase();
  const codeRank = (i: ResolvedItem) => {
    const codes = [i.scanIdentifier, ...i.skus].map((c) => c.toLowerCase());
    if (codes.includes(lower)) return 0;
    if (codes.some((c) => c.startsWith(lower))) return 1;
    return 2;
  };
  // Exact code first; then printable; then KSH items only missing an MRP; other blocked styles; unknown types last.
  const printRank = (i: ResolvedItem) =>
    isPrintable(i) ? 0 : i.family === 'unknown' ? 4 : i.scanIdentifier && i.ourPrice !== null ? 1 : i.ourPrice !== null ? 2 : 3;
  const items = resolveVariants(await reader.suggest(q))
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        Number(codeRank(a.item) > 0) - Number(codeRank(b.item) > 0) ||
        printRank(a.item) - printRank(b.item) ||
        codeRank(a.item) - codeRank(b.item) ||
        a.index - b.index,
    )
    .map((x) => x.item)
    .slice(0, MAX_SUGGESTIONS);
  return { query: q, exact: false, items };
}
