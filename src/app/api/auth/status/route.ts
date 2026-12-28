import { json } from "@/lib/auth";
import { passwordConfigured, requestUnlocked } from "@/lib/gate";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!passwordConfigured()) return json({ configured: false, authenticated: false, error: "setup required" }, 503);
  return json({ configured: true, authenticated: requestUnlocked(request) });
}
