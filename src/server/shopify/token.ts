/**
 * Admin API access token from the client-credentials grant (Dev Dashboard app installed on a store
 * of the same organisation). Cached in memory per server instance and refreshed before it expires;
 * concurrent callers share one request.
 */

export interface TokenConfig {
  storeDomain: string;
  clientId: string;
  clientSecret: string;
}

interface Cached {
  token: string;
  expiresAt: number;
}

/** Refresh this long before the token's stated expiry. */
export const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export class ShopifyAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShopifyAuthError';
  }
}

export class TokenProvider {
  private cached: Cached | null = null;
  private inflight: Promise<Cached> | null = null;

  constructor(
    private readonly cfg: TokenConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async get(): Promise<string> {
    if (this.cached && this.cached.expiresAt - REFRESH_MARGIN_MS > this.now()) return this.cached.token;
    this.inflight ??= this.request().finally(() => {
      this.inflight = null;
    });
    this.cached = await this.inflight;
    return this.cached.token;
  }

  /** Forget the token (after a 401), so the next call asks for a new one. */
  invalidate(): void {
    this.cached = null;
  }

  private async request(): Promise<Cached> {
    const res = await this.fetchImpl(`https://${this.cfg.storeDomain}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.cfg.clientId,
        client_secret: this.cfg.clientSecret,
      }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (!res.ok) {
      // Never echo the response body: it could contain request details.
      throw new ShopifyAuthError(
        `Shopify refused the app credentials (HTTP ${res.status}). Check SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET and that the app is installed on ${this.cfg.storeDomain}.`,
      );
    }
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new ShopifyAuthError('Shopify returned no access token.');
    // Tokens last 24 h today; assume 1 h if Shopify does not say.
    const ttlMs = (body.expires_in ?? 3600) * 1000;
    return { token: body.access_token, expiresAt: this.now() + ttlMs };
  }
}
