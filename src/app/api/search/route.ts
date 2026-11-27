import { NextResponse } from 'next/server';
import type { SearchResponse } from '@/core/print/types';
import { requireUser } from '@/server/auth/current';
import { searchCatalog, suggestCatalog } from '@/server/catalog';
import { route } from '@/server/http';
import { getShopify } from '@/server/shopify';

export const dynamic = 'force-dynamic';

/**
 * GET /api/search?q=<scanned code | SKU | title words> → printable tags from live Shopify data.
 * `&mode=suggest`: live suggestions while typing (code prefix + title words), never auto-added.
 */
export const GET = route(async (req) => {
  await requireUser();
  const params = new URL(req.url).searchParams;
  const q = params.get('q') ?? '';
  const reader = getShopify();
  const result = params.get('mode') === 'suggest' ? await suggestCatalog(reader, q) : await searchCatalog(reader, q);
  return NextResponse.json<SearchResponse>({ ...result, mode: reader.mode }, { headers: { 'Cache-Control': 'no-store' } });
});
