import { NextResponse, type NextRequest } from 'next/server';

const GAME_PAGES = new Set(['/play', '/preview', '/screen']);

function getApiOrigin(): string {
  return process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';
}

function isApiProxyPath(pathname: string): boolean {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/admin/api' ||
    pathname.startsWith('/admin/api/')
  );
}

function applySecurityHeaders(response: NextResponse, pathname: string, hasPreviewQuery: boolean): NextResponse {
  const allowSelfFrame = pathname === '/preview' || (pathname === '/' && hasPreviewQuery);
  const frameAncestors = allowSelfFrame ? "'self'" : "'none'";
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'same-origin');
  response.headers.set(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors ${frameAncestors}; base-uri 'none'`,
  );
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search, searchParams } = request.nextUrl;

  if (isApiProxyPath(pathname)) {
    const apiBase = new URL(getApiOrigin());
    const target = new URL(`${pathname}${search}`, apiBase);
    if (target.origin !== apiBase.origin) {
      return NextResponse.json({ error: 'Некорректный адрес запроса.' }, { status: 400 });
    }
    return NextResponse.rewrite(target);
  }

  if (GAME_PAGES.has(pathname)) {
    try {
      const statusResponse = await fetch(`${getApiOrigin()}/api/question-collection`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(2_000),
      });
      if (statusResponse.ok) {
        const data: unknown = await statusResponse.json();
        const active = typeof data === 'object' && data !== null && 'active' in data && data.active === true;
        if (!active) {
          const redirect = NextResponse.redirect(new URL('/', request.url), 302);
          redirect.headers.set('Cache-Control', 'no-store');
          return applySecurityHeaders(redirect, pathname, false);
        }
      }
    } catch {
      // Fall through so the client can show the connection message if the API is temporarily unreachable.
    }
  }

  const response = NextResponse.next();
  return applySecurityHeaders(response, pathname, searchParams.has('preview'));
}

export const config = {
  matcher: ['/', '/play', '/screen', '/preview', '/admin', '/admin/:path*', '/api/:path*'],
};
