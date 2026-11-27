import { describe, expect, it, vi } from 'vitest';
import {
  barcodesSearch,
  cleanQuery,
  codePrefix,
  codeSearch,
  isCodeQuery,
  prefixSearch,
  titleSearch,
  variantIdsSearch,
} from '@/core/shopify';
import { resolveCodes, searchCatalog, suggestCatalog } from '@/server/catalog';
import { assertReadOnly, createAdminClient, throttleDelayMs } from '@/server/shopify/graphql';
import { createMockReader } from '@/server/shopify/mock';
import { REFRESH_MARGIN_MS, TokenProvider } from '@/server/shopify/token';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('search input → Shopify search syntax', () => {
  it('tells codes from words', () => {
    expect(isCodeQuery('bt539cfe')).toBe(true);
    expect(isCodeQuery('15-M-PANT-MKI-26-Q20-HYS-11')).toBe(true);
    expect(isCodeQuery('mens pant')).toBe(false);
    expect(isCodeQuery('')).toBe(false);
    expect(cleanQuery('  a   b \n')).toBe('a b');
  });
  it('quotes and escapes values', () => {
    expect(codeSearch('bt539cfe')).toBe('barcode:"bt539cfe" OR sku:"bt539cfe"');
    expect(codeSearch('a"b\\c')).toBe('barcode:"a\\"b\\\\c" OR sku:"a\\"b\\\\c"');
    expect(barcodesSearch(['a', 'b'])).toBe('barcode:"a" OR barcode:"b"');
  });
  it('title words without search-syntax characters', () => {
    expect(titleSearch("Men's pant")).toBe('title:*Mens* AND title:*pant*');
    expect(titleSearch('baby OR (x:y)')).toBe('title:*baby* AND title:*OR* AND title:*xy*');
    expect(titleSearch('a ! ?')).toBeNull();
  });
  it('variant IDs for the price list', () => {
    expect(variantIdsSearch(['gid://shopify/ProductVariant/1', 'gid://shopify/ProductVariant/22'])).toBe(
      'variant_id:1 OR variant_id:22',
    );
  });
});

