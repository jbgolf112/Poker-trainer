import { getIdentity } from "../../cursor/identity";
import { passwordConfigured, requestUnlocked } from "./gate";

export type Viewer = { sub: string; name: string; simulated: boolean };

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  if (!passwordConfigured()) return json({ error: "setup required" }, 503);
  if (!requestUnlocked(request)) return json({ error: "unauthorized" }, 401);
  const identity = await getIdentity(request);
  if (identity.verified) {
    return { sub: identity.sub, name: identity.name, simulated: identity.simulated };
  }
  return { sub: "shared-trainer", name: "Trainer", simulated: false };
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
