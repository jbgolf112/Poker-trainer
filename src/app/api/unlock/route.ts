import { enforceWriteLimit } from "@/lib/access";
import { json } from "@/lib/auth";
import {
  issueSessionToken,
  passwordConfigured,
  passwordsMatch,
  SESSION_MAX_AGE,
  sessionCookieHeader,
} from "@/lib/gate";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await enforceWriteLimit(request, "session");
  if (limited) return limited;
  if (!passwordConfigured()) {
    return json({ error: "locked" }, 401);
  }
  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const submitted = typeof body.password === "string" ? body.password : "";
  if (!passwordsMatch(submitted)) {
    return json({ error: "locked" }, 401);
  }
  const token = await issueSessionToken();
  const response = json({ ok: true });
  response.headers.append("set-cookie", sessionCookieHeader(token, SESSION_MAX_AGE));
  return response;
}
