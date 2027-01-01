import { readFileSync } from "node:fs";
import path from "node:path";

export type MdaCell = {
  n: number;
  pct: Record<string, number>;
  counts: Record<string, number>;
};

type Json = Record<string, unknown>;

let cache: Json | null = null;
let postflopCache: Json | null = null;

export function loadMda(): Json {
  if (cache) return cache;
  const file = path.join(process.cwd(), "data", "mda-2026-full-year-stats.json");
  cache = JSON.parse(readFileSync(file, "utf8")) as Json;
  return cache;
}

function loadPostflopMda(): Json {
  if (postflopCache) return postflopCache;
  const file = path.join(process.cwd(), "data", "multistreet-mda-stats.json");
  postflopCache = JSON.parse(readFileSync(file, "utf8")) as Json;
  return postflopCache;
}

export function mdaMeta() {
  const d = loadMda();
  const expanded = loadPostflopMda();
  const dataset = expanded.dataset as Json;
  return {
    schema_version: expanded.schema_version ?? d.schema_version,
    generated_at: expanded.generated_at ?? d.generated_at,
    source: expanded.sources ?? d.source,
    counts: {
      hands_seen_total: dataset.hands_seen_total,
      hands_parsed_total: dataset.hands_parsed_total,
      tournaments_total: dataset.tournaments_total,
      rooms: dataset.rooms,
    },
    definitions: expanded.definitions ?? d.definitions,
  };
}

const STREET_FOR_STAT: Record<string, string> = {
  flop_cbet: "flop",
  fold_to_flop_cbet: "flop",
  flop_check_raise: "flop",
  turn_barrel: "turn",
  fold_to_turn_barrel: "turn",
  turn_delayed_cbet: "turn",
  fold_to_turn_delayed_cbet: "turn",
  river_triple_barrel: "river",
  fold_to_river_triple_barrel: "river",
};

function postflopSlice(room: string, stakes: string): Json | null {
  const pool = loadPostflopMda().pool_postflop as Json;
  if (room !== "all" && stakes !== "all") {
    const byRoom = (pool.by_room_and_stakes_tier as Json)[room] as Json | undefined;
    const cell = byRoom?.[stakes] as Json | undefined;
    if (cell) return cell;
  }
  if (room !== "all") return ((pool.by_room as Json)[room] as Json | undefined) ?? null;
  if (stakes !== "all") return ((pool.by_stakes_tier as Json)[stakes] as Json | undefined) ?? null;
  return pool.overall as Json;
}

function lookupExpandedPostflop(keys: string[], opts: { room?: string; stakes?: string }): MdaCell | null {
  const [pot, stat, stack, ...rest] = keys;
  const street = STREET_FOR_STAT[stat];
  if (!pot || !stat || !stack || !street) return null;
  const root = postflopSlice(opts.room ?? "all", opts.stakes ?? "all");
  if (!root) return null;
  let node: unknown = root;
  for (const key of [pot, street, stat, "by_stack", stack, ...rest]) {
    if (!node || typeof node !== "object") return null;
    node = (node as Json)[key];
  }
  return asCell(node);
}

function sliceObj(room: string, stakes: string): Json {
  const slices = loadMda().slices as Json;
  if (room !== "all" && stakes !== "all") {
    const byRoom = (slices.by_room_and_stakes_tier as Json)[room] as Json | undefined;
    const cell = byRoom?.[stakes] as Json | undefined;
    if (cell) return cell;
  }
  if (room !== "all") {
    const cell = (slices.by_room as Json)[room] as Json | undefined;
    if (cell) return cell;
  }
  if (stakes !== "all") {
    const cell = (slices.by_stakes_tier as Json)[stakes] as Json | undefined;
    if (cell) return cell;
  }
  return slices.overall as Json;
}

function asCell(node: unknown): MdaCell | null {
  if (!node || typeof node !== "object") return null;
  const o = node as Record<string, unknown>;
  if (typeof o.n !== "number") return null;
  const pct = (o.pct && typeof o.pct === "object" ? o.pct : {}) as Record<string, number>;
  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "n" || k === "pct" || k === "sizes") continue;
    if (typeof v === "number") counts[k] = v;
  }
  return { n: o.n, pct, counts };
}

export function stackBucket(bb: number): string {
  if (bb < 12) return "<12bb";
  if (bb < 18) return "12-18bb";
  if (bb < 25) return "18-25bb";
  if (bb < 35) return "25-35bb";
  if (bb < 50) return "35-50bb";
  return "50bb+";
}

export function lookup(
  stat: string,
  keys: string[],
  opts: { room?: string; stakes?: string } = {},
): MdaCell | null {
  const root = sliceObj(opts.room ?? "all", opts.stakes ?? "all");
  let node: unknown = root;
  const pathKeys = stat === "postflop_heads_up" ? keys : [stat, ...keys];
  if (stat === "postflop_heads_up") {
    return lookupExpandedPostflop(keys, opts);
  }
  for (const k of pathKeys) {
    if (!node || typeof node !== "object") return null;
    node = (node as Json)[k];
  }
  return asCell(node);
}

