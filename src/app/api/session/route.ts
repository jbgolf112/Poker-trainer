import { requireViewer, json } from "@/lib/auth";
import { enforceWriteLimit, listOwnedPlayers, resolveOwnedPlayerId } from "@/lib/access";
import { getActivePlayerId, setActivePlayerId } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const players = await listOwnedPlayers(identity);
  const active = await getActivePlayerId(identity.sub);
  return json({
    viewer: { name: identity.name, simulated: identity.simulated },
    players,
    activePlayerId: active,
  });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const limited = await enforceWriteLimit(request, "session");
  if (limited) return limited;
  const body = (await request.json()) as { playerId?: string };
  const playerId = await resolveOwnedPlayerId(identity, body.playerId);
  if (playerId instanceof Response) return playerId;
  await setActivePlayerId(identity.sub, playerId);
  return json({ activePlayerId: playerId });
}
