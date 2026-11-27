import 'server-only';
import { NextResponse } from 'next/server';
import { ConfigError } from './env';
import { ShopifyAuthError, ShopifyError } from './shopify';

/** An error with an HTTP status and a message that is safe to show to staff. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string = 'error',
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface ApiErrorBody {
  error: string;
  code: string;
  details?: unknown;
}

export function jsonError(status: number, error: string, code: string, details?: unknown) {
  return NextResponse.json<ApiErrorBody>({ error, code, ...(details === undefined ? {} : { details }) }, { status });
}

/**
 * Same-origin check for requests that change something (on top of SameSite=Lax cookies).
 * Browsers always send Origin on POST/PATCH/DELETE.
 */
function assertSameOrigin(req: Request) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || !host || new URL(origin).host !== host) throw new HttpError(403, 'Request refused (wrong origin).', 'origin');
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Route-handler wrapper: same-origin check, and every failure becomes a clear JSON error. */
export function route<C = unknown>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return jsonError(e.status, e.message, e.code, e.details);
      if (e instanceof ConfigError) {
        console.error(e.message);
        return jsonError(503, `${e.message.split(':')[0]}. Ask the admin to check the server settings.`, 'config');
      }
      if (e instanceof ShopifyAuthError || e instanceof ShopifyError) {
        console.error('Shopify:', e.message);
        return jsonError(502, e.message, 'shopify');
      }
      console.error(e);
      const dbDown =
        e instanceof Error && /ECONN|ETIMEDOUT|ENOTFOUND|timeout|Can't reach database|DriverAdapterError/i.test(e.message);
      return dbDown
        ? jsonError(503, 'The database is not reachable right now. Upload CSV still works.', 'database')
        : jsonError(500, 'Something went wrong on the server. Try again.', 'server');
    }
  };
}

/** Read a JSON body or fail with 400. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'The request body is not valid JSON.', 'bad_request');
  }
}
