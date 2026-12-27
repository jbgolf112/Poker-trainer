import { requireViewer, json } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getActivePlayerId } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const playerId = url.searchParams.get("player") || (await getActivePlayerId());
  const format = url.searchParams.get("format");
  const spot = url.searchParams.get("spot");
  const examples = url.searchParams.get("examples");
  const clauses = ["player_id = $1"];
  const params: unknown[] = [playerId];
  if (format) {
    params.push(format);
    clauses.push(`format = $${params.length}`);
  }
  if (spot) {
    params.push(spot);
    clauses.push(`spot_type = $${params.length}`);
  }
  if (examples === "0") clauses.push("is_example = false");
  const rows = await sql(
    `select * from hands where ${clauses.join(" and ")} order by ev_loss_bb desc, created_at desc limit 300`,
    params,
  );
  return json({ playerId, hands: rows });
}
