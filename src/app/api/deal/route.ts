import { requireViewer, json } from "@/lib/auth";
import { dealForSpot, type DealSpot } from "@/lib/poker/reach";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    spot?: DealSpot;
    prune?: boolean;
    texture?: string;
    keep?: { board?: string[]; heroCardsExact?: string[]; villainCardsExact?: string[]; texture?: string };
  };
  if (!body.spot?.heroPos || !body.spot.spotType) return json({ error: "spot required" }, 400);
  try {
    const dealt = dealForSpot(body.spot, body.prune !== false, {
      ...body.keep,
      texture: body.keep?.texture ?? body.texture ?? body.spot.texture,
    });
    return json(dealt);
  } catch (error) {
    const message = error instanceof Error ? error.message : "deal failed";
    return json({ error: message }, 409);
  }
}
