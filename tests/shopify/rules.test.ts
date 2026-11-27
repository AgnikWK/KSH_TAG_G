import { describe, expect, it } from 'vitest';
import {
  colorOption,
  detectFamily,
  formatMonths,
  normaliseColor,
  parentCode,
  sizeMonths,
  sizeRange,
  stripStyleCode,
} from '@/core/shopify';

const v = (sku: string, tags: string[] = []) => ({ sku, product: { tags } });

describe('family detection (docs/04 "Detect")', () => {
  it('KSH-Surplus tag = new, whatever the SKU', () => {
    expect(detectFamily(v('15-M-PANT-MKI-26-Q20-HYS-11', ['KSH-Surplus', 'offline-only']))).toBe('new');
    expect(detectFamily(v('anything', ['ksh-surplus']))).toBe('new');
  });
  it('SKU code_<a>-<b>_Months|Years = old', () => {
    expect(detectFamily(v('bt539cfe_1-2_Years'))).toBe('old');
    expect(detectFamily(v('bt539cfe_0-3_Months', ['Boy clothing set2025']))).toBe('old');
  });
  it('anything else is unknown', () => {
    expect(detectFamily(v('mjp001nb_30'))).toBe('unknown');
    expect(detectFamily(v('bt539cfe_1-2_years_x'))).toBe('unknown');
    expect(detectFamily(v(''))).toBe('unknown');
    expect(detectFamily(v('bt539-cfe_1-2_Years'))).toBe('unknown');
  });
});

describe('size range (docs/04 rule 2)', () => {
  it('parses SKU suffixes into months', () => {
    expect(parentCode('bt539cfe_1-2_Years')).toBe('bt539cfe');
    expect(sizeMonths('bt539cfe_0-3_Months')).toEqual([0, 3]);
    expect(sizeMonths('bt539cfe_1-2_Years')).toEqual([12, 24]);
    expect(sizeMonths('15-M-PANT')).toBeNull();
  });
  it('formats whole years as nY, else nM', () => {
    expect(formatMonths(0)).toBe('0M');
    expect(formatMonths(9)).toBe('9M');
    expect(formatMonths(12)).toBe('1Y');
    expect(formatMonths(24)).toBe('2Y');
    expect(formatMonths(18)).toBe('18M');
  });
  const sizes = [
    { sku: 'bt539cfe_0-3_Months', available: 16 },
    { sku: 'bt539cfe_3-6_Months', available: 15 },
    { sku: 'bt539cfe_6-9_Months', available: 14 },
    { sku: 'bt539cfe_9-12_Months', available: 14 },
    { sku: 'bt539cfe_1-2_Years', available: 27 },
  ];
  it('bt539cfe: 0-3 Months … 1-2 Years → "0M – 2Y" (en dash)', () => {
    expect(sizeRange(sizes)).toBe('0M – 2Y');
  });
  it('uses only in-stock sizes', () => {
    const s = sizes.map((x) => ({ ...x, available: x.sku.endsWith('0-3_Months') || x.sku.endsWith('1-2_Years') ? 0 : 5 }));
    expect(sizeRange(s)).toBe('3M – 1Y');
  });
  it('uses all sizes when none is in stock (or stock unknown)', () => {
    expect(sizeRange(sizes.map((x) => ({ ...x, available: 0 })))).toBe('0M – 2Y');
    expect(sizeRange(sizes.map((x) => ({ ...x, available: null })))).toBe('0M – 2Y');
  });
  it('is empty without size suffixes', () => {
    expect(sizeRange([{ sku: 'abc', available: 1 }])).toBe('');
  });
});

describe('style-code removal (docs/04 rule 3)', () => {
  it('drops the style-code word', () => {
    expect(stripStyleCode('Baby Boys Casual T-shirt Shorts bt539', 'bt539cfe')).toBe('Baby Boys Casual T-shirt Shorts');
    expect(stripStyleCode('Baby Boys Casual T-shirt Dungaree hdr2045blu', 'hdr2045blu')).toBe(
      'Baby Boys Casual T-shirt Dungaree',
    );
    expect(stripStyleCode('Baby Boys Striped T-Shirt and Shorts Dungaree Set btp807', 'btp807grn')).toBe(
      'Baby Boys Striped T-Shirt and Shorts Dungaree Set',
    );
  });
  it('is case-insensitive and needs 3+ characters', () => {
    expect(stripStyleCode('BT539 Baby Set', 'bt539cfe')).toBe('Baby Set');
    expect(stripStyleCode('Bt Baby Set', 'bt539cfe')).toBe('Bt Baby Set');
  });
  it('tidies dashes and empty brackets left behind', () => {
    expect(stripStyleCode('Baby Set - bt539', 'bt539cfe')).toBe('Baby Set');
    expect(stripStyleCode('Baby Set (bt539)', 'bt539cfe')).toBe('Baby Set');
    expect(stripStyleCode('bt539cfe – Baby Set', 'bt539cfe')).toBe('Baby Set');
  });
  it('also removes a code glued to other text (live store: "Boys-(bt507ppl)")', () => {
    expect(stripStyleCode('Baby Boys T-Shirt And Short For Boys-(bt507ppl)', 'bt507ppl')).toBe(
      'Baby Boys T-Shirt And Short For Boys',
    );
    expect(stripStyleCode('Baby Set,bt539', 'bt539cfe')).toBe('Baby Set');
  });
  it('keeps words that are not a prefix of the code', () => {
    expect(stripStyleCode('Baby Boys bt540 Set', 'bt539cfe')).toBe('Baby Boys bt540 Set');
  });
});

describe('colour (docs/04 Color)', () => {
  it('reads the Color / Colour option', () => {
    expect(
      colorOption([
        { name: 'Size', value: '1' },
        { name: 'Color', value: 'Red' },
      ]),
    ).toBe('Red');
    expect(colorOption([{ name: 'colour', value: 'Blue' }])).toBe('Blue');
    expect(colorOption([{ name: 'Size', value: '1' }])).toBe('');
  });
  it('title case, trailing "-1" removed', () => {
    expect(normaliseColor('red')).toBe('Red');
    expect(normaliseColor('RED-1')).toBe('Red');
    expect(normaliseColor('light green -1')).toBe('Light Green');
    expect(normaliseColor('  navy blue ')).toBe('Navy Blue');
  });
});
