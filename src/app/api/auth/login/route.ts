import { json } from "@/lib/auth";
import {
  issueSessionToken,
  loginRateLimited,
  passwordConfigured,
  passwordsMatch,
  requestIsHttps,
  SESSION_MAX_AGE,
  sessionCookieHeader,
} from "@/lib/gate";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!passwordConfigured()) return json({ error: "setup required" }, 503);
  if (loginRateLimited(request)) return json({ error: "too many attempts, try again later" }, 429);
  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const submitted = typeof body.password === "string" ? body.password : "";
  if (!passwordsMatch(submitted)) return json({ error: "Wrong password" }, 401);
  const response = json({ ok: true });
  response.headers.append("set-cookie", sessionCookieHeader(issueSessionToken(), SESSION_MAX_AGE, requestIsHttps(request)));
  return response;
}
