import { json } from "@/lib/auth";
import { clearSessionCookie } from "@/lib/passcode";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const response = json({ ok: true });
  response.headers.set("set-cookie", clearSessionCookie(request));
  return response;
}