describe('token cache (client-credentials grant)', () => {
  const cfg = { storeDomain: 's.myshopify.com', clientId: 'id', clientSecret: 'secret' };

  it('caches the token and refreshes it before expiry', async () => {
    let now = 0;
    let n = 0;
    const fetchImpl = vi.fn(async () => json({ access_token: `t${++n}`, expires_in: 3600 }));
    const tp = new TokenProvider(cfg, fetchImpl as unknown as typeof fetch, () => now);
    expect(await tp.get()).toBe('t1');
    expect(await tp.get()).toBe('t1');
    now = 3600_000 - REFRESH_MARGIN_MS - 1;
    expect(await tp.get()).toBe('t1');
    now = 3600_000 - REFRESH_MARGIN_MS + 1;
    expect(await tp.get()).toBe('t2');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('shares one request between concurrent callers', async () => {
    const fetchImpl = vi.fn(async () => json({ access_token: 'x', expires_in: 86399 }));
    const tp = new TokenProvider(cfg, fetchImpl as unknown as typeof fetch);
    await Promise.all([tp.get(), tp.get(), tp.get()]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('posts the grant to the store and never leaks the body on failure', async () => {
    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () => new Response('secret details', { status: 400 }),
    );
    const tp = new TokenProvider(cfg, fetchImpl as unknown as typeof fetch);
    await expect(tp.get()).rejects.toThrow(/HTTP 400/);
    await expect(tp.get()).rejects.not.toThrow(/secret details/);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://s.myshopify.com/admin/oauth/access_token');
    expect(String(init?.body)).toContain('grant_type=client_credentials');
  });
});

describe('GraphQL client', () => {
  const tokens = { get: vi.fn(async () => 'tok'), invalidate: vi.fn() } as unknown as TokenProvider;
  const sleep = vi.fn(async () => {});

  it('refuses mutations before sending anything', async () => {
    expect(() => assertReadOnly('mutation { productUpdate { id } }')).toThrow(/only reads/);
    expect(() => assertReadOnly('query { shop { name } } # mutation in a comment')).not.toThrow();
    const fetchImpl = vi.fn();
    const q = createAdminClient({ storeDomain: 's', apiVersion: '2026-10', tokens, fetchImpl, sleep });
    await expect(q('mutation X { a }')).rejects.toThrow(/only reads/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('retries THROTTLED with backoff, then returns data', async () => {
    const throttled = {
      errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
      extensions: {
        cost: { requestedQueryCost: 300, throttleStatus: { maximumAvailable: 2000, currentlyAvailable: 100, restoreRate: 100 } },
      },
    };
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(throttled))
      .mockResolvedValueOnce(json({ data: { shop: { name: 'S' } } }));
    const q = createAdminClient({ storeDomain: 's', apiVersion: '2026-10', tokens, fetchImpl, sleep });
    await expect(q('query { shop { name } }')).resolves.toEqual({ shop: { name: 'S' } });
    expect(sleep).toHaveBeenLastCalledWith(2000);
    expect(throttleDelayMs(null, 0)).toBe(500);
  });
  it('gets a new token once on 401', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(json({ data: { ok: 1 } }));
    const q = createAdminClient({ storeDomain: 's', apiVersion: '2026-10', tokens, fetchImpl, sleep });
    await expect(q('query { ok }')).resolves.toEqual({ ok: 1 });
    expect(tokens.invalidate).toHaveBeenCalled();
  });
  it('reports GraphQL errors', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ errors: [{ message: 'Field x does not exist' }] }));
    const q = createAdminClient({ storeDomain: 's', apiVersion: '2026-10', tokens, fetchImpl, sleep });
    await expect(q('query { x }')).rejects.toThrow(/Field x does not exist/);
  });
});

describe('catalog search with the mock Shopify', () => {
  const reader = createMockReader();

  it('a scanned barcode is an exact hit', async () => {
    const r = await searchCatalog(reader, ' bt539cfe ');
    expect(r.exact).toBe(true);
    expect(r.items.map((i) => i.scanIdentifier)).toEqual(['bt539cfe']);
  });
  it('a size SKU of an old product finds the whole colour', async () => {
    const r = await searchCatalog(reader, 'bt539cfe_1-2_Years');
    expect(r.items[0].variantIds).toHaveLength(5);
  });
  it('codes are case-insensitive', async () => {
    const r = await searchCatalog(reader, '15-m-pant-mki-26-q20-hys-11');
    expect(r.items[0].scanIdentifier).toBe('15-M-PANT-MKI-26-Q20-HYS-11');
  });
  it('words search the title', async () => {
    const r = await searchCatalog(reader, 'baby shorts');
    expect(r.exact).toBe(false);
    expect(r.items[0].scanIdentifier).toBe('bt539cfe');
  });
  it('a code that is not found falls back to a title search', async () => {
    expect((await searchCatalog(reader, 'bt539')).items[0]?.scanIdentifier).toBe('bt539cfe');
    expect((await searchCatalog(reader, 'nothing-here')).items).toEqual([]);
  });
  it('resolveCodes re-reads every code for generate', async () => {
    const m = await resolveCodes(reader, ['bt539cfe', '15-M-PANT-MKI-26-Q20-HYS-11', 'gone']);
    expect(m.get('bt539cfe')?.color).toBe('Red');
    expect(m.get('15-M-PANT-MKI-26-Q20-HYS-11')?.ourPrice).toBe(595);
    expect(m.get('gone')).toBeNull();
  });
});

describe('title search ordering', () => {
  it('printable tags come first, unknown product types last', async () => {
    const r = await searchCatalog(createMockReader(), 'pant');
    expect(r.items.map((i) => i.family)).toEqual(['new', 'unknown']);
  });
});

describe('live suggestions while typing', () => {
  it('a code prefix suggests every matching style, exact and prefix matches first', async () => {
    const reader = createMockReader();
    const r = await suggestCatalog(reader, 'bt5');
    expect(r.items.map((i) => i.scanIdentifier)).toEqual(['bt539cfe']);
    expect((await suggestCatalog(reader, '15-m-pa')).items[0].scanIdentifier).toBe('15-M-PANT-MKI-26-Q20-HYS-11');
  });
  it('words suggest by title; one character is too short', async () => {
    const reader = createMockReader();
    expect((await suggestCatalog(reader, 'pant')).items.map((i) => i.family)).toEqual(['new', 'unknown']);
    expect((await suggestCatalog(reader, 'b')).items).toEqual([]);
  });
  it('prefix tokens are cleaned for the search syntax', () => {
    expect(codePrefix('bt5')).toBe('bt5');
    expect(codePrefix('15-M-PA')).toBe('15-M-PA');
    expect(codePrefix('b"t*5')).toBe('bt5');
    expect(codePrefix('men shirt')).toBeNull();
    expect(prefixSearch('bt5')).toBe('sku:bt5* OR barcode:bt5*');
  });
});
