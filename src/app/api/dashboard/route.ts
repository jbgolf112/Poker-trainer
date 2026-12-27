import { requireViewer, json } from "@/lib/auth";
import { resolveOwnedPlayerId } from "@/lib/access";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const playerId = await resolveOwnedPlayerId(identity, url.searchParams.get("player"));
  if (playerId instanceof Response) return playerId;
  const hands = await sql<{
    id: string;
    spot_type: string;
    stack_bb: number;
    format: string;
    mental_state: string;
    ev_loss_bb: number;
    is_example: boolean;
    icm_stage: string;
  }>("select id, spot_type, stack_bb, format, mental_state, ev_loss_bb, is_example, icm_stage from hands where player_id = $1", [
    playerId,
  ]);

  const real = hands.filter((h) => !h.is_example);
  const source = real.length ? real : hands;
  const totalEv = source.reduce((a, h) => a + Number(h.ev_loss_bb || 0), 0);
  const n = source.length || 1;

  function rank(key: (h: (typeof source)[0]) => string) {
    const map = new Map<string, { key: string; n: number; ev: number }>();
    for (const h of source) {
      const k = key(h) || "unknown";
      const cur = map.get(k) ?? { key: k, n: 0, ev: 0 };
      cur.n += 1;
      cur.ev += Number(h.ev_loss_bb || 0);
      map.set(k, cur);
    }
    return [...map.values()]
      .map((r) => ({ ...r, bb100: (r.ev / r.n) * 100 }))
      .sort((a, b) => b.ev - a.ev);
  }

  const stackBucket = (bb: number) => {
    if (bb < 12) return "<12bb";
    if (bb < 18) return "12-18bb";
    if (bb < 25) return "18-25bb";
    if (bb < 35) return "25-35bb";
    if (bb < 50) return "35-50bb";
    return "50bb+";
  };

  const leitner = await sql(
    "select id, spot_key, box, due_at, mistakes, attempts, last_result from leitner_cards where player_id = $1 order by box asc, due_at asc",
    [playerId],
  );

  return json({
    playerId,
    usingExamples: real.length === 0,
    totals: {
      hands: source.length,
      realHands: real.length,
      exampleHands: hands.filter((h) => h.is_example).length,
      evLostBb: Number(totalEv.toFixed(2)),
      bb100: Number(((totalEv / n) * 100).toFixed(2)),
    },
    bySpot: rank((h) => h.spot_type),
    byStack: rank((h) => stackBucket(Number(h.stack_bb || 0))),
    byFormat: rank((h) => h.format),
    byMental: rank((h) => h.mental_state),
    byIcm: rank((h) => h.icm_stage),
    leitner,
  });
}
