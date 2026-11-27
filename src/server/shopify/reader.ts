import type { ShopifyVariantData } from '@/core/shopify';

/** What the app reads from Shopify. Implemented by the live client and by the mock (fixtures). */
export interface ShopifyReader {
  /** Variants whose barcode or SKU is `code`, plus every size sharing an old product's barcode. */
  findByCode(code: string): Promise<ShopifyVariantData[]>;
  /** Variants of products whose title contains every word. */
  searchTitle(query: string): Promise<ShopifyVariantData[]>;
  /** Live suggestions while typing: codes that start with the text, and titles that contain its words. */
  suggest(text: string): Promise<ShopifyVariantData[]>;
  /** Shop, KSH location and KSH price list as Shopify sees them. */
  health(): Promise<ShopifyHealth>;
  readonly mode: 'live' | 'mock';
}

export interface ShopifyHealth {
  shop: string;
  location: { name: string; active: boolean } | null;
  priceList: { name: string; currency: string } | null;
}
