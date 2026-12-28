import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "trainer_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export function appPassword(): string {
  return process.env.TRAINER_APP_PASSWORD?.trim() ?? "";
}

export function passwordConfigured(): boolean {
  return appPassword() !== "";
}

export function sessionSigningKey(password = appPassword()): string {
  return createHash("sha256").update(`poker-trainer-session-v1:${password}`).digest("hex");
}

export function passwordsMatch(submitted: string): boolean {
  const expected = appPassword();
  if (!expected) return false;
  const left = createHash("sha256").update(submitted).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export function readCookie(request: Request, name: string): string | undefined {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) === name) return decodeURIComponent(trimmed.slice(eq + 1));
  }
  return undefined;
}

export function requestIsHttps(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function sessionCookieHeader(value: string, maxAge: number, secure: boolean): string {
  const parts = [`${SESSION_COOKIE}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function issueSessionToken(): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  const nonce = randomBytes(16).toString("hex");
  const payload = `v1.${exp}.${nonce}`;
  const sig = createHmac("sha256", sessionSigningKey()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function sessionTokenValid(token: string | undefined): boolean {
  if (!passwordConfigured() || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) return false;
  if (!/^[0-9a-f]+$/.test(parts[2]) || !/^[0-9a-f]+$/.test(parts[3])) return false;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = createHmac("sha256", sessionSigningKey()).update(payload).digest();
  let given: Buffer;
  try {
    given = Buffer.from(parts[3], "hex");
  } catch {
    return false;
  }
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}

export function requestUnlocked(request: Request): boolean {
  return sessionTokenValid(readCookie(request, SESSION_COOKIE));
}

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginHits = new Map<string, number[]>();

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "anon";
}

export function loginRateLimited(request: Request): boolean {
  const key = clientIp(request);
  const now = Date.now();
  const recent = (loginHits.get(key) ?? []).filter((at) => now - at < LOGIN_WINDOW_MS);
  if (recent.length >= LOGIN_MAX_ATTEMPTS) {
    loginHits.set(key, recent);
    return true;
  }
  recent.push(now);
  loginHits.set(key, recent);
  return false;
}
