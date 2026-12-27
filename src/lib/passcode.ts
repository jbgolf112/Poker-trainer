import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";

const COOKIE = "trainer_session";
const MAX_AGE = 60 * 60 * 24 * 30;
const PASSCODE_SALT = Buffer.from("08f95ce3260cb68c14290d1ccb1af7d2", "hex");
const PASSCODE_HASH = Buffer.from("98c77674813ea62f18fc7a9342547148266b62b77e8bc737cf203e20403e240a", "hex");

function sessionSecret(): Buffer {
  const explicit = process.env.TRAINER_SESSION_SECRET?.trim() ?? "";
  if (explicit) return createHash("sha256").update(`trainer-session:${explicit}`).digest();
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (databaseUrl) return createHash("sha256").update(`trainer-session:${databaseUrl}`).digest();
  return createHash("sha256").update("trainer-session:local").digest();
}

function safeEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function verifyPasscode(submitted: string): boolean {
  const code = submitted.trim();
  if (!/^\d{4}$/.test(code)) return false;
  const override = process.env.TRAINER_ACCESS_CODE?.trim() ?? "";
  if (override) {
    const left = Buffer.from(code);
    const right = Buffer.from(override);
    if (left.length !== right.length) {
      timingSafeEqual(left, left);
      return false;
    }
    return timingSafeEqual(left, right);
  }
  const hash = scryptSync(code, PASSCODE_SALT, 32);
  return safeEqual(hash, PASSCODE_HASH);
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function issueSessionCookie(request: Request): string {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `v1.${exp}`;
  const token = `${payload}.${sign(payload)}`;
  const secure = cookieSecure(request) ? "; Secure" : "";
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}${secure}`;
}

export function clearSessionCookie(request: Request): string {
  const secure = cookieSecure(request) ? "; Secure" : "";
  return `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

export function hasValidSession(request: Request): boolean {
  const raw = request.headers.get("cookie") ?? "";
  const match = raw.split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`));
  if (!match) return false;
  const token = match.slice(COOKIE.length + 1);
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(parts[2]);
  if (!safeEqual(expected, actual)) return false;
  const exp = Number(parts[1]);
  return Number.isFinite(exp) && exp > Math.floor(Date.now() / 1000);
}

function cookieSecure(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}
