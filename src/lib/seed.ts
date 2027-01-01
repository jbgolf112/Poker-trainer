import { sql } from "./db";
import { defaultConfig } from "./poker/engine";

const PLAYERS = [
  { id: "jesse-burrell", slug: "jesse-burrell", name: "Jesse Burrell" },
  { id: "jesse-kertland", slug: "jesse-kertland", name: "Jesse Kertland" },
  { id: "stephanie", slug: "stephanie", name: "Stephanie" },
];

const PRESETS = [
  {
    id: "preset-live-1k-3k",
    name: "Live $1k–$3k MTT",
    config: defaultConfig("live", 28, "mid"),
  },
  {
    id: "preset-online-11-44",
    name: "Online $11–$44 MDA",
    config: defaultConfig("online", 28, "chip_ev", "all", "mid"),
  },
  {
    id: "preset-online-hs",
    name: "Online High-Stakes Reg",
    config: {
      ...defaultConfig("online", 35, "chip_ev"),
      locks: { ...defaultConfig("online", 35, "chip_ev").locks, foldTo3bet: 46, fourBetNonAi: 3.4, threeBet: 8 },
    },
  },
  {
    id: "preset-kertland-live-ft",
    name: "Kertland Live Final Table",
    config: defaultConfig("live", 22, "final_table"),
  },
];

type ExampleHand = {
  id: string;
  player_id: string;
  format: string;
  icm_stage: string;
  stack_bb: number;
  hero_seat: string;
  hero_cards: string;
  villain_seat: string;
  villain_arch: string;
  open_size: string;
  street_log: string;
  result: string;
  mental_state: string;
  spot_type: string;
  hero_action: string;
  recommended_action: string;
  gto_action: string;
  ev_loss_bb: number;
};

const EXAMPLES: ExampleHand[] = [
  {
    id: "ex-jb-1",
    player_id: "jesse-burrell",
    format: "online",
    icm_stage: "chip_ev",
    stack_bb: 28,
    hero_seat: "BTN",
    hero_cards: "A5s",
    villain_seat: "CO",
    villain_arch: "Online MDA (10.3M)",
    open_size: "2.2x",
    street_log: "CO opens, BTN folds A5s",
    result: "fold",
    mental_state: "A-Game",
    spot_type: "facing_rfi",
    hero_action: "fold",
    recommended_action: "3bet",
    gto_action: "fold",
    ev_loss_bb: 0.42,
  },
  {
    id: "ex-jb-2",
    player_id: "jesse-burrell",
    format: "online",
    icm_stage: "mid",
    stack_bb: 22,
    hero_seat: "BB",
    hero_cards: "K9s",
    villain_seat: "SB",
    villain_arch: "Online MDA (10.3M)",
    open_size: "Limp",
    street_log: "SB limps, BB checks K9s",
    result: "check",
    mental_state: "Tired",
    spot_type: "bb_iso",
    hero_action: "check",
    recommended_action: "iso",
    gto_action: "iso",
    ev_loss_bb: 0.31,
  },
  {
    id: "ex-jk-1",
    player_id: "jesse-kertland",
    format: "live",
    icm_stage: "final_table",
    stack_bb: 24,
    hero_seat: "CO",
    hero_cards: "AJo",
    villain_seat: "HJ",
    villain_arch: "Old Tight Reg",
    open_size: "3x",
    street_log: "HJ opens 3x, CO flats AJo, flop K72r",
    result: "lost",
    mental_state: "A-Game",
    spot_type: "facing_rfi",
    hero_action: "call",
    recommended_action: "fold",
    gto_action: "call",
    ev_loss_bb: 0.55,
  },
  {
    id: "ex-jk-2",
    player_id: "jesse-kertland",
    format: "live",
    icm_stage: "bubble",
    stack_bb: 18,
    hero_seat: "BTN",
    hero_cards: "77",
    villain_seat: "BB",
    villain_arch: "Live Rec",
    open_size: "3x",
    street_log: "BTN opens 3x 77, BB shoves, hero calls",
    result: "lost",
    mental_state: "Tilted",
    spot_type: "facing_3bet",
    hero_action: "call",
    recommended_action: "fold",
    gto_action: "call",
    ev_loss_bb: 0.8,
  },
  {
    id: "ex-st-1",
    player_id: "stephanie",
    format: "online",
    icm_stage: "chip_ev",
    stack_bb: 32,
    hero_seat: "CO",
    hero_cards: "KQo",
    villain_seat: "BTN",
    villain_arch: "Online MDA (10.3M)",
    open_size: "2.2x",
    street_log: "CO opens KQo, BTN 3-bets, hero folds",
    result: "fold",
    mental_state: "Bored",
    spot_type: "facing_3bet",
    hero_action: "fold",
    recommended_action: "call",
    gto_action: "fold",
    ev_loss_bb: 0.27,
  },
  {
    id: "ex-st-2",
    player_id: "stephanie",
    format: "live",
    icm_stage: "mid",
    stack_bb: 40,
    hero_seat: "BB",
    hero_cards: "QTs",
    villain_seat: "BTN",
    villain_arch: "LAG",
    open_size: "4x",
    street_log: "BTN opens 4x, BB folds QTs",
    result: "fold",
    mental_state: "A-Game",
    spot_type: "facing_rfi",
    hero_action: "fold",
    recommended_action: "call",
    gto_action: "fold",
    ev_loss_bb: 0.22,
  },
];

