import { lookup, postflop, stackBucket, type MdaCell } from "./mda";
import { multistreetNode, type MultiStreetNode } from "./multistreet";

export type MultiStreetPool = {
  missing: boolean;
  note: string;
  n: number | null;
  pct: Record<string, number>;
  gto: number | null;
  pool: number | null;
  delta: number | null;
  stat: string | null;
  bucket: string | null;
};

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function gtoAction(node: MultiStreetNode, action: string) {
  return node.freqs[action] ?? 0;
}

function compared(node: MultiStreetNode, cell: MdaCell, poolKey: string, gto: number, stat: string, bucket: string, label: string): MultiStreetPool {
  const pool = cell.pct[poolKey] ?? null;
  return {
    missing: false,
    note: `Online pool habit · 10,288,800 hands · ${label} · pool ${pool != null ? `${pool.toFixed(2)}%` : "n/a"} vs GTO ${gto.toFixed(1)}% · n=${cell.n.toLocaleString()}`,
    n: cell.n,
    pct: cell.pct,
    gto,
    pool,
    delta: pool == null ? null : round1(gto - pool),
    stat,
    bucket,
  };
}

function missing(note: string): MultiStreetPool {
  return { missing: true, note, n: null, pct: {}, gto: null, pool: null, delta: null, stat: null, bucket: null };
}

