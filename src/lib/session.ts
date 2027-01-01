import { sql } from "./db";
import { ensureSeeded } from "./seed";

function activeKey(ownerSub: string) {
  return `active_player:${ownerSub}`;
}

export async function getActivePlayerId(ownerSub: string): Promise<string> {
  await ensureSeeded();
  const rows = await sql<{ value: string }>("select value from app_state where key = $1", [activeKey(ownerSub)]);
  return rows[0]?.value ?? `${ownerSub}:jesse-burrell`;
}

export async function setActivePlayerId(ownerSub: string, id: string) {
  await ensureSeeded();
  await sql(
    `insert into app_state (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    [activeKey(ownerSub), id],
  );
}
