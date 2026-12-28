import { json } from "@/lib/auth";
import { requestIsHttps, sessionCookieHeader } from "@/lib/gate";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const response = json({ ok: true });
  response.headers.append("set-cookie", sessionCookieHeader("", 0, requestIsHttps(request)));
  return response;
}
