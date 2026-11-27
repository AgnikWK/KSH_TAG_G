import { defineConfig } from 'prisma/config';

/**
 * Prisma is only the typed database client (`prisma generate`). The tables are created by the SQL in
 * supabase/migrations (applied through the Supabase MCP or SQL editor), and the app's database role
 * cannot run DDL, so Prisma migrations are not used.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    // Not needed by `prisma generate` (CI and Vercel builds have no database).
    url: process.env.DATABASE_URL ?? 'postgresql://unused@localhost:5432/unused',
  },
});
