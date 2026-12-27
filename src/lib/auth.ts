import { getIdentity } from "../../cursor/identity";
import { requestSessionOwner } from "./gate";

export type Viewer = { sub: string; name: string; simulated: boolean };

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const sessionOwner = await requestSessionOwner(request);
  if (!sessionOwner) {
    return json({ error: "locked" }, 401);
  }
  const identity = await getIdentity(request);
  if (identity.verified) {
    return { sub: identity.sub, name: identity.name, simulated: identity.simulated };
  }
  return { sub: sessionOwner, name: "Trainer", simulated: false };
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