const SPOT_KEYS = [
  "rfi|BTN|28|online",
  "facing_rfi|BB|22|online",
  "facing_3bet|CO|32|online",
  "bb_iso|BB|25|online",
  "sb_bb|SB|30|live",
  "cbet|BTN|28|online",
  "facing_rfi|CO|24|live",
  "facing_3bet|BTN|18|live",
];

let seeded = false;
const scoped = new Set<string>();

export async function ensureSeeded() {
  if (seeded) return;
  for (const p of PRESETS) {
    await sql(
      `insert into presets (id, name, owner_player_id, owner_sub, config_json, is_builtin)
       values ($1,$2,null,null,$3,true) on conflict (id) do nothing`,
      [p.id, p.name, JSON.stringify(p.config)],
    );
  }
  seeded = true;
}

export async function ensureViewerScope(ownerSub: string) {
  await ensureSeeded();
  if (scoped.has(ownerSub)) return;
  for (const p of PLAYERS) {
    const playerId = `${ownerSub}:${p.slug}`;
    await sql(
      `insert into players (id, slug, name, owner_sub) values ($1,$2,$3,$4)
       on conflict (id) do nothing`,
      [playerId, p.slug, p.name, ownerSub],
    );
  }
  await sql(
    `insert into app_state (key, value) values ($1, $2)
     on conflict (key) do nothing`,
    [`active_player:${ownerSub}`, `${ownerSub}:jesse-burrell`],
  );
  for (const h of EXAMPLES) {
    const playerId = `${ownerSub}:${h.player_id}`;
    await sql(
      `insert into hands (
        id, player_id, source, is_example, room, format, icm_stage, stack_bb, hero_seat, hero_cards,
        villain_seat, villain_arch, open_size, street_log, result, mental_state, spot_type, hero_action,
        recommended_action, gto_action, ev_loss_bb, grade_json, raw_text
      ) values ($1,$2,'example',true,'EXAMPLE',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
      on conflict (id) do nothing`,
      [
        `${ownerSub}:${h.id}`,
        playerId,
        h.format,
        h.icm_stage,
        h.stack_bb,
        h.hero_seat,
        h.hero_cards,
        h.villain_seat,
        h.villain_arch,
        h.open_size,
        h.street_log,
        h.result,
        h.mental_state,
        h.spot_type,
        h.hero_action,
        h.recommended_action,
        h.gto_action,
        h.ev_loss_bb,
        JSON.stringify({ example: true, note: "Starter example — replace with real hands" }),
        "EXAMPLE starter hand. Upload or log real hands to replace this leak picture.",
      ],
    );
  }
  for (const player of PLAYERS) {
    const playerId = `${ownerSub}:${player.slug}`;
    for (const spot of SPOT_KEYS) {
      const id = `${playerId}:${spot}`;
      await sql(
        `insert into leitner_cards (id, player_id, spot_key, box, due_at, mistakes)
         values ($1,$2,$3,1,now(),0) on conflict (player_id, spot_key) do nothing`,
        [id, playerId, spot],
      );
    }
  }
  scoped.add(ownerSub);
}

export { PLAYERS };
