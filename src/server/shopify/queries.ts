/**
 * Admin GraphQL documents (API 2026-10). Every field and filter was validated against the schema with
 * the Shopify Dev MCP and tried on the live store. Read-only: queries only.
 * `ProductVariant.barcode` is deprecated in 2026-10, so `barcodes` is used.
 */

const VARIANT_FIELDS = /* GraphQL */ `
  id
  sku
  barcodes(first: 3) { nodes { value } }
  selectedOptions { name value }
  inventoryItem {
    inventoryLevel(locationId: $locationId) {
      quantities(names: ["available"]) { name quantity }
    }
  }
`;

const PRODUCT_FIELDS = /* GraphQL */ `
  id
  title
  tags
  tagName: metafield(namespace: "ksh", key: "tag_name") { value }
`;

/** Variants by barcode / SKU (docs/04 query 1). */
export const VARIANTS_QUERY = /* GraphQL */ `
  query KshVariants($query: String!, $locationId: ID!) {
    productVariants(first: 100, query: $query) {
      nodes {
        ${VARIANT_FIELDS}
        product { ${PRODUCT_FIELDS} }
      }
    }
  }
`;

/** Products by title words, with their variants (docs/04 query 3, in one request). */
export const PRODUCTS_QUERY = /* GraphQL */ `
  query KshProducts($query: String!, $locationId: ID!) {
    products(first: 20, query: $query) {
      nodes {
        ${PRODUCT_FIELDS}
        variants(first: 100) {
          nodes { ${VARIANT_FIELDS} }
        }
      }
    }
  }
`;

/** FIXED prices of the KSH price list for some variants (docs/04 query 2). Max 100 per call. */
export const PRICES_QUERY = /* GraphQL */ `
  query KshPrices($priceListId: ID!, $query: String!) {
    priceList(id: $priceListId) {
      prices(first: 100, originType: FIXED, query: $query) {
        nodes {
          price {
            amount
            currencyCode
          }
          compareAtPrice {
            amount
          }
          variant {
            id
          }
        }
      }
    }
  }
`;

/** /api/health: shop, KSH location and KSH price list reachable. */
export const HEALTH_QUERY = /* GraphQL */ `
  query KshHealth($locationId: ID!, $priceListId: ID!) {
    shop {
      name
    }
    location(id: $locationId) {
      id
      name
      isActive
    }
    priceList(id: $priceListId) {
      id
      name
      currency
    }
  }
`;

// ---- Response shapes (only what the queries select) ----

export interface VariantNode {
  id: string;
  sku: string | null;
  barcodes: { nodes: Array<{ value: string }> };
  selectedOptions: Array<{ name: string; value: string }>;
  inventoryItem: {
    inventoryLevel: { quantities: Array<{ name: string; quantity: number }> } | null;
  } | null;
}

export interface ProductNode {
  id: string;
  title: string;
  tags: string[];
  tagName: { value: string } | null;
}

export interface VariantsResponse {
  productVariants: { nodes: Array<VariantNode & { product: ProductNode }> };
}

export interface ProductsResponse {
  products: { nodes: Array<ProductNode & { variants: { nodes: VariantNode[] } }> };
}

export interface PricesResponse {
  priceList: {
    prices: {
      nodes: Array<{
        price: { amount: string; currencyCode: string };
        compareAtPrice: { amount: string } | null;
        variant: { id: string };
      }>;
    };
  } | null;
}

export interface HealthResponse {
  shop: { name: string };
  location: { id: string; name: string; isActive: boolean } | null;
  priceList: { id: string; name: string; currency: string } | null;
}
