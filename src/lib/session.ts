import { sql } from "./db";
import { ensureSeeded } from "./seed";

export async function getActivePlayerId(): Promise<string> {
  await ensureSeeded();
  const rows = await sql<{ value: string }>("select value from app_state where key = $1", ["active_player"]);
  return rows[0]?.value ?? "jesse-burrell";
}

export async function setActivePlayerId(id: string) {
  await ensureSeeded();
  await sql(
    `insert into app_state (key, value) values ('active_player', $1)
     on conflict (key) do update set value = excluded.value`,
    [id],
  );
}
