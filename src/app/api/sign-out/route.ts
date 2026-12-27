import { json } from "@/lib/auth";
import { sessionCookieHeader } from "@/lib/gate";

export const runtime = "nodejs";

export async function POST() {
  const response = json({ ok: true });
  response.headers.append("set-cookie", sessionCookieHeader("", 0));
  return response;
}
