import { requireViewer, json } from "@/lib/auth";
import { sql } from "@/lib/db";
import { enforceWriteLimit, resolveOwnedPlayerId } from "@/lib/access";
import { defaultConfig, gradeDecision, randomSpot, type IcmStage, type SpotSpec } from "@/lib/poker/engine";
import { GTOW_BENCHMARKS } from "@/lib/poker/gtow";
import { parseHand } from "@/lib/poker/hands";
import { leakLabel, pickWeightedSpot, type LeakRow } from "@/lib/poker/leaks";
import { tableMeta, type TableKind } from "@/lib/poker/table";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const playerId = await resolveOwnedPlayerId(identity, url.searchParams.get("player"));
  if (playerId instanceof Response) return playerId;
  const table = tableMeta((url.searchParams.get("table") as TableKind) || "online_pool");
  const format = ((url.searchParams.get("format") as "online" | "live") || table.format) as "online" | "live";
  const icm = (url.searchParams.get("icm") as IcmStage) || "chip_ev";
  const stackParam = url.searchParams.get("stack");
  const stackBb = stackParam ? Number(stackParam) : null;
  const leaksMode = url.searchParams.get("leaks") === "1";
  const handLeaks = await sql<{ spot_type: string; hero_seat: string; villain_seat: string; ev: number; n: number }>(
    `select spot_type, hero_seat, villain_seat, sum(ev_loss_bb) as ev, count(*) as n
     from hands where player_id = $1 group by spot_type, hero_seat, villain_seat order by ev desc`,
    [playerId],
  );
  const drillLeaks = await sql<{ spot_key: string; ev: number; n: number }>(
    `select spot_key, sum(ev_loss_bb) as ev, count(*) as n
     from drill_attempts where player_id = $1 group by spot_key order by ev desc`,
    [playerId],
  );
  const leaks: LeakRow[] = [
    ...handLeaks.map((row) => ({
      spotType: row.spot_type,
      heroPos: row.hero_seat,
      villainPos: row.villain_seat,
      ev: Number(row.ev) || 0,
      n: Number(row.n) || 0,
    })),
    ...drillLeaks.map((row) => {
      const [spotType, heroPos] = row.spot_key.split("|");
      return { spotType, heroPos, ev: Number(row.ev) || 0, n: Number(row.n) || 0 };
    }),
  ]
    .filter((row) => row.ev > 0 || row.n > 0)
    .sort((a, b) => b.ev - a.ev);
  const due = await sql<{ spot_key: string; box: number }>(
    `select spot_key, box from leitner_cards where player_id = $1 order by box asc, due_at asc limit 8`,
    [playerId],
  );
  const benchIcm = icm === "final_table" || icm === "uneven_ft" ? "final_table" : icm === "bubble" ? "bubble" : "chip_ev";
  const spots: SpotSpec[] = GTOW_BENCHMARKS.filter((b) => b.icm === benchIcm && (stackBb == null || Math.abs(b.stackBb - stackBb) < 0.6)).map(
    (b) => ({
      spotType: b.spotType,
      heroPos: b.heroPos,
      villainPos: b.villainPos,
      heroHand: "AJo",
      stackBb: b.stackBb,
      format,
      icmStage: b.icm === "final_table" ? "final_table" : b.icm === "bubble" ? "bubble" : icm,
    }),
  );
  if (stackBb == null) {
    for (const card of due) {
      const [spotType, heroPos, stack, fmt] = card.spot_key.split("|");
      spots.push({
        spotType: (spotType as SpotSpec["spotType"]) || "rfi",
        heroPos: heroPos || "BTN",
        villainPos: heroPos === "BB" ? "BTN" : "CO",
        heroHand: "AJo",
        stackBb: Number(stack) || 28,
        format: (fmt as "online" | "live") || format,
        icmStage: icm,
      });
    }
    while (spots.length < 6) spots.push(randomSpot(format, icm));
    if (leaks[0]?.spotType) {
      const leakSpot = { ...randomSpot(format, icm), spotType: leaks[0].spotType as SpotSpec["spotType"] };
      spots.splice(Math.min(spots.length, GTOW_BENCHMARKS.length), 0, leakSpot);
    }
  }
  if (leaksMode && leaks.length) {
    const extra: SpotSpec[] = [];
    for (const leak of leaks.slice(0, 4)) {
      const match = spots.find((s) => s.spotType === leak.spotType) ?? spots[0];
      if (!match) continue;
      extra.push({
        ...match,
        spotType: (leak.spotType as SpotSpec["spotType"]) || match.spotType,
        heroPos: leak.heroPos || match.heroPos,
        villainPos: leak.villainPos || match.villainPos,
        format,
      });
    }
    spots.unshift(...extra);
  }
  const featured = leaks.slice(0, 3).map((leak) => ({
    ...leak,
    label: leakLabel(leak.spotType, leak.heroPos, leak.villainPos),
  }));
  return json({
    playerId,
    queue: spots,
    due,
    leaks: featured,
    leaksMode,
    pick: leaksMode ? pickWeightedSpot(spots, leaks) ?? spots[0] : spots[0],
  });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    playerId?: string;
    spot: SpotSpec;
    heroAction: string;
    mentalState?: string;
    config?: ReturnType<typeof defaultConfig>;
    view?: "gto" | "exploit" | "icm" | "diff";
    rngRoll?: number | null;
    table?: TableKind;
  };
  const limited = await enforceWriteLimit(request, "drills");
  if (limited) return limited;
  const playerId = await resolveOwnedPlayerId(identity, body.playerId);
  if (playerId instanceof Response) return playerId;
  const hand = parseHand(body.spot.heroHand) || body.spot.heroHand;
  const table = tableMeta(body.table ?? (body.spot.format === "live" ? "live_rec" : body.view === "gto" ? "gto" : "online_pool"));
  const cfg = body.config ?? defaultConfig(table.format, body.spot.stackBb, body.spot.icmStage);
  const grade = gradeDecision({ ...body.spot, heroHand: hand, format: table.format }, body.heroAction, cfg, {
    view: body.view ?? table.view,
    rngRoll: body.rngRoll,
  });
  const id = `att-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await sql(
    `insert into drill_attempts (id, player_id, spot_key, hero_action, correct, ev_loss_bb, format, mental_state)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      id,
      playerId,
      `${body.spot.spotType}|${body.spot.heroPos}|${body.spot.stackBb}|${body.spot.format}`,
      body.heroAction,
      grade.correct,
      grade.evLossBb,
      body.spot.format,
      body.mentalState ?? "A-Game",
    ],
  );
  const spotKey = `${body.spot.spotType}|${body.spot.heroPos}|${Math.round(body.spot.stackBb)}|${body.spot.format}`;
  const existing = await sql<{ id: string; box: number; mistakes: number; attempts: number }>(
    "select id, box, mistakes, attempts from leitner_cards where player_id = $1 and spot_key = $2",
    [playerId, spotKey],
  );
  if (!existing[0]) {
    await sql(
      `insert into leitner_cards (id, player_id, spot_key, box, due_at, mistakes, attempts, last_result)
       values ($1,$2,$3,$4, now() + interval '1 day', $5, 1, $6)`,
      [`${playerId}:${spotKey}`, playerId, spotKey, grade.correct ? 2 : 1, grade.correct ? 0 : 1, grade.correct ? "correct" : "miss"],
    );
  } else {
    const box = grade.correct ? Math.min(5, existing[0].box + 1) : 1;
    await sql(
      `update leitner_cards set box = $1, due_at = now() + ($2 || ' days')::interval, mistakes = mistakes + $3, attempts = attempts + 1, last_result = $4 where id = $5`,
      [box, String(box), grade.correct ? 0 : 1, grade.correct ? "correct" : "miss", existing[0].id],
    );
  }
  if (!grade.correct) {
    await sql(
      `insert into hands (
        id, player_id, source, is_example, format, icm_stage, stack_bb, hero_seat, hero_cards, villain_seat,
        spot_type, hero_action, recommended_action, gto_action, ev_loss_bb, mental_state, grade_json, street_log
      ) values ($1,$2,'drill',false,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [
        `drill-${id}`,
        playerId,
        body.spot.format,
        body.spot.icmStage,
        body.spot.stackBb,
        body.spot.heroPos,
        hand,
        body.spot.villainPos,
        body.spot.spotType,
        body.heroAction,
        grade.recommended,
        grade.gto,
        grade.evLossBb,
        body.mentalState ?? "A-Game",
        JSON.stringify(grade),
        `Drill ${body.spot.spotType} ${hand}`,
      ],
    );
  }
  return json({ grade });
}
