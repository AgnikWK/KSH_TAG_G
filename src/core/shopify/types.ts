/**
 * Shopify data as the resolver needs it (docs/04), already flattened from the Admin API response.
 * Framework-free: the live client, the mock client and the tests all build these.
 */

/** One product variant with its KSH price-list entry and KSH stock. */
export interface ShopifyVariantData {
  /** Variant GID, e.g. `gid://shopify/ProductVariant/48146615009516`. */
  id: string;
  sku: string;
  /** First barcode of the variant, `''` when none. */
  barcode: string;
  options: Array<{ name: string; value: string }>;
  /** KSH location "available" quantity; `null` when the variant is not stocked there. */
  available: number | null;
  product: ShopifyProductData;
  /** FIXED price in the KSH price list (rupees); `null` when the list has no fixed price. */
  kshPrice: number | null;
  /** `compareAtPrice` in the KSH price list (= MRP); `null` when missing. */
  mrp: number | null;
}

export interface ShopifyProductData {
  /** Product GID. */
  id: string;
  title: string;
  tags: string[];
  /** Metafield `ksh.tag_name` (short tag name for new products), `null` when not set. */
  tagName: string | null;
}

/** Old = Wishkaro styles (one tag per colour); new = KSH Surplus (one tag per variant). */
export type ProductFamily = 'old' | 'new' | 'unknown';

/** Reasons a product cannot be printed from Shopify data (docs/04 rules). */
export const BLOCK = {
  noPrice: 'No KSH price',
  noMrp: 'No MRP',
  noBarcode: 'No barcode',
  unknownType: 'Unknown product type',
} as const;

/**
 * One printable tag worked out from Shopify: what the Search & print list shows.
 * The tag fields become a Phase 1 `RawRow`, so validation, layout and PDF are the Phase 1 code.
 */
export interface ResolvedItem {
  /** Stable key in the list: the ScanIdentifier, or `variant:<gid>` when there is no barcode. */
  key: string;
  family: ProductFamily;
  scanIdentifier: string;
  productName: string;
  color: string;
  size: string;
  /** KSH fixed price before rounding (old: the highest over the colour's sizes). */
  ourPrice: number | null;
  mrp: number | null;
  /** KSH stock, summed over the sizes of the tag. Information only. */
  stock: number | null;
  /** Shopify product title (shown under the tag name). */
  productTitle: string;
  productId: string;
  variantIds: string[];
  /** SKUs covered by this tag (old: every size of the colour). */
  skus: string[];
  /** Why it cannot be printed. Empty = printable (subject to the Phase 1 label checks). */
  blocked: string[];
  /** Non-blocking notes, e.g. "MRP differs between sizes". */
  warnings: string[];
}
