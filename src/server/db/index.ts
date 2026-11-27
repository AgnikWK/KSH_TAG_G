import 'server-only';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { databaseUrl } from '../env';
import { SUPABASE_ROOT_CA } from './supabase-ca';

const globalForDb = globalThis as unknown as { kshPrisma?: PrismaClient };

/**
 * One Prisma client per server instance (and per dev-server reload). It talks to Supabase through
 * the transaction pooler (port 6543): a small pool, verified TLS with the Supabase root CA.
 */
export function db(): PrismaClient {
  if (!globalForDb.kshPrisma) {
    const url = new URL(databaseUrl());
    // TLS is configured below; a `sslmode` in the URL would override the CA setting in node-postgres.
    url.searchParams.delete('sslmode');
    const adapter = new PrismaPg(
      {
        connectionString: url.toString(),
        ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
        max: 3,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 8_000,
      },
      { schema: 'ksh' },
    );
    globalForDb.kshPrisma = new PrismaClient({ adapter });
  }
  return globalForDb.kshPrisma;
}
