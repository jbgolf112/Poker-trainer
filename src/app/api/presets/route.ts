import { requireViewer, json } from "@/lib/auth";
import { sql } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { getActivePlayerId } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const rows = await sql("select id, name, owner_player_id, config_json, is_builtin, created_at from presets order by is_builtin desc, name");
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
  const body = (await request.json()) as { name?: string; config?: unknown; playerId?: string };
  if (!body.name || !body.config) return json({ error: "name and config required" }, 400);
  const id = `preset-${Date.now()}`;
  const playerId = body.playerId || (await getActivePlayerId());
  await sql(
    `insert into presets (id, name, owner_player_id, config_json, is_builtin) values ($1,$2,$3,$4,false)`,
    [id, body.name, playerId, JSON.stringify(body.config)],
  );
  return json({ id, name: body.name });
}
