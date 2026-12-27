import { json } from "./auth";
import { sql } from "./db";
import { ensureViewerScope, PLAYERS } from "./seed";
import { getActivePlayerId, SHARED_OWNER } from "./session";

export type Viewer = { sub: string };

const uploadHits = new Map<string, number[]>();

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

export function allowUpload(ownerSub: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const recent = (uploadHits.get(ownerSub) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    uploadHits.set(ownerSub, recent);
    return false;
  }
  recent.push(now);
  uploadHits.set(ownerSub, recent);
  return true;
}

export { PLAYERS };
