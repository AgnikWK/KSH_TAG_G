import type { ShopifyVariantData } from '@/core/shopify';

/**
 * Mock catalogue (USE_MOCK_SHOPIFY=true) and test data. Copied from the live store on 27 Nov 2026
 * (IDs, SKUs, barcodes, KSH prices and KSH stock), plus two made-up rows that show Blocked states.
 */

const btProduct = {
  id: 'gid://shopify/Product/8956466200812',
  title: 'Baby Boys Casual T-shirt Shorts bt539',
  tags: ['Boy clothing set2025'],
  tagName: null,
};

const bt = (id: string, sizeSku: string, sizeLabel: string, available: number, kshPrice: number): ShopifyVariantData => ({
  id: `gid://shopify/ProductVariant/${id}`,
  sku: `bt539cfe_${sizeSku}`,
  barcode: 'bt539cfe',
  options: [
    { name: 'Color', value: 'Red' },
    { name: 'Size', value: sizeLabel },
  ],
  available,
  product: btProduct,
  kshPrice,
  mrp: null, // not in the KSH price list yet (docs/05 Q1) → Blocked "No MRP"
});

const surplus = (
  id: string,
  productId: string,
  code: string,
  title: string,
  available: number,
  kshPrice: number,
  mrp: number,
): ShopifyVariantData => ({
  id: `gid://shopify/ProductVariant/${id}`,
  sku: code,
  barcode: code,
  options: [{ name: 'Title', value: 'Default Title' }],
  available,
  product: { id: `gid://shopify/Product/${productId}`, title, tags: ['KSH-Surplus', 'offline-only'], tagName: null },
  kshPrice,
  mrp,
});

export const MOCK_VARIANTS: readonly ShopifyVariantData[] = [
  bt('48146615009516', '0-3_Months', '0-3 months', 16, 280),
  bt('48146615042284', '3-6_Months', '3-6 months', 15, 280),
  bt('48146615075052', '6-9_Months', '6-9 months', 14, 280),
  bt('48146615107820', '9-12_Months', '9-12 months', 14, 282.1),
  bt('48146615140588', '1-2_Years', '1-2 Years', 27, 280),
  surplus('68430152040684', '15430152040684', '15-M-PANT-MKI-26-Q20-HYS-11', "Men's Pant", 20, 595, 1190),
  surplus('68430191591660', '15430191591660', '1-M-SHIRT-VC-26-Q56-WOS-11', "Men's Shirt", 56, 295, 590),
  // Made up: an old colour without a barcode, and a product that is neither old nor KSH Surplus.
  {
    id: 'gid://shopify/ProductVariant/1000000000001',
    sku: 'nd93blu_2-3_Years',
    barcode: '',
    options: [
      { name: 'Color', value: 'blue-1' },
      { name: 'Size', value: '2-3 Years' },
    ],
    available: 4,
    product: { id: 'gid://shopify/Product/1000000000001', title: 'Girls Floral Co-ord Set nd93', tags: [], tagName: null },
    kshPrice: 349,
    mrp: 699,
  },
  {
    id: 'gid://shopify/ProductVariant/1000000000002',
    sku: 'mjp001nb_30',
    barcode: 'mjp001nb30',
    options: [{ name: 'Size', value: '30' }],
    available: 3,
    product: { id: 'gid://shopify/Product/1000000000002', title: "Men's Cotton Cargo Pants", tags: [], tagName: null },
    kshPrice: 499,
    mrp: 999,
  },
];
