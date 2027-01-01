import { requireViewer, json } from "@/lib/auth";
import { enforceWriteLimit, ownerKey, resolveOwnedPlayerId } from "@/lib/access";
import { sql } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const rows = await sql(
    `select id, name, owner_player_id, config_json, is_builtin, created_at
     from presets
     where is_builtin = true or owner_sub = $1
     order by is_builtin desc, name`,
    [ownerKey(identity)],
  );
  return json({
    presets: rows.map((r) => ({
      ...r,
      config: JSON.parse(String((r as { config_json: string }).config_json)),
    })),
  });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const limited = await enforceWriteLimit(request, "presets");
  if (limited) return limited;
  const body = (await request.json()) as { name?: string; config?: unknown; playerId?: string };
  if (!body.name || !body.config) return json({ error: "name and config required" }, 400);
  const playerId = await resolveOwnedPlayerId(identity, body.playerId);
  if (playerId instanceof Response) return playerId;
  const owner = ownerKey(identity);
  const id = `preset-${owner}-${Date.now()}`;
  await sql(
    `insert into presets (id, name, owner_player_id, owner_sub, config_json, is_builtin) values ($1,$2,$3,$4,$5,false)`,
    [id, body.name, playerId, owner, JSON.stringify(body.config)],
  );
  return json({ id, name: body.name });
}
