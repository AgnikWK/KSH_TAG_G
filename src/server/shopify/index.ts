import 'server-only';
import { shopifyEnv, isMockShopify } from '../env';
import { createLiveReader } from './live';
import { createMockReader } from './mock';
import type { ShopifyReader } from './reader';

export type { ShopifyReader, ShopifyHealth } from './reader';
export { ShopifyError } from './graphql';
export { ShopifyAuthError } from './token';

let reader: ShopifyReader | null = null;

/** The Shopify reader for this server instance (one token cache per instance). */
export function getShopify(): ShopifyReader {
  reader ??= isMockShopify() ? createMockReader() : createLiveReader(shopifyEnv());
  return reader;
}