export function poolForMultistreet(nodeId: string | undefined): MultiStreetPool | null {
  const node = multistreetNode(nodeId);
  if (!node) return null;
  if (node.spotId === "sb_vs_bb_30bb_limp") {
    return missing("No verified pool postflop cell exists for limped pots. Limped, iso, BvB, and 4-bet pots are excluded from the heads-up postflop tables.");
  }

  const bucket = stackBucket(node.stackBb);

  if (node.id.endsWith("_flop_SB_0") && node.spotId === "sb_vs_btn_35bb_3bp") {
    const cell = postflop("3BP", "flop_cbet", bucket, "OOP");
    if (!cell) return missing("No verified 3BP OOP flop c-bet cell at this stack.");
    return compared(node, cell, "cbet", gtoAction(node, "bet_3"), "flop_cbet", bucket, "3BP 35-50bb OOP flop c-bet");
  }
  if (node.id.endsWith("_flop_BTN_1") && node.spotId === "sb_vs_btn_35bb_3bp") {
    const cell = postflop("3BP", "fold_to_flop_cbet", bucket, "IP");
    if (!cell) return missing("No verified 3BP IP fold-to-flop-c-bet cell at this stack.");
    return compared(node, cell, "fold", gtoAction(node, "fold"), "fold_to_flop_cbet", bucket, "3BP 35-50bb IP fold to flop c-bet");
  }
  if (node.id.endsWith("_turn_SB_2") && node.spotId === "sb_vs_btn_35bb_3bp") {
    const cell = postflop("3BP", "turn_barrel", bucket, "OOP");
    if (!cell) return missing("No verified 3BP OOP turn barrel cell at this stack.");
    return compared(node, cell, "barrel", gtoAction(node, "bet_8.9"), "turn_barrel", bucket, "3BP 35-50bb OOP turn barrel");
  }
  if (node.id.endsWith("_turn_BTN_3") && node.spotId === "sb_vs_btn_35bb_3bp") {
    const cell = postflop("3BP", "fold_to_turn_barrel", bucket, "IP");
    if (!cell) return missing("No verified 3BP IP fold-to-turn-barrel cell at this stack.");
    return compared(node, cell, "fold", gtoAction(node, "fold"), "fold_to_turn_barrel", bucket, "3BP 35-50bb IP fold to turn barrel");
  }
  if (node.id.endsWith("_river_SB_4") && node.spotId === "sb_vs_btn_35bb_3bp") {
    const cell = postflop("3BP", "river_triple_barrel", bucket, "OOP");
    if (!cell) return missing("No verified 3BP OOP river triple-barrel cell at this stack.");
    return compared(node, cell, "bet", gtoAction(node, "shove"), "river_triple_barrel", bucket, "3BP 35-50bb OOP river triple barrel");
  }

  if (node.spotId === "btn_vs_bb_50bb_srp" || node.spotId === "co_vs_bb_20bb_srp") {
    if (node.street === "flop" && node.heroPos === "BB" && !node.vs) {
      return missing("No verified pool cell for the OOP first flop action check. The saved heads-up tables start at the preflop aggressor's c-bet.");
    }
    if (node.street === "flop" && (node.heroPos === "BTN" || node.heroPos === "CO")) {
      const cell = postflop("SRP", "flop_cbet", bucket, "IP");
      if (!cell) return missing("No verified SRP IP flop c-bet cell at this stack.");
      const gto = node.spotId === "btn_vs_bb_50bb_srp" ? gtoAction(node, "bet_1.9") : gtoAction(node, "bet_1.1");
      return compared(node, cell, "cbet", gto, "flop_cbet", bucket, `SRP ${bucket} IP flop c-bet`);
    }
    if (node.street === "flop" && node.heroPos === "BB" && node.vs) {
      const fold = postflop("SRP", "fold_to_flop_cbet", bucket, "OOP");
      const xr = lookup("postflop_heads_up", ["SRP", "flop_check_raise", bucket, "defender", "OOP"]);
      if (!fold) return missing("No verified SRP OOP fold-to-flop-c-bet cell at this stack.");
      const pack = compared(node, fold, "fold", gtoAction(node, "fold"), "fold_to_flop_cbet", bucket, `SRP ${bucket} OOP fold to flop c-bet`);
      if (xr && xr.n >= 100) {
        pack.note += ` · OOP check-raise ${xr.pct.xr.toFixed(2)}% vs GTO ${gtoAction(node, node.spotId === "btn_vs_bb_50bb_srp" ? "raise_3.8" : "raise_4").toFixed(1)}% · n=${xr.n.toLocaleString()}`;
        pack.pct = { ...pack.pct, xr: xr.pct.xr, no_xr: xr.pct.no_xr };
      }
      return pack;
    }
    if (node.street === "turn" && node.heroPos === "BB" && !node.vs) {
      return missing("No verified pool cell for the OOP turn check after calling the flop c-bet.");
    }
    if (node.street === "turn" && (node.heroPos === "BTN" || node.heroPos === "CO")) {
      const cell = postflop("SRP", "turn_barrel", bucket, "IP");
      if (!cell) return missing("No verified SRP IP turn barrel cell at this stack.");
      const gto = node.spotId === "btn_vs_bb_50bb_srp" ? gtoAction(node, "bet_10.8") : gtoAction(node, "bet_5.1");
      return compared(node, cell, "barrel", gto, "turn_barrel", bucket, `SRP ${bucket} IP turn barrel`);
    }
    if (node.street === "turn" && node.heroPos === "BB" && node.vs) {
      const cell = postflop("SRP", "fold_to_turn_barrel", bucket, "OOP");
      if (!cell) return missing("No verified SRP OOP fold-to-turn-barrel cell at this stack.");
      return compared(node, cell, "fold", gtoAction(node, "fold"), "fold_to_turn_barrel", bucket, `SRP ${bucket} OOP fold to turn barrel`);
    }
    if (node.street === "river" && node.heroPos === "BB") {
      return missing("No verified pool donk or probe cell for the OOP river lead. Triple-barrel fold stats do not match this node.");
    }
    if (node.street === "river" && (node.heroPos === "BTN" || node.heroPos === "CO")) {
      const cell = postflop("SRP", "river_triple_barrel", bucket, "IP");
      if (!cell) return missing("No verified SRP IP river triple-barrel cell at this stack.");
      return compared(node, cell, "bet", gtoAction(node, "shove"), "river_triple_barrel", bucket, `SRP ${bucket} IP river triple barrel`);
    }
  }

  if (node.line === "3bp" && node.spotId.startsWith("3bp-")) {
    const ip = node.heroPos === node.villainPos ? "IP" : node.facingBetBb || node.vs === "Check" ? "IP" : "OOP";
    const pos = node.vs === "Check" || node.facingBetBb ? "IP" : node.heroPrior === "3bet" && !node.vs ? "OOP" : ip;
    if (!node.vs && node.street === "flop" && node.freqs.check != null && (node.freqs.check ?? 0) >= 50) {
      return missing("No verified pool cell for the OOP first flop check. The heads-up tables start at the preflop aggressor's c-bet.");
    }
    if (node.street === "flop" && !node.facingBetBb && node.vs !== "Check") {
      const cell = postflop("3BP", "flop_cbet", bucket, node.heroPrior === "3bet" ? "OOP" : "IP");
      if (!cell) return missing("No verified 3BP flop c-bet cell at this stack.");
      const bet = Object.keys(node.freqs).find((action) => action.startsWith("bet_")) ?? "check";
      return compared(node, cell, "cbet", gtoAction(node, bet), "flop_cbet", bucket, `3BP ${bucket} flop c-bet`);
    }
    if (node.street === "flop" && node.vs === "Check") {
      const cell = postflop("3BP", "flop_cbet", bucket, "IP");
      if (!cell) return missing("No verified 3BP IP flop c-bet cell at this stack.");
      const bet = Object.keys(node.freqs).find((action) => action.startsWith("bet_")) ?? "check";
      return compared(node, cell, "cbet", gtoAction(node, bet), "flop_cbet", bucket, `3BP ${bucket} IP flop c-bet`);
    }
    if (node.street === "flop" && node.facingBetBb) {
      const cell = postflop("3BP", "fold_to_flop_cbet", bucket, node.heroPrior === "call" ? "OOP" : "IP");
      if (!cell) return missing("No verified 3BP fold-to-flop-c-bet cell at this stack.");
      return compared(node, cell, "fold", gtoAction(node, "fold"), "fold_to_flop_cbet", bucket, `3BP ${bucket} fold to flop c-bet`);
    }
    if (node.street === "turn" && node.vs === "Check") {
      const cell = postflop("3BP", "turn_barrel", bucket, "IP");
      if (!cell) return missing("No verified 3BP IP turn barrel cell at this stack.");
      const bet = Object.keys(node.freqs).find((action) => action.startsWith("bet_")) ?? "check";
      return compared(node, cell, "barrel", gtoAction(node, bet), "turn_barrel", bucket, `3BP ${bucket} IP turn barrel`);
    }
    if (node.street === "turn" && node.facingBetBb) {
      const cell = postflop("3BP", "fold_to_turn_barrel", bucket, "OOP");
      if (!cell) return missing("No verified 3BP fold-to-turn-barrel cell at this stack.");
      return compared(node, cell, "fold", gtoAction(node, "fold"), "fold_to_turn_barrel", bucket, `3BP ${bucket} fold to turn barrel`);
    }
    if (node.street === "river" && node.vs === "Check") {
      const cell = postflop("3BP", "river_triple_barrel", bucket, "IP");
      if (!cell) return missing("No verified 3BP IP river triple-barrel cell at this stack.");
      return compared(node, cell, "bet", gtoAction(node, "shove"), "river_triple_barrel", bucket, `3BP ${bucket} IP river triple barrel`);
    }
    void pos;
    return missing("No matching verified pool cell for this 3-bet pot node.");
  }

  return missing("No matching verified pool cell for this node.");
}

export function poolCite(nodeId: string | undefined): string {
  const pool = poolForMultistreet(nodeId);
  if (!pool) return "";
  if (pool.missing) return pool.note;
  const delta = pool.delta == null ? "" : ` · pool vs GTO delta ${pool.delta > 0 ? "+" : ""}${pool.delta.toFixed(1)}`;
  return `${pool.note}${delta}`;
}
