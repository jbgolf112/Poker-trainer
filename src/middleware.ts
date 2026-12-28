import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "trainer_session";
const PUBLIC_API = new Set(["/api/auth/login", "/api/auth/logout", "/api/auth/status", "/api/health"]);

function signingKeyHex(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`poker-trainer-session-v1:${password}`);
  return crypto.subtle.digest("SHA-256", bytes).then((digest) =>
    [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
}

async function hmacHex(key: string, payload: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function sessionOk(token: string | undefined, password: string): Promise<boolean> {
  if (!token || !password) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) return false;
  if (!/^[0-9a-f]+$/.test(parts[2]) || !/^[0-9a-f]+$/.test(parts[3])) return false;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = await hmacHex(await signingKeyHex(password), payload);
  return safeEqual(expected, parts[3]);
}

function withPath(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-trainer-pathname", request.nextUrl.pathname);
  return requestHeaders;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const headers = withPath(request);

  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/og.jpg" ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/.test(pathname)
  ) {
    return NextResponse.next({ request: { headers } });
  }

  const password = process.env.TRAINER_APP_PASSWORD?.trim() ?? "";
  const unlocked = await sessionOk(request.cookies.get(SESSION_COOKIE)?.value, password);

  if (pathname === "/login" || PUBLIC_API.has(pathname)) {
    return NextResponse.next({ request: { headers } });
  }

  if (!password) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "setup required" }, { status: 503, headers: { "cache-control": "private, no-store" } });
    }
    const login = new URL("/login", request.url);
    return NextResponse.redirect(login);
  }

  if (!unlocked) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    const login = new URL("/login", request.url);
    const next = `${pathname}${request.nextUrl.search}`;
    if (next !== "/" && next !== "/login") login.searchParams.set("next", next);
    return NextResponse.redirect(login);
  }

  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
