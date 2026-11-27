import 'server-only';
import { z } from 'zod';

/**
 * Server environment, validated lazily per area. Search works even when the database URL is
 * missing (and the other way round), so one broken setting does not take the whole app down.
 * Values never reach the browser (no NEXT_PUBLIC_ prefix).
 */

const flag = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const shopifySchema = z.object({
  SHOPIFY_STORE_DOMAIN: z.string().regex(/^[a-z0-9-]+\.myshopify\.com$/, 'must look like name.myshopify.com'),
  SHOPIFY_API_VERSION: z.string().regex(/^\d{4}-\d{2}$/, 'must look like 2026-10'),
  SHOPIFY_CLIENT_ID: z.string().min(10),
  SHOPIFY_CLIENT_SECRET: z.string().min(10),
  KSH_LOCATION_ID: z.string().startsWith('gid://shopify/Location/'),
  KSH_PRICE_LIST_ID: z.string().startsWith('gid://shopify/PriceList/'),
});
export type ShopifyEnv = z.infer<typeof shopifySchema>;

const authSchema = z.object({
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters (use a long random string)'),
  ADMIN_USERNAME: z.string().trim().optional(),
  ADMIN_PIN: z.string().trim().optional(),
});
export type AuthEnv = z.infer<typeof authSchema>;

const dbSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// URL'),
});

export class ConfigError extends Error {
  constructor(area: string, issues: z.core.$ZodIssue[]) {
    super(`${area} is not configured: ${issues.map((i) => `${i.path.join('.') || 'value'} ${i.message}`).join('; ')}`);
    this.name = 'ConfigError';
  }
}

function parse<T extends z.ZodType>(area: string, schema: T): z.infer<T> {
  const r = schema.safeParse(process.env);
  if (!r.success) throw new ConfigError(area, r.error.issues);
  return r.data;
}

/** `USE_MOCK_SHOPIFY=true`: use the built-in fixtures, no credentials needed. */
export function isMockShopify(): boolean {
  return flag.parse(process.env.USE_MOCK_SHOPIFY);
}

export function shopifyEnv(): ShopifyEnv {
  return parse('Shopify', shopifySchema);
}

export function authEnv(): AuthEnv {
  return parse('Login', authSchema);
}

export function databaseUrl(): string {
  return parse('Database', dbSchema).DATABASE_URL;
}
