import { json } from "./auth";
import { sql } from "./db";
import { ensureViewerScope, PLAYERS } from "./seed";
import { getActivePlayerId, SHARED_OWNER } from "./session";

export type Viewer = { sub: string };

const WRITE_LIMITS: Record<string, { limit: number; windowMs: number }> = {
  upload: { limit: 8, windowMs: 60_000 },
  live: { limit: 30, windowMs: 60_000 },
  drills: { limit: 60, windowMs: 60_000 },
  presets: { limit: 10, windowMs: 60_000 },
  session: { limit: 40, windowMs: 60_000 },
  login: { limit: 8, windowMs: 15 * 60_000 },
};

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "anon";
}

export async function enforceWriteLimit(request: Request, kind: keyof typeof WRITE_LIMITS): Promise<Response | null> {
  const spec = WRITE_LIMITS[kind];
  const key = `${kind}:${clientKey(request)}`;
  const since = new Date(Date.now() - spec.windowMs).toISOString();
  await sql("delete from rate_limit_hits where hit_at < $1", [new Date(Date.now() - 10 * 60_000).toISOString()]);
  const rows = await sql<{ n: string }>(
    "select count(*)::text as n from rate_limit_hits where key = $1 and hit_at >= $2",
    [key, since],
  );
  if (Number(rows[0]?.n ?? 0) >= spec.limit) {
    return json({ error: "too many requests, try again shortly" }, 429);
  }
  await sql("insert into rate_limit_hits (key) values ($1)", [key]);
  return null;
}

export function ownerKey(identity?: Viewer): string {
  void identity;
  return SHARED_OWNER;
}

export { SHARED_OWNER };

export function scopedPlayerId(ownerSub: string, slug: string): string {
  return `${ownerSub}:${slug}`;
}

export async function listOwnedPlayers(identity: Viewer) {
  const owner = ownerKey(identity);
  await ensureViewerScope(owner);
  return sql<{ id: string; slug: string; name: string }>(
    "select id, slug, name from players where owner_sub = $1 order by name",
    [owner],
  );
}

export async function resolveOwnedPlayerId(identity: Viewer, requested?: string | null): Promise<string | Response> {
  const owner = ownerKey(identity);
  await ensureViewerScope(owner);
  const wanted = (requested ?? "").trim() || (await getActivePlayerId());
  const rows = await sql<{ id: string }>(
    "select id from players where owner_sub = $1 and (id = $2 or slug = $2) limit 1",
    [owner, wanted],
  );
  if (!rows[0]) return json({ error: "unknown player" }, 403);
  return rows[0].id;
}

export { PLAYERS };
