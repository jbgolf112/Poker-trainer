import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = new Set(["/unlock", "/api/unlock", "/api/sign-out"]);

function lockedResponse(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "locked" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  const unlock = new URL("/unlock", request.url);
  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  if (next !== "/" && next !== "/unlock") unlock.searchParams.set("next", next);
  return NextResponse.redirect(unlock);
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-trainer-pathname", pathname);

  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/og.jpg" ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/.test(pathname)
  ) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const password = process.env.TRAINER_APP_PASSWORD?.trim() ?? "";
  const session = request.cookies.get("trainer_session")?.value ?? "";

  if (!password) {
    if (PUBLIC_PATHS.has(pathname) || pathname === "/unlock") {
      return NextResponse.next({ request: { headers: requestHeaders } });
    }
    return lockedResponse(request);
  }

  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  if (!session) return lockedResponse(request);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
