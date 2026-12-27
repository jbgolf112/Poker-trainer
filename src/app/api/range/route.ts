import { requireViewer, json } from "@/lib/auth";
import { defaultConfig, gradePaintedRange, type Action, type IcmStage, type SpotSpec } from "@/lib/poker/engine";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    painted: Record<string, Action>;
    spot: Omit<SpotSpec, "heroHand">;
    icmStage?: IcmStage;
  };
  const cfg = defaultConfig(body.spot.format, body.spot.stackBb, body.icmStage ?? body.spot.icmStage);
  const result = gradePaintedRange(body.painted ?? {}, body.spot, cfg);
  return json(result);
}
