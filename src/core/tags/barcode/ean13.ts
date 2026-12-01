import bwipjs from 'bwip-js/browser';
import type { EncodedBarcode } from './code128';

const cache = new Map<string, EncodedBarcode>();

/** EAN-13 bars for 12 digits (check digit added) or 13 digits (check digit verified). Throws otherwise. */
export function encodeEan13(value: string): EncodedBarcode {
  const hit = cache.get(value);
  if (hit) return hit;
  if (!/^\d{12,13}$/.test(value)) throw new Error('EAN-13 needs 12 or 13 digits');
  const raw = bwipjs.raw('ean13', value, {}) as Array<{ sbs?: number[] }>;
  const sbs = raw[0]?.sbs;
  if (!sbs || sbs.length === 0) throw new Error('Barcode could not be encoded');
  const enc = { sbs: [...sbs], modules: sbs.reduce((a, b) => a + b, 0) };
  cache.set(value, enc);
  return enc;
}
