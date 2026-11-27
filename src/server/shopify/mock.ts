import { codePrefix, detectFamily, titleWords, type ShopifyVariantData } from '@/core/shopify';
import { MOCK_VARIANTS } from './fixtures';
import type { ShopifyReader } from './reader';

/** In-memory Shopify with the fixtures: same behaviour as the live reader, no credentials. */
export function createMockReader(variants: readonly ShopifyVariantData[] = MOCK_VARIANTS): ShopifyReader {
  const lc = (s: string) => s.toLowerCase();
  return {
    mode: 'mock',
    async findByCode(code) {
      const want = lc(code);
      const found = variants.filter((v) => lc(v.barcode) === want || lc(v.sku) === want);
      const barcodes = new Set(found.filter((v) => detectFamily(v) === 'old' && v.barcode).map((v) => lc(v.barcode)));
      return variants.filter((v) => found.includes(v) || barcodes.has(lc(v.barcode)));
    },
    async searchTitle(text) {
      const words = titleWords(text).map(lc);
      if (words.length === 0) return [];
      return variants.filter((v) => words.every((w) => lc(v.product.title).includes(w)));
    },
    async suggest(text) {
      const prefix = codePrefix(text)?.toLowerCase() ?? null;
      const words = titleWords(text).map(lc);
      return variants.filter(
        (v) =>
          (prefix !== null && (lc(v.sku).startsWith(prefix) || lc(v.barcode).startsWith(prefix))) ||
          (words.length > 0 && words.every((w) => lc(v.product.title).includes(w))),
      );
    },
    async health() {
      return {
        shop: 'Mock store (USE_MOCK_SHOPIFY=true)',
        location: { name: 'Kids Surplus Hub', active: true },
        priceList: { name: 'Kids Surplus Hub prices', currency: 'INR' },
      };
    },
  };
}