export function rfi(stack: string, pos: string, opts?: { room?: string; stakes?: string }) {
  return lookup("rfi_unopened", [stack, pos], opts);
}

export function facingRfi(stack: string, hero: string, opener: string, opts?: { room?: string; stakes?: string }) {
  return lookup("facing_rfi_no_callers", [stack, hero, opener], opts) ?? lookup("facing_rfi_no_callers", [stack, hero, "ALL"], opts);
}

export function facing3bet(stack: string, opener = "ALL", threeBettor = "ALL", opts?: { room?: string; stakes?: string }) {
  return (
    lookup("opener_facing_3bet_no_callers_after_3bet", [stack, opener, threeBettor], opts) ??
    lookup("opener_facing_3bet_no_callers_after_3bet", [stack, "ALL"], opts)
  );
}

export function sbVsBb(stack: string, opts?: { room?: string; stakes?: string }) {
  return lookup("sb_vs_bb_unopened", [stack], opts);
}

export function bbVsSbLimp(stack: string, opts?: { room?: string; stakes?: string }) {
  return lookup("bb_vs_sb_limp", [stack], opts);
}

export function postflop(
  pot: "SRP" | "3BP",
  streetStat: string,
  stack: string,
  pos: string,
  opts?: { room?: string; stakes?: string },
) {
  return lookup("postflop_heads_up", [pot, streetStat, stack, pos], opts);
}

export function explorerQuery(filters: {
  room?: string;
  stakes?: string;
  stack?: string;
  street?: string;
}) {
  const room = filters.room ?? "all";
  const stakes = filters.stakes ?? "all";
  const stack = filters.stack ?? "15-40bb";
  const street = filters.street ?? "all";
  const opts = { room, stakes };
  const rows: Array<{
    id: string;
    group: string;
    label: string;
    stack: string;
    cell: MdaCell;
    send: Record<string, number | string>;
  }> = [];

  const push = (id: string, group: string, label: string, cell: MdaCell | null, send: Record<string, number | string> = {}) => {
    if (!cell) return;
    rows.push({ id, group, label, stack, cell, send });
  };

  if (street === "all" || street === "preflop") {
    for (const pos of ["UTG", "HJ", "CO", "BTN", "SB"]) {
      push(`rfi-${pos}`, "RFI", `${pos} unopened`, rfi(stack, pos, opts), { spot: "rfi", pos });
    }
    push("sb-bb", "SB vs BB", "SB vs BB unopened", sbVsBb(stack, opts), { spot: "sb_bb" });
    push("bb-limp", "SB vs BB", "BB vs SB limp", bbVsSbLimp(stack, opts), {
      spot: "bb_iso",
      bbIso: bbVsSbLimp(stack, opts)?.pct.iso_raise ?? 25,
      sbLimp: sbVsBb(stack, opts)?.pct.limp ?? 35,
    });
    push("btn-vs-co", "Facing RFI", "BTN vs CO open", facingRfi(stack, "BTN", "CO", opts), { spot: "facing_rfi" });
    push("bb-vs-btn", "Facing RFI", "BB vs BTN open", facingRfi(stack, "BB", "BTN", opts), { spot: "facing_rfi" });
    push("bb-vs-sb", "Facing RFI", "BB vs SB open", facingRfi(stack, "BB", "SB", opts), { spot: "facing_rfi" });
    push("co-any", "Facing RFI", "CO facing any open", facingRfi(stack, "CO", "ALL", opts), { spot: "facing_rfi" });
    const f3 = facing3bet(stack, "ALL", "ALL", opts);
    push("fold-3bet", "Facing 3-Bet", "Opener facing 3-bet", f3, {
      spot: "facing_3bet",
      foldTo3bet: f3?.pct.fold ?? 50,
      fourBet: f3?.pct["4bet"] ?? 2,
    });
  }

  if (street === "all" || street === "flop" || street === "turn" || street === "river") {
    const postStack = stack === "15-40bb" || stack === "<18bb" ? "15-40bb" : stack;
    if (street === "all" || street === "flop") {
      push("srp-ip-cbet", "Flop C-Bet", "SRP IP flop c-bet", postflop("SRP", "flop_cbet", postStack, "IP", opts), {
        spot: "cbet",
        ipCbet: postflop("SRP", "flop_cbet", postStack, "IP", opts)?.pct.cbet ?? 78,
      });
      push("srp-oop-cbet", "Flop C-Bet", "SRP OOP flop c-bet", postflop("SRP", "flop_cbet", postStack, "OOP", opts), { spot: "cbet" });
      push("srp-oop-fold", "Flop C-Bet", "SRP OOP fold to c-bet", postflop("SRP", "fold_to_flop_cbet", postStack, "OOP", opts), {
        spot: "cbet",
        foldToCbet: postflop("SRP", "fold_to_flop_cbet", postStack, "OOP", opts)?.pct.fold ?? 47,
      });
      push("srp-ip-fold", "Flop C-Bet", "SRP IP fold to c-bet", postflop("SRP", "fold_to_flop_cbet", postStack, "IP", opts), { spot: "cbet" });
      const xr = lookup("postflop_heads_up", ["SRP", "flop_check_raise", postStack, "defender", "OOP"], opts);
      push("srp-xr", "Flop C-Bet", "SRP OOP defender check-raise", xr, { spot: "cbet" });
    }
    if (street === "all" || street === "turn") {
      push("srp-barrel", "Turn", "SRP turn barrel", postflop("SRP", "turn_barrel", postStack, "ALL", opts) ?? postflop("SRP", "turn_barrel", postStack, "IP", opts), { spot: "cbet" });
      push("srp-fold-barrel", "Turn", "SRP fold to turn barrel", postflop("SRP", "fold_to_turn_barrel", postStack, "ALL", opts) ?? postflop("SRP", "fold_to_turn_barrel", postStack, "OOP", opts), { spot: "cbet" });
    }
    if (street === "all" || street === "river") {
      push("srp-river", "River", "SRP river triple barrel", postflop("SRP", "river_triple_barrel", postStack, "ALL", opts) ?? postflop("SRP", "river_triple_barrel", postStack, "IP", opts), { spot: "cbet" });
      push("srp-fold-river", "River", "SRP fold to river barrel", postflop("SRP", "fold_to_river_triple_barrel", postStack, "ALL", opts) ?? postflop("SRP", "fold_to_river_triple_barrel", postStack, "OOP", opts), { spot: "cbet" });
    }
  }

  return { meta: mdaMeta(), filters: { room, stakes, stack, street }, rows };
}

