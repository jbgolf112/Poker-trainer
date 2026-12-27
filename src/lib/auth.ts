import { getIdentity } from "../../cursor/identity";
import { hasValidSession } from "./passcode";

export type Viewer = {
  sub: string;
  name: string;
  simulated: boolean;
  verified: boolean;
};

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await getIdentity(request);
  if (identity.verified && !identity.simulated) {
    return {
      sub: identity.sub,
      name: identity.name,
      simulated: identity.simulated,
      verified: true,
    };
  }
  if (hasValidSession(request)) {
    return { sub: "public", name: "", simulated: false, verified: true };
  }
  return json({ error: "unauthorized" }, 401);
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
