/**
 * Minimal Admin GraphQL client: read-only, retries THROTTLED with backoff, refreshes the token on 401.
 */
import type { TokenProvider } from './token';

export class ShopifyError extends Error {
  constructor(
    message: string,
    readonly kind: 'throttled' | 'http' | 'graphql' | 'network' | 'readonly',
  ) {
    super(message);
    this.name = 'ShopifyError';
  }
}

interface GraphQLError {
  message: string;
  extensions?: { code?: string };
}

interface ThrottleStatus {
  maximumAvailable: number;
  currentlyAvailable: number;
  restoreRate: number;
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: GraphQLError[];
  extensions?: { cost?: { requestedQueryCost?: number; throttleStatus?: ThrottleStatus } };
}

export interface AdminClientOptions {
  storeDomain: string;
  apiVersion: string;
  tokens: TokenProvider;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
}

/** The app is read-only (docs/04, D7). Any document with a mutation is refused before it is sent. */
export function assertReadOnly(document: string): void {
  const code = document.replace(/#[^\n]*/g, '');
  if (/\b(mutation|subscription)\b/i.test(code)) {
    throw new ShopifyError('Refused: KSH Tag Studio only reads from Shopify (no mutations).', 'readonly');
  }
}

/** How long to wait before retrying a throttled query (seconds of restore needed, at least 0.5 s). */
export function throttleDelayMs(body: GraphQLResponse<unknown> | null, attempt: number): number {
  const cost = body?.extensions?.cost;
  const status = cost?.throttleStatus;
  if (status && cost?.requestedQueryCost && status.restoreRate > 0) {
    const missing = cost.requestedQueryCost - status.currentlyAvailable;
    if (missing > 0) return Math.min(10_000, Math.max(500, Math.ceil((missing / status.restoreRate) * 1000)));
  }
  return Math.min(8_000, 500 * 2 ** attempt);
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createAdminClient(opts: AdminClientOptions) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const maxAttempts = opts.maxAttempts ?? 5;
  const url = `https://${opts.storeDomain}/admin/api/${opts.apiVersion}/graphql.json`;

  return async function query<T>(document: string, variables: Record<string, unknown> = {}): Promise<T> {
    assertReadOnly(document);
    let refreshedToken = false;
    for (let attempt = 0; ; attempt++) {
      const last = attempt + 1 >= maxAttempts;
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Shopify-Access-Token': await opts.tokens.get(),
          },
          body: JSON.stringify({ query: document, variables }),
          signal: AbortSignal.timeout(20_000),
          cache: 'no-store',
        });
      } catch (e) {
        if (e instanceof Error && e.name === 'ShopifyAuthError') throw e;
        if (last) throw new ShopifyError('Shopify could not be reached (network error or timeout).', 'network');
        await sleep(throttleDelayMs(null, attempt));
        continue;
      }

      if (res.status === 401 && !refreshedToken) {
        refreshedToken = true;
        opts.tokens.invalidate();
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        if (last) {
          throw new ShopifyError(
            res.status === 429 ? 'Shopify is busy (rate limit). Try again in a moment.' : `Shopify error (HTTP ${res.status}).`,
            res.status === 429 ? 'throttled' : 'http',
          );
        }
        await sleep(throttleDelayMs(null, attempt));
        continue;
      }
      if (!res.ok) throw new ShopifyError(`Shopify rejected the request (HTTP ${res.status}).`, 'http');

      const body = (await res.json()) as GraphQLResponse<T>;
      if (body.errors?.some((e) => e.extensions?.code === 'THROTTLED')) {
        if (last) throw new ShopifyError('Shopify is busy (rate limit). Try again in a moment.', 'throttled');
        await sleep(throttleDelayMs(body, attempt));
        continue;
      }
      if (body.errors?.length) {
        throw new ShopifyError(`Shopify query failed: ${body.errors.map((e) => e.message).join('; ')}`, 'graphql');
      }
      if (body.data === undefined) throw new ShopifyError('Shopify returned no data.', 'graphql');
      return body.data;
    }
  };
}

export type AdminQuery = ReturnType<typeof createAdminClient>;
