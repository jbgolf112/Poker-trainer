import { requireViewer, json } from "@/lib/auth";
import { explorerQuery, mdaMeta, onlineLocks } from "@/lib/poker/mda";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const room = url.searchParams.get("room") ?? "all";
  const stakes = url.searchParams.get("stakes") ?? "all";
  const stack = url.searchParams.get("stack") ?? "15-40bb";
  const street = url.searchParams.get("street") ?? "all";
  const data = explorerQuery({ room, stakes, stack, street });
  return json({
    ...data,
    meta: mdaMeta(),
    defaultLocks: onlineLocks(28, room === "all" ? "all" : room, stakes === "all" ? "all" : stakes),
  });
}
