import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/memories',
  '/letters',
  '/time-capsule',
  '/your-voice',
  '/virtual-touch',
  '/day-in-my-life',
  '/calendar',
  '/future-home',
  '/dream-map',
  '/live-moments',
  '/our-music',
  '/journey',
  '/date-night',
  '/quiz-zone',
  '/game-zone',
  '/our-space',
  '/settings',
  '/onboarding',
];

const AUTH_ROUTES = ['/login', '/signup', '/forgot-password', '/verify-email'];

function redirectWithCookies(
  targetUrl: URL,
  sourceResponse: NextResponse
): NextResponse {
  const redirectResponse = NextResponse.redirect(targetUrl);
  redirectResponse.headers.set('Cache-Control', 'no-store, must-revalidate');
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    const pathname = request.nextUrl.pathname;
    if (PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('setup', 'required');
      return redirectWithCookies(loginUrl, response);
    }
    return response;
  }

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );
  const isAuthPage = AUTH_ROUTES.some((route) => pathname.startsWith(route));
  const isOnboarding = pathname.startsWith('/onboarding');
  const isApiRoute = pathname.startsWith('/api/');

  // Skip remote middleware auth round-trip on public landing or API routes
  // (API routes and Server Components validate auth directly).
  if ((!isProtected && !isAuthPage && !isOnboarding) || isApiRoute) {
    return response;
  }

  const isRscRequest =
    request.headers.get('rsc') === '1' ||
    request.headers.get('next-router-prefetch') === '1' ||
    request.nextUrl.searchParams.has('_rsc');

  // Client RSC navigations and link prefetches still validate auth authoritatively inside
  // each protected Server Component (`requireCoupleContext` / `requireCouplePageContext`).
  // Skipping the duplicate remote auth round-trip in middleware eliminates ~400-1200ms per click.
  if (isRscRequest) {
    return response;
  }

  // On guest auth pages (/login, /signup, /forgot-password, /verify-email), skip remote auth
  // calls if no Supabase session cookie is present.
  const hasSbCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-'));
  if (isAuthPage && !isProtected && !hasSbCookie) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && isProtected) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('next', pathname);
    return redirectWithCookies(redirectUrl, response);
  }

  if (user && (isAuthPage || isOnboarding)) {
    const { data: membership, error: membershipError } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membershipError && membership && isOnboarding) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/dashboard';
      return redirectWithCookies(redirectUrl, response);
    }

    if (!membershipError && isAuthPage) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = membership ? '/dashboard' : '/onboarding';
      return redirectWithCookies(redirectUrl, response);
    }
  }

  if (isProtected) {
    response.headers.set('Cache-Control', 'no-store, must-revalidate');
  }

  return response;
}
