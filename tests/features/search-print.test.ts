import { describe, expect, it } from 'vitest';
import { toInputCsv } from '@/core/print/list-csv';
import { resolveVariants, toRawRow } from '@/core/shopify';
import { parseTagCsv, validateRows, validationFor } from '@/core/tags';
import {
  deriveEntry,
  initialListState,
  listReducer,
  NOT_FOUND,
  sanitizeQuantity,
  summariseList,
  type ListState,
} from '@/features/search-print/state/list-reducer';
import { MOCK_VARIANTS } from '@/server/shopify/fixtures';

const items = resolveVariants(MOCK_VARIANTS);
const pant = items.find((i) => i.scanIdentifier === '15-M-PANT-MKI-26-Q20-HYS-11')!;
const shirt = items.find((i) => i.scanIdentifier === '1-M-SHIRT-VC-26-Q56-WOS-11')!;
const bt = items.find((i) => i.scanIdentifier === 'bt539cfe')!;
const opts = validationFor({ widthMm: 75, lengthMm: 125, orientation: 'horizontal' });
const derive = (s: ListState) => s.entries.map((e, i) => deriveEntry(e, i, opts));

describe('Search & print list', () => {
  it('adds items with an empty quantity and selects the new one', () => {
    const s = listReducer(initialListState, { type: 'add', items: [pant] });
    expect(s.entries).toEqual([{ item: pant, quantity: '' }]);
    expect(s.selectedKey).toBe(pant.key);
    expect(s.flashKey).toBe(pant.key);
  });
  it('a second scan of the same code does not add a row; it highlights the existing one', () => {
    let s = listReducer(initialListState, { type: 'add', items: [pant, shirt] });
    s = listReducer(s, { type: 'select', key: shirt.key });
    s = listReducer(s, { type: 'add', items: [{ ...pant, key: pant.key.toLowerCase() }] });
    expect(s.entries).toHaveLength(2);
    expect(s.selectedKey).toBe(pant.key);
  });
  it('quantity: digits only, no leading zeros, max 3 digits', () => {
    expect(sanitizeQuantity('011')).toBe('11');
    expect(sanitizeQuantity('12a3')).toBe('123');
    expect(sanitizeQuantity('1234')).toBe('123');
    expect(sanitizeQuantity('0')).toBe('0');
    expect(sanitizeQuantity('')).toBe('');
  });
  it('quantity is required (1–999) before Generate; blocked items never count', () => {
    let s = listReducer(initialListState, { type: 'add', items: [pant, bt] });
    let sum = summariseList(derive(s));
    expect(sum).toMatchObject({ products: 2, ready: 0, blocked: 1, missingQty: 1, canGenerate: false, canTest: true });
    s = listReducer(s, { type: 'setQuantity', key: pant.key, value: '0' });
    expect(derive(s)[0].status).toBe('bad-qty');
    s = listReducer(s, { type: 'setQuantity', key: pant.key, value: '2' });
    sum = summariseList(derive(s));
    expect(sum).toMatchObject({ ready: 1, labels: 2, canGenerate: true });
    expect(derive(s)[1]).toMatchObject({ status: 'blocked', reasons: ['No MRP'] });
  });
  it('label errors (from Phase 1 validation) block an item', () => {
    const huge = { ...pant, key: 'huge', scanIdentifier: 'X'.repeat(200) };
    const s = listReducer(initialListState, { type: 'add', items: [huge] });
    const d = deriveEntry(s.entries[0], 0, validationFor({ widthMm: 51, lengthMm: 32, orientation: 'horizontal' }));
    expect(d.status).toBe('error');
    expect(d.reasons[0]).toMatch(/too long for a QR/);
  });
  it('more than 2,000 labels cannot be generated at once', () => {
    let s = listReducer(initialListState, { type: 'add', items: [pant, shirt, { ...pant, key: 'x', scanIdentifier: 'x' }] });
    for (const k of [pant.key, shirt.key, 'x']) s = listReducer(s, { type: 'setQuantity', key: k, value: '999' });
    expect(summariseList(derive(s))).toMatchObject({ labels: 2997, tooMany: true, canGenerate: false });
  });
  it('remove keeps a sensible selection; clear empties the list', () => {
    let s = listReducer(initialListState, { type: 'add', items: [pant, shirt] });
    s = listReducer(s, { type: 'select', key: pant.key });
    s = listReducer(s, { type: 'remove', key: pant.key });
    expect(s.selectedKey).toBe(shirt.key);
    expect(listReducer(s, { type: 'clear' })).toEqual(initialListState);
  });
  it('refresh after a 409 puts in the current Shopify data (or Not found)', () => {
    let s = listReducer(initialListState, { type: 'add', items: [pant, shirt] });
    s = listReducer(s, { type: 'setQuantity', key: pant.key, value: '3' });
    s = listReducer(s, {
      type: 'refresh',
      items: { [pant.scanIdentifier]: { ...pant, ourPrice: 599 }, [shirt.scanIdentifier]: null },
    });
    expect(s.entries[0]).toMatchObject({ quantity: '3', item: { ourPrice: 599 } });
    expect(s.entries[1].item.blocked).toEqual([NOT_FOUND]);
  });
});

describe('"Download list as CSV" (fallback to Upload CSV)', () => {
  it('writes the Phase 1 input format and reads back to the same tags', () => {
    const rows = [toRawRow(pant, 1, '2'), toRawRow(bt, 2, '5')];
    const csv = toInputCsv(rows);
    expect(csv.split('\r\n')[0]).toBe('ScanIdentifier,ProductName,Color,Size,MRP,OurPrice,Copies');
    expect(csv.endsWith('\r\n')).toBe(true);
    const parsed = parseTagCsv(csv);
    expect(parsed.fileErrors).toEqual([]);
    const v = validateRows(parsed.rows);
    expect(v[0]).toMatchObject({ status: 'ready', copies: 2, tag: { ourPrice: 595, mrp: 1190 } });
    // The old product has no MRP in Shopify: in the CSV it is an error until someone types the MRP.
    expect(v[1].status).toBe('error');
    expect(parsed.rows[1]).toMatchObject({ color: 'Red', size: '0M – 2Y', ourPrice: '282.1', mrp: '' });
  });
});
