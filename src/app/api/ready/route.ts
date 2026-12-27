import { requireViewer, json } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { mdaMeta } from "@/lib/poker/mda";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const players = await sql("select id, name from players");
  const meta = mdaMeta();
  return json({ ok: true, players, handsParsed: (meta.counts as { hands_parsed_total?: number })?.hands_parsed_total });
}
