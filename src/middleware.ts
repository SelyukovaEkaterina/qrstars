import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  NO_ANALYTICS_COOKIE,
  NO_ANALYTICS_COOKIE_VALUE,
  NO_ANALYTICS_QUERY_PARAM,
  buildNoAnalyticsCookieOptions,
} from "@/lib/analytics-exclusion";
import { demoScanCodeFromHost, micrositeSlugFromHost } from "@/lib/microsite-host";
import { hasSessionCookie, loginPathFor } from "@/lib/login-next";
import { SITE_APP_DEMO_SLUG, siteAppRewritePath } from "@/lib/site-app";

function withNoAnalyticsCookie(request: NextRequest, response: NextResponse) {
  response.cookies.set(
    NO_ANALYTICS_COOKIE,
    NO_ANALYTICS_COOKIE_VALUE,
    buildNoAnalyticsCookieOptions(request.nextUrl.hostname)
  );
  return response;
}

export function middleware(request: NextRequest) {
  const dropAnalytics =
    request.nextUrl.searchParams.get(NO_ANALYTICS_QUERY_PARAM) === "1";
  const host = request.headers.get("host");
  const slug = micrositeSlugFromHost(host);
  const demoCode = slug ? null : demoScanCodeFromHost(host);

  // Приложение на телефоне (PWA): манифест, значки и service worker — у каждого поддомена свои.
  if (slug || demoCode) {
    const appPath = siteAppRewritePath(request.nextUrl.pathname, slug ?? SITE_APP_DEMO_SLUG);
    if (appPath) {
      const url = request.nextUrl.clone();
      url.pathname = appPath;
      url.search = "";
      return NextResponse.rewrite(url);
    }
  }

  if ((slug || demoCode) && request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = slug ? `/a/${slug}` : `/q/${demoCode}`;
    if (dropAnalytics) url.searchParams.delete(NO_ANALYTICS_QUERY_PARAM);
    const response = NextResponse.rewrite(url);
    return dropAnalytics ? withNoAnalyticsCookie(request, response) : response;
  }

  // Кабинет без сессии: запоминаем, куда шли (кнопка из письма, ссылка на тарифы).
  const { pathname, search } = request.nextUrl;
  if (
    !dropAnalytics &&
    (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) &&
    !hasSessionCookie(request.cookies.getAll().map((c) => c.name))
  ) {
    return NextResponse.redirect(new URL(loginPathFor(pathname, search), request.url));
  }

  if (!dropAnalytics) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.searchParams.delete(NO_ANALYTICS_QUERY_PARAM);
  return withNoAnalyticsCookie(request, NextResponse.redirect(url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
