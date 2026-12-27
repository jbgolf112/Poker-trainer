import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

export const SESSION_COOKIE = "trainer_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

const SIGNING_KEY_NAME = "session_signing_key";

export function appPassword(): string {
  return process.env.TRAINER_APP_PASSWORD?.trim() ?? "";
}

export function passwordConfigured(): boolean {
  return appPassword() !== "";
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
    if (trimmed.slice(0, eq) === name) return trimmed.slice(eq + 1);
  }
  return undefined;
}

export function sessionCookieHeader(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAge}`;
}

async function signingKey(): Promise<string> {
  const existing = await sql<{ value: string }>("select value from app_state where key = $1", [SIGNING_KEY_NAME]);
  if (existing[0]?.value) return existing[0].value;
  const value = randomBytes(32).toString("hex");
  await sql(
    `insert into app_state (key, value) values ($1, $2)
     on conflict (key) do nothing`,
    [SIGNING_KEY_NAME, value],
  );
  const rows = await sql<{ value: string }>("select value from app_state where key = $1", [SIGNING_KEY_NAME]);
  if (!rows[0]?.value) throw new Error("session signing key unavailable");
  return rows[0].value;
}

export async function issueSessionToken(): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  const nonce = randomBytes(16).toString("hex");
  const payload = `v1.${exp}.${nonce}`;
  const sig = createHmac("sha256", await signingKey()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export async function sessionOwnerId(token: string | undefined): Promise<string | null> {
  if (!passwordConfigured() || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) return null;
  if (!/^[0-9a-f]{32}$/.test(parts[2]) || !/^[0-9a-f]+$/.test(parts[3])) return null;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = createHmac("sha256", await signingKey()).update(payload).digest();
  let given: Buffer;
  try {
    given = Buffer.from(parts[3], "hex");
  } catch {
    return null;
  }
  if (given.length !== expected.length) return null;
  if (!timingSafeEqual(given, expected)) return null;
  return `session:${parts[2]}`;
}

export async function sessionTokenValid(token: string | undefined): Promise<boolean> {
  return (await sessionOwnerId(token)) !== null;
}

export async function requestUnlocked(request: Request): Promise<boolean> {
  return sessionTokenValid(readCookie(request, SESSION_COOKIE));
}

export async function requestSessionOwner(request: Request): Promise<string | null> {
  return sessionOwnerId(readCookie(request, SESSION_COOKIE));
}
