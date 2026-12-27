import { requireViewer, json } from "@/lib/auth";
import {
  buildMatrix,
  defaultConfig,
  gradeDecision,
  strategyForView,
  type IcmStage,
  type NodeLockConfig,
  type SpotSpec,
  type ViewMode,
} from "@/lib/poker/engine";
import { benchmarkPayload, matchBenchmark } from "@/lib/poker/gtow";
import { freqsForBoard, parseCard, postflopNode } from "@/lib/poker/postflop";
import { markReach, priorReach } from "@/lib/poker/reach";
import { TOP_POOL_EXPLOITS } from "@/lib/poker/exploits";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    spot: Omit<SpotSpec, "heroHand"> & { heroHand?: string };
    config?: NodeLockConfig;
    view?: ViewMode;
    heroAction?: string;
    pruneBelow3?: boolean;
  };
  const format = body.spot.format ?? "online";
  const cfg = {
    ...(body.config ?? defaultConfig(format, body.spot.stackBb ?? 28, (body.spot.icmStage ?? "chip_ev") as IcmStage)),
    pruneBelow3: body.pruneBelow3 ?? body.config?.pruneBelow3 ?? true,
  };
  const view = body.view ?? "exploit";
  const spotStage = body.spot.icmStage ?? cfg.icmStage ?? "chip_ev";
  const icmSpot = spotStage === "final_table" || spotStage === "uneven_ft" || spotStage === "bubble";
  const baseline = view !== "gto" && icmSpot ? "icm" : "gto";
  const rawCfg = { ...cfg, pruneBelow3: false };
  const prunedCfg = { ...cfg, pruneBelow3: true };
  const rawBuilt = buildMatrix(body.spot, rawCfg);
  const prunedBuilt = buildMatrix(body.spot, prunedCfg);
  const rawMatrix = strategyForView(rawBuilt, view, baseline);
  const prunedMatrix = strategyForView(prunedBuilt, view, baseline);
  const reach = priorReach(body.spot, cfg.pruneBelow3 !== false);
  const matrix = markReach(
    (cfg.pruneBelow3 === false ? rawMatrix : prunedMatrix).map((cell, i) => ({
      ...cell,
      rawMix: rawMatrix[i]?.mix,
      prunedMix: prunedMatrix[i]?.mix,
    })),
    reach,
  );
  let grade = null;
  if (body.spot.heroHand && body.heroAction) {
    grade = gradeDecision({ ...body.spot, heroHand: body.spot.heroHand }, body.heroAction, cfg);
  }
  const icmStage = view === "gto" ? "chip_ev" : view === "icm" || icmSpot ? spotStage : "chip_ev";
  const matched = matchBenchmark({
    spotType: body.spot.spotType,
    heroPos: body.spot.heroPos,
    villainPos: body.spot.villainPos,
    stackBb: body.spot.stackBb,
    icmStage,
  });
  const node = postflopNode(body.spot.nodeId);
  const board = (body.spot.board ?? []).map(parseCard).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const post = node && board.length === 3 ? freqsForBoard(node, board, cfg.pruneBelow3 !== false) : null;
  return json({
    config: cfg,
    matrix,
    grade,
    benchmark: post
      ? {
          id: node!.id,
          label: node!.label,
          freqs: post.freqs,
          rawFreqs: post.raw,
          prunedFreqs: freqsForBoard(node!, board, true).freqs,
          mda: { pct: {} },
          texture: body.spot.texture,
          bucket: post.bucket,
          source: "GTO Wizard 1,755-flop LAG-IP report",
        }
      : matched
        ? benchmarkPayload(matched, cfg.pruneBelow3 !== false)
        : null,
    exploits: TOP_POOL_EXPLOITS,
  });
}
