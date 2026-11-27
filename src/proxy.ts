import { NextResponse, type NextRequest } from 'next/server';

/**
 * Optimistic check only: a request for a signed-in page without a session cookie goes straight to
 * /login. The real check (signature, user still active) happens on the server for every page and API
 * route. Upload CSV, /login, /api and static files are never touched, so the CSV fallback keeps
 * working even if everything else is down.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has('ksh_session')) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/', '/history', '/admin/:path*'],
};
