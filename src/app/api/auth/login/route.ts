import { json } from "@/lib/auth";
import { enforceWriteLimit } from "@/lib/access";
import { issueSessionCookie, verifyPasscode } from "@/lib/passcode";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await enforceWriteLimit(request, "login");
  if (limited) return limited;
  const body = (await request.json().catch(() => ({}))) as { code?: string };
  if (!verifyPasscode(body.code ?? "")) {
    return json({ error: "Wrong code" }, 401);
  }
  const response = json({ ok: true });
  response.headers.set("set-cookie", issueSessionCookie(request));
  return response;
}
