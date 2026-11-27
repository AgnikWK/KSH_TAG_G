import { NextResponse } from 'next/server';
import type { HealthCheck, HealthResponse } from '@/core/print/types';
import { db } from '@/server/db';
import { isMockShopify } from '@/server/env';
import { getShopify } from '@/server/shopify';

export const dynamic = 'force-dynamic';

const msg = (e: unknown) => (e instanceof Error ? e.message.split('\n')[0].slice(0, 200) : 'Unknown error');

/** Is Shopify (token, KSH location, KSH price list) and the database reachable? No secrets in the answer. */
export async function GET() {
  const mode = isMockShopify() ? 'mock' : 'live';
  const checks: HealthResponse['checks'] = {
    shopify: { ok: false, label: 'Shopify Admin API', detail: '' },
    location: { ok: false, label: 'KSH location', detail: '' },
    priceList: { ok: false, label: 'KSH price list', detail: '' },
    database: { ok: false, label: 'Database', detail: '' },
  };

  const shopify = (async () => {
    try {
      const h = await getShopify().health();
      checks.shopify = { ...checks.shopify, ok: true, detail: h.shop };
      checks.location = h.location
        ? {
            ...checks.location,
            ok: h.location.active,
            detail: h.location.active ? h.location.name : `${h.location.name} (inactive)`,
          }
        : { ...checks.location, detail: 'Not found (check KSH_LOCATION_ID)' };
      checks.priceList = h.priceList
        ? { ...checks.priceList, ok: true, detail: `${h.priceList.name} (${h.priceList.currency})` }
        : { ...checks.priceList, detail: 'Not found (check KSH_PRICE_LIST_ID)' };
    } catch (e) {
      checks.shopify.detail = msg(e);
      checks.location.detail = checks.priceList.detail = 'Not checked (Shopify not reachable)';
    }
  })();

  const database = (async () => {
    try {
      const users = await db().user.count();
      checks.database = { ...checks.database, ok: true, detail: `Connected (${users} user${users === 1 ? '' : 's'})` };
    } catch (e) {
      checks.database.detail = msg(e);
    }
  })();

  await Promise.all([shopify, database]);
  const ok = Object.values(checks).every((c: HealthCheck) => c.ok);
  return NextResponse.json<HealthResponse>(
    { ok, mode, checks, checkedAt: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
