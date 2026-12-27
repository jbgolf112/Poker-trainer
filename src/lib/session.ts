import { sql } from "./db";
import { ensureSeeded } from "./seed";

export const SHARED_OWNER = "public";

function activeKey() {
  return `active_player:${SHARED_OWNER}`;
}

export async function getActivePlayerId(): Promise<string> {
  await ensureSeeded();
  const rows = await sql<{ value: string }>("select value from app_state where key = $1", [activeKey()]);
  return rows[0]?.value ?? `${SHARED_OWNER}:jesse-burrell`;
}

export async function setActivePlayerId(id: string) {
  await ensureSeeded();
  await sql(
    `insert into app_state (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    [activeKey(), id],
  );
}
