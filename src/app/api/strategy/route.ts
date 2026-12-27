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

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    spot: Omit<SpotSpec, "heroHand"> & { heroHand?: string };
    config?: NodeLockConfig;
    view?: ViewMode;
    heroAction?: string;
  };
  const format = body.spot.format ?? "online";
  const cfg = body.config ?? defaultConfig(format, body.spot.stackBb ?? 28, (body.spot.icmStage ?? "chip_ev") as IcmStage);
  const view = body.view ?? "exploit";
  const spotStage = body.spot.icmStage ?? cfg.icmStage ?? "chip_ev";
  const icmSpot = spotStage === "final_table" || spotStage === "uneven_ft" || spotStage === "bubble";
  const baseline = view !== "gto" && icmSpot ? "icm" : "gto";
  const matrix = strategyForView(buildMatrix(body.spot, cfg), view, baseline);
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
  return json({ config: cfg, matrix, grade, benchmark: matched ? benchmarkPayload(matched) : null });
}
