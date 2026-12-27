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
  const matrix = strategyForView(buildMatrix(body.spot, cfg), body.view ?? "exploit");
  let grade = null;
  if (body.spot.heroHand && body.heroAction) {
    grade = gradeDecision({ ...body.spot, heroHand: body.spot.heroHand }, body.heroAction, cfg);
  }
  return json({ config: cfg, matrix, grade });
}