export type PoolLocks = {
  foldTo3bet: number;
  fourBetNonAi: number;
  sbLimp: number;
  bbIso: number;
  openSize: number;
  ipCbet: number;
  foldToCbet: number;
  icmPressure: number;
  bbFoldVsBtn: number;
  threeBet: number;
  nFoldTo3bet: number;
  nFourBet: number;
  nSbLimp: number;
  nBbIso: number;
  nIpCbet: number;
  nFoldToCbet: number;
  nBbFold: number;
  source: "mda" | "live_heuristic" | "custom";
};

export function onlineLocks(stackBb: number, room = "all", stakes = "all"): PoolLocks {
  const bucket = stackBb >= 15 && stackBb < 40 ? "15-40bb" : stackBucket(stackBb);
  const opts = { room, stakes };
  const f3 = facing3bet(bucket, "ALL", "ALL", opts) ?? facing3bet("15-40bb");
  const sb = sbVsBb(bucket, opts) ?? sbVsBb("15-40bb");
  const iso = bbVsSbLimp(bucket, opts) ?? bbVsSbLimp("15-40bb");
  const cbet = postflop("SRP", "flop_cbet", bucket === "<12bb" ? "<12bb" : "15-40bb", "IP", opts);
  const foldC = postflop("SRP", "fold_to_flop_cbet", "15-40bb", "OOP", opts);
  const bbBtn = facingRfi(bucket, "BB", "BTN", opts) ?? facingRfi("15-40bb", "BB", "BTN");
  const btn = facingRfi("15-40bb", "BTN", "CO", opts);
  return {
    foldTo3bet: f3?.pct.fold ?? 53.18,
    fourBetNonAi: f3?.pct["4bet"] ?? 1.72,
    sbLimp: sb?.pct.limp ?? 34.38,
    bbIso: iso?.pct.iso_raise ?? 25.36,
    openSize: 2.1,
    ipCbet: cbet?.pct.cbet ?? 77.34,
    foldToCbet: foldC?.pct.fold ?? 46.9,
    icmPressure: 1,
    bbFoldVsBtn: bbBtn?.pct.fold ?? 40.35,
    threeBet: btn?.pct["3bet"] ?? 6.31,
    nFoldTo3bet: f3?.n ?? 607682,
    nFourBet: f3?.n ?? 607682,
    nSbLimp: sb?.n ?? 539283,
    nBbIso: iso?.n ?? 185383,
    nIpCbet: cbet?.n ?? 837331,
    nFoldToCbet: foldC?.n ?? 647277,
    nBbFold: bbBtn?.n ?? 258217,
    source: "mda",
  };
}

/** Live tendencies are a labeled heuristic profile from the product brief, not MDA counts. */
export function liveLocks(): PoolLocks {
  return {
    foldTo3bet: 42,
    fourBetNonAi: 4.5,
    sbLimp: 48,
    bbIso: 18,
    openSize: 3.2,
    ipCbet: 62,
    foldToCbet: 38,
    icmPressure: 1.15,
    bbFoldVsBtn: 48,
    threeBet: 3.2,
    nFoldTo3bet: 0,
    nFourBet: 0,
    nSbLimp: 0,
    nBbIso: 0,
    nIpCbet: 0,
    nFoldToCbet: 0,
    nBbFold: 0,
    source: "live_heuristic",
  };
}
