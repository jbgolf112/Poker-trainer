import { requireViewer, json } from "@/lib/auth";
import { sql } from "@/lib/db";
import { enforceWriteLimit, resolveOwnedPlayerId } from "@/lib/access";
import { defaultConfig, gradeDecision, type IcmStage, type SpotSpec } from "@/lib/poker/engine";
import { parseHand } from "@/lib/poker/hands";
import { parseLiveDictation } from "@/lib/poker/parser";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    parseOnly?: boolean;
    text?: string;
    playerId?: string;
    icmStage?: IcmStage;
    stackBb?: number;
    heroSeat?: string;
    heroCards?: string;
    villainSeat?: string;
    villainArch?: string;
    openSize?: string;
    streetLog?: string;
    result?: string;
    mentalState?: string;
    heroAction?: string;
  };

  if (body.parseOnly) {
    return json({ parsed: parseLiveDictation(body.text ?? "") });
  }

  const limited = await enforceWriteLimit(request, "live");
  if (limited) return limited;

  const dict = body.text ? parseLiveDictation(body.text) : {};
  const stackBb = body.stackBb ?? dict.stackBb ?? 25;
  const heroSeat = body.heroSeat ?? dict.heroSeat ?? "BTN";
  const heroCards = parseHand(body.heroCards ?? dict.heroCards ?? "") || "AJo";
  const villainSeat = body.villainSeat ?? dict.villainSeat ?? "HJ";
  const icmStage = (body.icmStage ?? dict.icmStage ?? "chip_ev") as IcmStage;
  const openSize = body.openSize ?? dict.openSize ?? "3x";
  const heroAction = body.heroAction ?? (openSize.toLowerCase() === "limp" ? "call" : "call");
  const spotType: SpotSpec["spotType"] =
    heroSeat === "BB" && String(openSize).toLowerCase() === "limp"
      ? "bb_iso"
      : heroSeat === "SB"
        ? "sb_bb"
        : "facing_rfi";
  const spot: SpotSpec = {
    spotType,
    heroPos: heroSeat,
    villainPos: villainSeat,
    heroHand: heroCards,
    stackBb,
    format: "live",
    icmStage,
  };
  const cfg = defaultConfig("live", stackBb, icmStage);
  const grade = gradeDecision(spot, heroAction, cfg);
  const gtoCfg = defaultConfig("online", stackBb, "chip_ev");
  const gtoGrade = gradeDecision({ ...spot, format: "online" }, heroAction, { ...gtoCfg, format: "online" });
  const playerId = await resolveOwnedPlayerId(identity, body.playerId);
  if (playerId instanceof Response) return playerId;
  const id = `live-${Date.now()}`;
  await sql(
    `insert into hands (
      id, player_id, source, is_example, format, icm_stage, stack_bb, hero_seat, hero_cards, villain_seat,
      villain_arch, open_size, street_log, result, mental_state, spot_type, hero_action, recommended_action,
      gto_action, ev_loss_bb, grade_json, raw_text
    ) values ($1,$2,'live',false,'live',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [
      id,
      playerId,
      icmStage,
      stackBb,
      heroSeat,
      heroCards,
      villainSeat,
      body.villainArch ?? dict.villainArch ?? "Live Rec",
      openSize,
      body.streetLog ?? dict.streetLog ?? body.text ?? "",
      body.result ?? "",
      body.mentalState ?? dict.mentalState ?? "A-Game",
      spotType,
      heroAction,
      grade.recommended,
      gtoGrade.gto,
      grade.evLossBb,
      JSON.stringify({ live: grade, gto: gtoGrade }),
      "",
    ],
  );
  return json({
    id,
    spot,
    live: grade,
    gtoComparison: { gto: gtoGrade.gto, exploit: grade.exploit, why: grade.why },
  });
}
