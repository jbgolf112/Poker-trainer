import { requireViewer, json } from "@/lib/auth";
import { allowUpload, resolveOwnedPlayerId, SHARED_OWNER } from "@/lib/access";
import { sql } from "@/lib/db";
import { defaultConfig, gradeDecision, type SpotSpec } from "@/lib/poker/engine";
import { inferHeroDecision, mergePopulationStats, parseHandHistory, splitHands } from "@/lib/poker/parser";
import { parseHand } from "@/lib/poker/hands";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  if (!allowUpload(SHARED_OWNER)) return json({ error: "too many uploads, try again shortly" }, 429);
  const body = (await request.json()) as {
    text?: string;
    mode?: "personal" | "population";
    hero?: string;
    playerId?: string;
    format?: "online" | "live";
    poolName?: string;
  };
  const text = body.text ?? "";
  if (text.length > 2_000_000) return json({ error: "upload too large" }, 413);
  const chunks = splitHands(text);
  if (chunks.length > 400) return json({ error: "too many hands in one upload" }, 413);
  const parsed = chunks.map((c) => parseHandHistory(c, body.hero)).filter((h): h is NonNullable<typeof h> => !!h);
  if (!parsed.length) return json({ error: "no hands parsed", parsed: 0 }, 400);

  if (body.mode === "population") {
    const existingRows = await sql<{ id: string; stats_json: string; hands_parsed: number }>(
      "select id, stats_json, hands_parsed from custom_pools where owner_sub = $1 order by created_at desc limit 1",
      [SHARED_OWNER],
    );
    const prev = existingRows[0] ? JSON.parse(existingRows[0].stats_json) : {};
    const merged = mergePopulationStats(prev, parsed);
    const poolId = existingRows[0]?.id ?? `custom-online-pool:${SHARED_OWNER}`;
    const handsParsed = (existingRows[0]?.hands_parsed ?? 0) + parsed.length;
    if (existingRows[0]) {
      await sql("update custom_pools set stats_json = $1, hands_parsed = $2, name = $3 where id = $4 and owner_sub = $5", [
        JSON.stringify(merged),
        handsParsed,
        body.poolName || "Custom Online Pool",
        poolId,
        SHARED_OWNER,
      ]);
    } else {
      await sql(
        `insert into custom_pools (id, name, source_label, hands_parsed, stats_json, owner_sub)
         values ($1,$2,$3,$4,$5,$6)`,
        [
          poolId,
          body.poolName || "Custom Online Pool",
          "Uploaded stable/friend histories — MDA baseline unchanged",
          handsParsed,
          JSON.stringify(merged),
          SHARED_OWNER,
        ],
      );
    }
    await sql(
      `insert into population_uploads (id, pool_id, filename, hands_parsed, owner_sub) values ($1,$2,$3,$4,$5)`,
      [`up-${SHARED_OWNER}-${Date.now()}`, poolId, "paste", parsed.length, SHARED_OWNER],
    );
    return json({
      mode: "population",
      parsed: parsed.length,
      poolId,
      handsParsed,
      note: "Merged into custom Online Pool. Built-in 6,800,807-hand full-year 2026 MDA baseline was not overwritten.",
      sample: merged,
    });
  }

  const playerId = await resolveOwnedPlayerId(identity, body.playerId);
  if (playerId instanceof Response) return playerId;
  const format = body.format ?? "online";
  const saved = [];
  for (const h of parsed.slice(0, 400)) {
    const decision = inferHeroDecision(h);
    const heroHand = parseHand(h.heroCards) || "AJo";
    const spot: SpotSpec = {
      spotType: (decision.spotType as SpotSpec["spotType"]) || "rfi",
      heroPos: h.heroSeat,
      villainPos: decision.villainPos,
      heroHand,
      stackBb: h.stackBb,
      format,
      icmStage: "chip_ev",
    };
    const cfg = defaultConfig(format, h.stackBb, "chip_ev");
    const grade = gradeDecision(spot, decision.heroAction, cfg);
    const id = `hh-${h.handId}-${playerId}`;
    await sql(
      `insert into hands (
        id, player_id, source, is_example, room, format, icm_stage, stack_bb, hero_seat, hero_cards,
        villain_seat, open_size, street_log, spot_type, hero_action, recommended_action, gto_action,
        ev_loss_bb, grade_json, raw_text
      ) values ($1,$2,'upload',false,$3,$4,'chip_ev',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      on conflict (id) do nothing`,
      [
        id,
        playerId,
        h.site,
        format,
        h.stackBb,
        h.heroSeat,
        heroHand,
        decision.villainPos,
        decision.openSize,
        h.actions.map((a) => `${a.street} ${a.actor} ${a.action}`).join(" | "),
        decision.spotType,
        decision.heroAction,
        grade.recommended,
        grade.gto,
        grade.evLossBb,
        JSON.stringify({ grade, parsed: { blinds: h.blinds, board: h.board } }),
        h.raw.slice(0, 8000),
      ],
    );
    saved.push({ id, hero: h.hero, cards: heroHand, grade });
  }
  return json({ mode: "personal", parsed: parsed.length, saved: saved.length, hands: saved });
}

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const pools = await sql(
    "select id, name, source_label, hands_parsed, created_at from custom_pools where owner_sub = $1 order by created_at desc",
    [SHARED_OWNER],
  );
  const mda = { name: "Poker Hands MDA full-year 2026", hands: 6800807, locked: true };
  return json({ builtin: mda, customPools: pools });
}
