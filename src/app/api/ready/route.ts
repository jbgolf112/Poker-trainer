import { requireViewer, json } from "@/lib/auth";
import { listOwnedPlayers } from "@/lib/access";
import { mdaMeta } from "@/lib/poker/mda";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const players = await listOwnedPlayers(identity);
  const meta = mdaMeta();
  return json({ ok: true, players, handsParsed: (meta.counts as { hands_parsed_total?: number })?.hands_parsed_total });
}
