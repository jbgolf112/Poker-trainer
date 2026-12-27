import { requireViewer, json } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureSeeded, PLAYERS } from "@/lib/seed";
import { getActivePlayerId, setActivePlayerId } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const players = await sql<{ id: string; slug: string; name: string }>("select id, slug, name from players order by name");
  const active = await getActivePlayerId();
  return json({
    viewer: { name: identity.name, simulated: identity.simulated },
    players: players.length ? players : PLAYERS,
    activePlayerId: active,
  });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as { playerId?: string };
  const id = body.playerId ?? "";
  const ok = PLAYERS.some((p) => p.id === id);
  if (!ok) return json({ error: "unknown player" }, 400);
  await setActivePlayerId(id);
  return json({ activePlayerId: id });
}
