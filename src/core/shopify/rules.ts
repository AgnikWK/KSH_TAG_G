/**
 * The docs/04 rules, one small pure function each, so every rule has its own unit test.
 */
import type { ProductFamily, ShopifyVariantData } from './types';

/** Old Wishkaro variant SKU, e.g. `bt539cfe_1-2_Years` (docs/04 "Detect"). */
export const OLD_SKU_RE = /^[A-Za-z0-9]+_\d+-\d+_(Months|Years)$/;
/** Product tag that marks the new KSH Surplus products. */
export const KSH_SURPLUS_TAG = 'KSH-Surplus';

export function hasKshSurplusTag(tags: readonly string[]): boolean {
  const want = KSH_SURPLUS_TAG.toLowerCase();
  return tags.some((t) => t.trim().toLowerCase() === want);
}

/** New = tagged `KSH-Surplus`; old = SKU like `code_0-3_Months`; anything else is unknown. */
export function detectFamily(v: Pick<ShopifyVariantData, 'sku'> & { product: { tags: readonly string[] } }): ProductFamily {
  if (hasKshSurplusTag(v.product.tags)) return 'new';
  if (OLD_SKU_RE.test(v.sku.trim())) return 'old';
  return 'unknown';
}

/** Style (parent) code of an old SKU: the part before the first `_` (`bt539cfe_1-2_Years` → `bt539cfe`). */
export function parentCode(sku: string): string {
  const s = sku.trim();
  const i = s.indexOf('_');
  return i < 0 ? s : s.slice(0, i);
}

/** Size of an old SKU in months: `_0-3_Months` → [0, 3], `_1-2_Years` → [12, 24]. `null` if no such suffix. */
export function sizeMonths(sku: string): [number, number] | null {
  const m = /_(\d+)-(\d+)_(Months|Years)$/i.exec(sku.trim());
  if (!m) return null;
  const k = m[3].toLowerCase() === 'years' ? 12 : 1;
  return [Number(m[1]) * k, Number(m[2]) * k];
}

/** Months as printed: whole years → `nY` (24 → `2Y`, 12 → `1Y`), otherwise `nM` (0 → `0M`, 9 → `9M`). */
export function formatMonths(months: number): string {
  return months > 0 && months % 12 === 0 ? `${months / 12}Y` : `${months}M`;
}

/** En dash with spaces, as on the printed tags and in the sample CSV (`0M – 2Y`). */
export const RANGE_SEP = ' – ';

/**
 * Size range of one colour (docs/04 rule 2): min start – max end over the sizes with KSH stock > 0;
 * when none is in stock, over all sizes. `''` when no SKU has a size suffix.
 */
export function sizeRange(sizes: ReadonlyArray<{ sku: string; available: number | null }>): string {
  const parsed = sizes
    .map((s) => ({ range: sizeMonths(s.sku), inStock: (s.available ?? 0) > 0 }))
    .filter((s): s is { range: [number, number]; inStock: boolean } => s.range !== null);
  if (parsed.length === 0) return '';
  const inStock = parsed.filter((s) => s.inStock);
  const use = inStock.length > 0 ? inStock : parsed;
  const start = Math.min(...use.map((s) => s.range[0]));
  const end = Math.max(...use.map((s) => s.range[1]));
  return `${formatMonths(start)}${RANGE_SEP}${formatMonths(end)}`;
}

/**
 * Tag name of an old product (docs/04 rule 3): drop every title word that, lower-cased, is a prefix of
 * the parent code and has 3+ characters; then tidy spaces, dashes and empty brackets.
 * "Baby Boys Casual T-shirt Shorts bt539" + `bt539cfe` → "Baby Boys Casual T-shirt Shorts".
 */
export function stripStyleCode(title: string, code: string): string {
  const parent = code.trim().toLowerCase();
  // Every run of letters/digits is checked (not only space-separated words), so a code glued to
  // other text also goes: "For Boys-(bt507ppl)" → "For Boys-()" → (tidied below) "For Boys".
  const stripped = title.replace(/[\p{L}\p{N}]+/gu, (run) =>
    parent !== '' && run.length >= 3 && parent.startsWith(run.toLowerCase()) ? '' : run,
  );
  return stripped
    .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|,;:]+|[\s\-–—|,;:]+$/g, '')
    .replace(/\s+([,.])/g, '$1')
    .trim();
}

/** "Color"/"Colour" option of a variant, `''` when none. */
export function colorOption(options: ReadonlyArray<{ name: string; value: string }>): string {
  return options.find((o) => /^colou?r$/i.test(o.name.trim()))?.value ?? '';
}

/** Colour as printed: trailing "-1" removed, then title case ("red-1" → "Red", "light green" → "Light Green"). */
export function normaliseColor(value: string): string {
  return value
    .trim()
    .replace(/\s*-\s*1$/, '')
    .toLowerCase()
    .replace(/(^|[\s/])(\p{L})/gu, (_, pre: string, ch: string) => pre + ch.toUpperCase())
    .replace(/\s+/g, ' ')
    .trim();
}
