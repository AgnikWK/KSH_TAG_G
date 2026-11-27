import 'server-only';
import {
  KSH_SURPLUS_TAG,
  barcodesSearch,
  codePrefix,
  codeSearch,
  detectFamily,
  prefixSearch,
  titleSearch,
  variantIdsSearch,
  type ShopifyVariantData,
} from '@/core/shopify';
import type { ShopifyEnv } from '../env';
import { createAdminClient, type AdminQuery } from './graphql';
import {
  HEALTH_QUERY,
  PRICES_QUERY,
  PRODUCTS_QUERY,
  VARIANTS_QUERY,
  type HealthResponse,
  type PricesResponse,
  type ProductNode,
  type ProductsResponse,
  type VariantNode,
  type VariantsResponse,
} from './queries';
import type { ShopifyHealth, ShopifyReader } from './reader';
import { TokenProvider } from './token';

/** Variant IDs per price-list query (the query returns at most 100 prices). */
const PRICE_CHUNK = 50;

function money(amount: string | undefined | null): number | null {
  if (amount === undefined || amount === null) return null;
  const n = Number(amount);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function flatten(v: VariantNode, p: ProductNode): ShopifyVariantData {
  const qty = v.inventoryItem?.inventoryLevel?.quantities.find((q) => q.name === 'available')?.quantity;
  return {
    id: v.id,
    sku: (v.sku ?? '').trim(),
    barcode: (v.barcodes.nodes[0]?.value ?? '').trim(),
    options: v.selectedOptions,
    available: typeof qty === 'number' ? qty : null,
    product: { id: p.id, title: p.title, tags: p.tags, tagName: p.tagName?.value ?? null },
    kshPrice: null,
    mrp: null,
  };
}

export function createLiveReader(env: ShopifyEnv, fetchImpl: typeof fetch = fetch): ShopifyReader {
  const tokens = new TokenProvider(
    { storeDomain: env.SHOPIFY_STORE_DOMAIN, clientId: env.SHOPIFY_CLIENT_ID, clientSecret: env.SHOPIFY_CLIENT_SECRET },
    fetchImpl,
  );
  const query: AdminQuery = createAdminClient({
    storeDomain: env.SHOPIFY_STORE_DOMAIN,
    apiVersion: env.SHOPIFY_API_VERSION,
    tokens,
    fetchImpl,
  });
  const locationId = env.KSH_LOCATION_ID;

  async function variantsBy(search: string): Promise<ShopifyVariantData[]> {
    const data = await query<VariantsResponse>(VARIANTS_QUERY, { query: search, locationId });
    return data.productVariants.nodes.map((n) => flatten(n, n.product));
  }

  /** Fill kshPrice / mrp from the KSH price list (FIXED prices only, docs/04 rule 1). */
  async function withPrices(variants: ShopifyVariantData[]): Promise<ShopifyVariantData[]> {
    const ids = [...new Set(variants.map((v) => v.id))];
    const prices = new Map<string, { price: number | null; mrp: number | null }>();
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += PRICE_CHUNK) chunks.push(ids.slice(i, i + PRICE_CHUNK));
    await Promise.all(
      chunks.map(async (chunk) => {
        const data = await query<PricesResponse>(PRICES_QUERY, {
          priceListId: env.KSH_PRICE_LIST_ID,
          query: variantIdsSearch(chunk),
        });
        if (!data.priceList) throw new Error('The KSH price list was not found in Shopify (check KSH_PRICE_LIST_ID).');
        for (const n of data.priceList.prices.nodes) {
          prices.set(n.variant.id, { price: money(n.price.amount), mrp: money(n.compareAtPrice?.amount) });
        }
      }),
    );
    return variants.map((v) => ({ ...v, kshPrice: prices.get(v.id)?.price ?? null, mrp: prices.get(v.id)?.mrp ?? null }));
  }

  /** Products matching a title search (KSH Surplus matches asked for separately), without prices. */
  async function productsBy(search: string): Promise<ShopifyVariantData[]> {
    // The store has many online-only products; ask for KSH Surplus matches separately so they are
    // never pushed out of the first 20 results by others with similar titles.
    const [ksh, all] = await Promise.all([
      query<ProductsResponse>(PRODUCTS_QUERY, { query: `(${search}) AND tag:"${KSH_SURPLUS_TAG}"`, locationId }),
      query<ProductsResponse>(PRODUCTS_QUERY, { query: search, locationId }),
    ]);
    const products = [...new Map([...ksh.products.nodes, ...all.products.nodes].map((p) => [p.id, p])).values()];
    return products.flatMap((p) => p.variants.nodes.map((v) => flatten(v, p)));
  }

  return {
    mode: 'live',

    async findByCode(code) {
      const found = await variantsBy(codeSearch(code));
      // A size SKU of an old product (e.g. bt539cfe_1-2_Years): fetch every size of that colour.
      const want = code.toLowerCase();
      const more = [
        ...new Set(
          found
            .filter((v) => detectFamily(v) === 'old' && v.barcode !== '' && v.barcode.toLowerCase() !== want)
            .map((v) => v.barcode),
        ),
      ];
      const all = more.length > 0 ? [...found, ...(await variantsBy(barcodesSearch(more)))] : found;
      const unique = [...new Map(all.map((v) => [v.id, v])).values()];
      return unique.length > 0 ? withPrices(unique) : [];
    },

    async searchTitle(text) {
      const search = titleSearch(text);
      if (search === null) return [];
      const variants = await productsBy(search);
      return variants.length > 0 ? withPrices(variants) : [];
    },

    async suggest(text) {
      const prefix = codePrefix(text);
      const words = titleSearch(text);
      const [byCode, byTitle] = await Promise.all([
        prefix ? variantsBy(prefixSearch(prefix)) : Promise.resolve([]),
        words ? productsBy(words) : Promise.resolve([]),
      ]);
      const unique = [...new Map([...byCode, ...byTitle].map((v) => [v.id, v])).values()];
      return unique.length > 0 ? withPrices(unique) : [];
    },

    async health(): Promise<ShopifyHealth> {
      const data = await query<HealthResponse>(HEALTH_QUERY, { locationId, priceListId: env.KSH_PRICE_LIST_ID });
      return {
        shop: data.shop.name,
        location: data.location ? { name: data.location.name, active: data.location.isActive } : null,
        priceList: data.priceList ? { name: data.priceList.name, currency: data.priceList.currency } : null,
      };
    },
  };
}
