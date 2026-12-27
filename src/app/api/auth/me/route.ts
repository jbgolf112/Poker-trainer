import { json } from "@/lib/auth";
import { getIdentity } from "../../../../../cursor/identity";
import { hasValidSession } from "@/lib/passcode";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await getIdentity(request);
  const authenticated = (identity.verified && !identity.simulated) || hasValidSession(request);
  return json({ authenticated });
}
