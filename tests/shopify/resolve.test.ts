import { describe, expect, it } from 'vitest';
import { BLOCK, isPrintable, resolveVariants, toRawRow, type ShopifyVariantData } from '@/core/shopify';
import { validateRow, validationFor } from '@/core/tags';
import { MOCK_VARIANTS } from '@/server/shopify/fixtures';

const bt = MOCK_VARIANTS.filter((v) => v.barcode === 'bt539cfe');
const pant = MOCK_VARIANTS.find((v) => v.sku === '15-M-PANT-MKI-26-Q20-HYS-11') as ShopifyVariantData;

describe('old family: one tag per colour (bt539cfe, docs/04 test data)', () => {
  const [item] = resolveVariants(bt);

  it('groups the 5 sizes into one tag with the parent-code barcode', () => {
    expect(resolveVariants(bt)).toHaveLength(1);
    expect(item.family).toBe('old');
    expect(item.scanIdentifier).toBe('bt539cfe');
    expect(item.variantIds).toHaveLength(5);
    expect(item.skus[0]).toBe('bt539cfe_0-3_Months');
  });
  it('Color Red, Size 0M – 2Y, name without the style code', () => {
    expect(item.color).toBe('Red');
    expect(item.size).toBe('0M – 2Y');
    expect(item.productName).toBe('Baby Boys Casual T-shirt Shorts');
  });
  it('OurPrice = highest KSH fixed price (280, 280, 280, 282.10, 280 → 282.1, prints ₹282)', () => {
    expect(item.ourPrice).toBe(282.1);
    const withMrp = resolveVariants(bt.map((v) => ({ ...v, mrp: 998 })))[0];
    const row = validateRow(toRawRow(withMrp, 1, '1'));
    expect(row.tag?.ourPrice).toBe(282);
    expect(row.tag?.youSave).toBe(716);
  });
  it('no MRP in the price list → Blocked "No MRP"', () => {
    expect(item.blocked).toEqual([BLOCK.noMrp]);
    expect(isPrintable(item)).toBe(false);
  });
  it('stock is summed over the sizes (information only)', () => {
    expect(item.stock).toBe(16 + 15 + 14 + 14 + 27);
  });
  it('order of the variants does not matter', () => {
    expect(resolveVariants([...bt].reverse())[0]).toEqual(item);
  });
  it('different MRPs per size: highest is used, with a warning', () => {
    const mixed = resolveVariants(bt.map((v, i) => ({ ...v, mrp: i === 0 ? 999 : 998 })))[0];
    expect(mixed.mrp).toBe(999);
    expect(mixed.blocked).toEqual([]);
    expect(mixed.warnings[0]).toMatch(/MRP differs/);
  });
  it('no KSH price on any size → Blocked "No KSH price"; on some sizes → warning', () => {
    expect(resolveVariants(bt.map((v) => ({ ...v, kshPrice: null })))[0].blocked).toContain(BLOCK.noPrice);
    const some = resolveVariants(bt.map((v, i) => ({ ...v, kshPrice: i === 0 ? null : v.kshPrice, mrp: 998 })))[0];
    expect(some.blocked).toEqual([]);
    expect(some.ourPrice).toBe(282.1);
    expect(some.warnings[0]).toMatch(/No KSH price for bt539cfe_0-3_Months/);
  });
  it('two colours = two tags', () => {
    const blue = bt.map((v) => ({
      ...v,
      id: `${v.id}9`,
      barcode: 'bt539blu',
      options: [{ name: 'Color', value: 'blue-1' }],
    }));
    const items = resolveVariants([...bt, ...blue]);
    expect(items.map((i) => [i.scanIdentifier, i.color])).toEqual([
      ['bt539cfe', 'Red'],
      ['bt539blu', 'Blue'],
    ]);
  });
});

describe('new family: KSH Surplus single variant', () => {
  const [item] = resolveVariants([pant]);

  it('15-M-PANT-MKI-26-Q20-HYS-11: OurPrice 595, MRP 1190, stock 20, no colour/size', () => {
    expect(item).toMatchObject({
      family: 'new',
      scanIdentifier: '15-M-PANT-MKI-26-Q20-HYS-11',
      productName: "Men's Pant",
      color: '',
      size: '',
      ourPrice: 595,
      mrp: 1190,
      stock: 20,
      blocked: [],
    });
    expect(isPrintable(item)).toBe(true);
  });
  it('becomes the same Phase 1 tag a CSV row would give', () => {
    const fromShopify = validateRow(toRawRow(item, 1, '2'));
    const fromCsv = validateRow({
      line: 1,
      scanIdentifier: '15-M-PANT-MKI-26-Q20-HYS-11',
      productName: "Men's Pant",
      color: '',
      size: '',
      mrp: '1190',
      ourPrice: '595',
      copies: '2',
    });
    expect(fromShopify.tag).toEqual(fromCsv.tag);
    expect(fromShopify.tag?.layout).toBe('new');
    expect(fromShopify.copies).toBe(2);
  });
  it('uses the ksh.tag_name metafield when set (docs/05 Q2)', () => {
    const named = resolveVariants([{ ...pant, product: { ...pant.product, tagName: "Men's Casual Pants" } }])[0];
    expect(named.productName).toBe("Men's Casual Pants");
  });
  it('Blocked reasons: no KSH price, no MRP, no barcode', () => {
    expect(resolveVariants([{ ...pant, kshPrice: null }])[0].blocked).toEqual([BLOCK.noPrice]);
    expect(resolveVariants([{ ...pant, mrp: null }])[0].blocked).toEqual([BLOCK.noMrp]);
    const noBarcode = resolveVariants([{ ...pant, barcode: '' }])[0];
    expect(noBarcode.blocked).toEqual([BLOCK.noBarcode]);
    expect(noBarcode.key).toBe(`variant:${pant.id}`);
  });
  it('label checks still come from Phase 1 (code too long for a 51 × 32 line barcode → QR fits)', () => {
    const row = validateRow(
      toRawRow(item, 1, '1'),
      undefined,
      validationFor({ widthMm: 51, lengthMm: 32, orientation: 'horizontal' }),
    );
    expect(row.status).toBe('ready');
  });
});

describe('blocked states', () => {
  it('old colour without barcode → "No barcode"', () => {
    const item = resolveVariants(MOCK_VARIANTS.filter((v) => v.sku.startsWith('nd93blu')))[0];
    expect(item.family).toBe('old');
    expect(item.color).toBe('Blue');
    expect(item.productName).toBe('Girls Floral Co-ord Set');
    expect(item.blocked).toEqual([BLOCK.noBarcode]);
  });
  it('neither old SKU nor KSH-Surplus tag → "Unknown product type" (one row per product)', () => {
    const p = MOCK_VARIANTS.find((v) => v.sku === 'mjp001nb_30') as ShopifyVariantData;
    const items = resolveVariants([p, { ...p, id: `${p.id}2`, sku: 'mjp001nb_32', barcode: 'mjp001nb32' }]);
    expect(items).toHaveLength(1);
    expect(items[0].blocked).toEqual([BLOCK.unknownType]);
    expect(isPrintable(items[0])).toBe(false);
  });
  it('duplicate variants are counted once', () => {
    expect(resolveVariants([pant, pant])).toHaveLength(1);
  });
});
