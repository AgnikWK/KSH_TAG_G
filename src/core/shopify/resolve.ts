/**
 * Shopify variants → printable tags (docs/04 "Two product families"):
 *  - old (Wishkaro): one tag per colour. All sizes of a colour share one barcode (the parent code).
 *    OurPrice = highest KSH fixed price over the sizes, Size = range over the in-stock sizes.
 *  - new (KSH Surplus): one tag per variant. ScanIdentifier = the variant barcode (= full SKU).
 * Missing KSH price / MRP / barcode or an unknown product type → Blocked with the reason.
 */
import type { RawRow } from '../tags/types';
import { colorOption, detectFamily, normaliseColor, parentCode, sizeMonths, sizeRange, stripStyleCode } from './rules';
import { BLOCK, type ResolvedItem, type ShopifyVariantData } from './types';

const sum = (xs: Array<number | null>): number | null =>
  xs.some((x) => x !== null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null;

/** Rupees as text for a RawRow / message: 280 → "280", 282.1 → "282.1". */
export function rupeesText(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

function resolveOld(group: ShopifyVariantData[]): ResolvedItem {
  // Smallest size first, so messages and SKU lists read naturally.
  const sizes = [...group].sort((a, b) => (sizeMonths(a.sku)?.[0] ?? 0) - (sizeMonths(b.sku)?.[0] ?? 0));
  const first = sizes[0];
  const barcode = first.barcode.trim();
  const code = parentCode(first.sku);
  const blocked: string[] = [];
  const warnings: string[] = [];

  const colors = [...new Set(sizes.map((v) => normaliseColor(colorOption(v.options))).filter(Boolean))];
  if (colors.length > 1) warnings.push(`Sizes have different colours (${colors.join(', ')}); using ${colors[0]}`);

  const priced = sizes.filter((v) => v.kshPrice !== null);
  const ourPrice = priced.length > 0 ? Math.max(...priced.map((v) => v.kshPrice as number)) : null;
  if (ourPrice === null) blocked.push(BLOCK.noPrice);
  else if (priced.length < sizes.length) {
    const missing = sizes.filter((v) => v.kshPrice === null).map((v) => v.sku);
    warnings.push(`No KSH price for ${missing.join(', ')}`);
  }

  const mrps = [...new Set(sizes.map((v) => v.mrp).filter((m): m is number => m !== null))];
  const mrp = mrps.length > 0 ? Math.max(...mrps) : null;
  if (mrp === null) blocked.push(BLOCK.noMrp);
  else if (mrps.length > 1)
    warnings.push(`MRP differs between sizes (${mrps.map(rupeesText).join(', ')}); using ₹${rupeesText(mrp)}`);

  if (barcode === '') blocked.push(BLOCK.noBarcode);

  return {
    key: barcode !== '' ? barcode : `variant:${first.id}`,
    family: 'old',
    scanIdentifier: barcode,
    productName: stripStyleCode(first.product.title, code),
    color: colors[0] ?? '',
    size: sizeRange(sizes),
    ourPrice,
    mrp,
    stock: sum(sizes.map((v) => v.available)),
    productTitle: first.product.title,
    productId: first.product.id,
    variantIds: sizes.map((v) => v.id),
    skus: sizes.map((v) => v.sku),
    blocked,
    warnings,
  };
}

function resolveNew(v: ShopifyVariantData): ResolvedItem {
  const barcode = v.barcode.trim();
  const blocked: string[] = [];
  if (v.kshPrice === null) blocked.push(BLOCK.noPrice);
  if (v.mrp === null) blocked.push(BLOCK.noMrp);
  if (barcode === '') blocked.push(BLOCK.noBarcode);
  const tagName = v.product.tagName?.trim() ?? '';
  return {
    key: barcode !== '' ? barcode : `variant:${v.id}`,
    family: 'new',
    scanIdentifier: barcode,
    productName: tagName !== '' ? tagName : v.product.title.trim(),
    color: '',
    size: '',
    ourPrice: v.kshPrice,
    mrp: v.mrp,
    stock: v.available,
    productTitle: v.product.title,
    productId: v.product.id,
    variantIds: [v.id],
    skus: [v.sku],
    blocked,
    warnings: [],
  };
}

function resolveUnknown(variants: ShopifyVariantData[]): ResolvedItem {
  const first = variants[0];
  const barcodes = [...new Set(variants.map((v) => v.barcode.trim()).filter(Boolean))];
  return {
    key: `product:${first.product.id}`,
    family: 'unknown',
    scanIdentifier: barcodes.length === 1 ? barcodes[0] : '',
    productName: first.product.title.trim(),
    color: '',
    size: '',
    ourPrice: null,
    mrp: null,
    stock: sum(variants.map((v) => v.available)),
    productTitle: first.product.title,
    productId: first.product.id,
    variantIds: variants.map((v) => v.id),
    skus: variants.map((v) => v.sku),
    blocked: [BLOCK.unknownType],
    warnings: [],
  };
}

/**
 * Turn variants (any mix, any order, duplicates allowed) into tags, in the order first seen.
 * Old variants are grouped by barcode (= one colour); without a barcode by parent code + colour.
 */
export function resolveVariants(variants: readonly ShopifyVariantData[]): ResolvedItem[] {
  const groups = new Map<string, { family: 'old' | 'new' | 'unknown'; items: ShopifyVariantData[] }>();
  const seen = new Set<string>();
  for (const v of variants) {
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    const family = detectFamily(v);
    let key: string;
    if (family === 'old') {
      const barcode = v.barcode.trim();
      key = barcode !== '' ? `old:${barcode}` : `old-nobc:${parentCode(v.sku)}|${normaliseColor(colorOption(v.options))}`;
    } else if (family === 'new') {
      key = `new:${v.id}`;
    } else {
      key = `unknown:${v.product.id}`;
    }
    const g = groups.get(key);
    if (g) g.items.push(v);
    else groups.set(key, { family, items: [v] });
  }
  return [...groups.values()].map((g) =>
    g.family === 'old' ? resolveOld(g.items) : g.family === 'new' ? resolveNew(g.items[0]) : resolveUnknown(g.items),
  );
}

/**
 * The Phase 1 input row for a printable item. `quantity` is the Copies text (staff-typed).
 * Validate it with `validateRow(raw, id, validationFor(label))` like any CSV row.
 */
export function toRawRow(item: ResolvedItem, line: number, quantity: string | null): RawRow {
  return {
    line,
    scanIdentifier: item.scanIdentifier,
    productName: item.productName,
    color: item.color,
    size: item.size,
    mrp: item.mrp === null ? '' : rupeesText(item.mrp),
    ourPrice: item.ourPrice === null ? '' : rupeesText(item.ourPrice),
    copies: quantity,
  };
}

/** Is the item printable as far as Shopify data goes (label checks come from validateRow)? */
export function isPrintable(item: ResolvedItem): boolean {
  return item.blocked.length === 0 && item.family !== 'unknown';
}
