import { getIdentity } from "../../cursor/identity";

export type Viewer = {
  sub: string;
  name: string;
  simulated: boolean;
  verified: boolean;
};

export async function requireViewer(request: Request): Promise<Viewer> {
  const identity = await getIdentity(request);
  if (identity.verified) {
    return {
      sub: identity.sub,
      name: identity.name,
      simulated: identity.simulated,
      verified: true,
    };
  }
  return { sub: "public", name: "", simulated: false, verified: false };
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
