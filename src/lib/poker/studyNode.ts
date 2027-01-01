import { comboCount, HANDS_169, HANDS_BY_STRENGTH } from "./hands";
import { buildVerifiedRange, matchBenchmark, pruneFreqs, pruneMix } from "./gtow";
import {
  bbVsSbLimp,
  facing3bet,
  facingRfi,
  liveLocks,
  onlineLocks,
  postflop,
  rfi,
  sbVsBb,
  stackBucket,
} from "./mda";
import { postflopNode, type PostflopFreqs, type TextureBucket } from "./postflop";
import { multistreetNode, pruneMultiFreqs } from "./multistreet";
import { poolForMultistreet } from "./multistreetPool";
import {
  actionColor,
  actionTitle,
  drillHref,
  sizeHintFrom,
  walkStudyTree,
  type StudyNode,
  type StudyTexture,
  type TreeStep,
} from "./studyTree";
import { markReach, priorReach } from "./reach";
import type { TableKind } from "./table";

export type StudyLocks = {
  bbFoldVsBtn: number;
  foldTo3bet: number;
  ipCbet: number;
  foldToTurnBarrel: number;
};

export type StudyAction = {
  id: string;
  label: string;
  freq: number | null;
  rawFreq: number | null;
  color: string;
};

export type StudyColumn = {
  key: string;
  seat: string;
  street: "preflop" | "flop" | "turn" | "river";
  label: string;
  lockedAction: string | null;
  current: boolean;
  actions: StudyAction[];
  source: string;
  n: number | null;
  note: string;
  node: StudyNode;
};

export type StudyMatrixCell = {
  hand: string;
  primary: string;
  mix: Record<string, number>;
  rawMix: Record<string, number>;
  prunedMix: Record<string, number>;
  gto: string;
  exploit: string;
  shifted: boolean;
  reach?: number;
  outOfRange?: boolean;
};

type FreqPack = {
  freqs: Record<string, number>;
  raw: Record<string, number>;
  source: string;
  n: number | null;
  note: string;
  sizes: string;
};

const TEXTURE_BUCKET: Record<Exclude<StudyTexture, "all">, TextureBucket> = {
  a_high: "High A",
  k_high: "High K",
  paired: "Paired",
  monotone: "Monotone",
  connected: "Connected",
  low: "High 8",
};

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function pruneMap(freqs: Record<string, number>, prune: boolean) {
  return prune ? pruneFreqs(freqs) : { ...freqs };
}

function mdaActions(pct: Record<string, number>, spotType: StudyNode["spotType"]) {
  const out: Record<string, number> = {};
  if (spotType === "rfi" || spotType === "sb_bb") {
    out.fold = pct.fold ?? 0;
    out.limp = pct.limp ?? 0;
    out.raise = pct.raise ?? 0;
    out.shove = pct.shove ?? 0;
  } else if (spotType === "facing_rfi") {
    out.fold = pct.fold ?? 0;
    out.call = pct.call ?? 0;
    out["3bet"] = pct["3bet"] ?? 0;
    out.shove = pct["3bet_shove"] ?? pct.shove ?? 0;
  } else if (spotType === "facing_3bet") {
    out.fold = pct.fold ?? 0;
    out.call = pct.call ?? 0;
    out["4bet"] = pct["4bet"] ?? 0;
    out.shove = pct["4bet_shove"] ?? pct.shove ?? 0;
  } else if (spotType === "bb_iso") {
    out.check = pct.check ?? 0;
    out.raise = pct.iso_raise ?? pct.raise ?? 0;
    out.shove = pct.shove ?? 0;
  }
  return out;
}

function lookupMda(node: StudyNode, stackBb: number) {
  const bucket = stackBucket(stackBb);
  if (node.spotType === "rfi") return rfi(bucket, node.heroPos);
  if (node.spotType === "sb_bb") return sbVsBb(bucket);
  if (node.spotType === "bb_iso") return bbVsSbLimp(bucket);
  if (node.spotType === "facing_rfi") return facingRfi(bucket, node.heroPos, node.villainPos);
  if (node.spotType === "facing_3bet") return facing3bet(bucket, node.heroPos, node.villainPos);
  return null;
}

function textureFreqs(nodeId: string, texture: StudyTexture, prune: boolean): FreqPack | null {
  const node = postflopNode(nodeId);
  if (!node) return null;
  let raw: PostflopFreqs = node.overall;
  let bucketLabel = "All Flops";
  if (texture !== "all") {
    const bucket = TEXTURE_BUCKET[texture];
    const picked = node.buckets[bucket];
    if (picked && Object.values(picked).some((v) => v > 0)) {
      raw = picked;
      bucketLabel = texture === "low" ? "Low · High 8" : bucket;
    } else {
      bucketLabel = "All Flops · texture bucket unavailable";
    }
  }
  return {
    raw: { ...raw },
    freqs: pruneMap(raw, prune),
    source: "GTO Wizard 1,755-flop report",
    n: 1755,
    note: `${node.label} · ${bucketLabel}`,
    sizes: "",
  };
}

function flopCheckFreqs(line: "3bp" | "srp", prune: boolean): FreqPack {
  const check = line === "3bp" ? 99.3 : 98.5;
  const raw = { check, bet: round1(100 - check) };
  return {
    raw,
    freqs: pruneMap(raw, prune),
    source: "GTO Wizard 1,755-flop report",
    n: 1755,
    note: line === "3bp" ? "CO checks 99.3% as the first flop action" : "BB checks 98.5% as the first flop action",
    sizes: "",
  };
}

export function resolveNodeFreqs(
  node: StudyNode,
  stackBb: number,
  icm: string,
  table: TableKind,
  prune: boolean,
  texture: StudyTexture,
  flopLine: "3bp" | "srp" | null,
): FreqPack {
  if (node.spotType === "flop_check" && flopLine) return flopCheckFreqs(flopLine, prune);
  const multi = multistreetNode(node.nodeId);
  if (multi) {
    const pool = poolForMultistreet(multi.id);
    const exampleNote = multi.exampleHands?.length
      ? ` Range-level baseline. Per-combo mixes exist only for ${multi.exampleHands.map((row) => row.hand).join(", ")}.`
      : " Range-level baseline. No per-hand solver mixes are saved for this node.";
    return {
      raw: { ...multi.freqs },
      freqs: prune ? pruneMultiFreqs(multi.freqs) : { ...multi.freqs },
      source: "GTO Wizard Study",
      n: pool?.n ?? null,
      note: `${multi.label}.${exampleNote}${multi.ev != null ? ` Node EV ${multi.ev}.` : ""} ${pool?.note ?? ""}`.trim(),
      sizes: "",
    };
  }
  if (node.nodeId) {
    const post = textureFreqs(node.nodeId, texture, prune);
    if (post) return post;
  }

  const icmStage = icm === "final_table" || icm === "bubble" ? icm : "chip_ev";
  const bench = matchBenchmark({
    spotType: node.spotType === "bb_iso" ? "facing_rfi" : node.spotType,
    heroPos: node.heroPos,
    villainPos: node.villainPos,
    stackBb,
    icmStage,
  });
  const gtoOk = bench && (node.spotType !== "bb_iso" || bench.spotType === "facing_rfi" && node.heroPos === "BB");
  const verified = node.spotType === "bb_iso" ? null : bench;

  if (table === "gto" && verified) {
    const raw = { ...verified.freqs } as Record<string, number>;
    if (raw.fold == null) {
      const sum = Object.values(raw).reduce((a, v) => a + (v ?? 0), 0);
      if (sum < 99.5) raw.fold = round1(100 - sum);
    }
    return {
      raw,
      freqs: pruneMap(raw, prune),
      source: "GTO Wizard verified",
      n: 1326,
      note: verified.label,
      sizes: verified.sizes ?? "",
    };
  }

  const cell = lookupMda(node, stackBb);
  if (cell) {
    const raw = mdaActions(cell.pct, node.spotType);
    return {
      raw,
      freqs: pruneMap(raw, prune),
      source: table === "live_rec" || table === "live_hl" ? "2026 Online Pool · Live uses labeled heuristic" : "2026 Online Pool",
      n: cell.n,
      note:
        table === "gto"
          ? "No verified GTO frequency for this seat. Showing the 2026 pool cell."
          : table === "live_hl"
            ? "Live High-Limit Crushers is a labeled heuristic profile. There is no separate high-limit MDA sample. Column frequencies are the verified 2026 pool cell."
            : table === "live_rec"
              ? "Live Low-Mid is a labeled heuristic profile. Column frequencies are the verified 2026 pool cell."
              : `2026 pool ${stackBucket(stackBb)}`,
      sizes: "",
    };
  }

  if (verified && gtoOk) {
    const raw = { ...verified.freqs } as Record<string, number>;
    return {
      raw,
      freqs: pruneMap(raw, prune),
      source: "GTO Wizard verified",
      n: 1326,
      note: verified.label,
      sizes: verified.sizes ?? "",
    };
  }

  return {
    raw: {},
    freqs: {},
    source: "No verified frequency",
    n: null,
    note: "This seat and line have no verified GTO Wizard or 2026 pool frequency.",
    sizes: "",
  };
}

function primaryOf(mix: Record<string, number>) {
  let best = "fold";
  let value = -1;
  for (const [action, freq] of Object.entries(mix)) {
    if (freq > value) {
      best = action;
      value = freq;
    }
  }
  return best;
}

function rangeFromFreqs(freqs: Record<string, number>, prune: boolean) {
  const total = 1326;
  const order = Object.entries(freqs)
    .filter(([action, value]) => action !== "fold" && action !== "check" && value > 0)
    .sort((a, b) => b[1] - a[1]);
  const passive = freqs.check != null && freqs.fold == null ? "check" : "fold";
  const targets = order.map(([action, pct]) => ({ action, combos: (pct / 100) * total }));
  const range: Record<string, Record<string, number>> = {};
  for (const hand of HANDS_169) range[hand] = { [passive]: 1 };
  let actionIdx = 0;
  let remaining = targets[0]?.combos ?? 0;
  for (const hand of HANDS_BY_STRENGTH) {
    const combos = comboCount(hand);
    const mix: Record<string, number> = {};
    let left = combos;
    while (left > 1e-9 && actionIdx < targets.length) {
      if (remaining <= 1e-9) {
        actionIdx += 1;
        remaining = targets[actionIdx]?.combos ?? 0;
        continue;
      }
      const take = Math.min(left, remaining);
      const action = targets[actionIdx].action;
      mix[action] = (mix[action] ?? 0) + take / combos;
      left -= take;
      remaining -= take;
    }
    if (left > 1e-9) mix[passive] = (mix[passive] ?? 0) + left / combos;
    range[hand] = prune ? (pruneMix(mix) as Record<string, number>) : mix;
  }
  return range;
}

function cellsFromRange(range: Record<string, Record<string, number>>, prune: boolean): StudyMatrixCell[] {
  return HANDS_169.map((hand) => {
    const rawMix = range[hand] ?? { fold: 1 };
    const prunedMix = pruneMix(rawMix) as Record<string, number>;
    const mix = prune ? prunedMix : rawMix;
    const primary = primaryOf(mix);
    return { hand, primary, mix, rawMix, prunedMix, gto: primary, exploit: primary, shifted: false };
  });
}

function verifiedRange(node: StudyNode, stackBb: number, icm: string, prune: boolean) {
  if (node.spotType === "bb_iso" || node.spotType === "flop_check" || node.nodeId) return null;
  const icmStage = icm === "final_table" || icm === "bubble" ? icm : "chip_ev";
  const bench = matchBenchmark({
    spotType: node.spotType,
    heroPos: node.heroPos,
    villainPos: node.villainPos,
    stackBb,
    icmStage,
  });
  if (!bench) return null;
  const built = buildVerifiedRange(bench);
  const range: Record<string, Record<string, number>> = {};
  for (const hand of HANDS_169) {
    const mix = built[hand] ?? { fold: 1 };
    range[hand] = prune ? (pruneMix(mix) as Record<string, number>) : { ...mix };
  }
  return range;
}

function rangeLevelMatrix(freqs: Record<string, number>, prune: boolean): StudyMatrixCell[] {
  const mix = prune ? pruneMultiFreqs(freqs) : { ...freqs };
  const asMix: Record<string, number> = {};
  for (const [action, pct] of Object.entries(mix)) asMix[action] = pct / 100;
  const primary = primaryOf(asMix);
  return HANDS_169.map((hand) => ({
    hand,
    primary,
    mix: { ...asMix },
    rawMix: Object.fromEntries(Object.entries(freqs).map(([action, pct]) => [action, pct / 100])),
    prunedMix: Object.fromEntries(Object.entries(pruneMultiFreqs(freqs)).map(([action, pct]) => [action, pct / 100])),
    gto: primary,
    exploit: primary,
    shifted: false,
  }));
}

export function baselineMatrix(node: StudyNode, stackBb: number, icm: string, prune: boolean, freqs: Record<string, number>) {
  if (multistreetNode(node.nodeId)) return rangeLevelMatrix(freqs, prune);
  const verified = verifiedRange(node, stackBb, icm, prune);
  if (verified) return cellsFromRange(verified, prune);
  if (Object.keys(freqs).length) return cellsFromRange(rangeFromFreqs(freqs, prune), prune);
  return cellsFromRange(rangeFromFreqs({ fold: 100 }, prune), prune);
}

function comboFreq(cells: StudyMatrixCell[], actions: string[]) {
  let hit = 0;
  for (const cell of cells) {
    const n = comboCount(cell.hand);
    for (const action of actions) hit += (cell.mix[action] ?? 0) * n;
  }
  return (hit / 1326) * 100;
}

function aggressiveActions(node: StudyNode) {
  if (node.spotType === "rfi" || node.spotType === "sb_bb") return ["raise", "shove"];
  if (node.spotType === "facing_rfi") return ["3bet", "shove"];
  if (node.spotType === "facing_3bet") return ["4bet", "shove"];
  if (node.spotType === "cbet") return node.legalActions.filter((a) => a !== "check");
  if (node.spotType === "vs_cbet") return node.legalActions.filter((a) => a.startsWith("raise") || a === "shove");
  if (node.spotType === "bb_iso") return ["raise", "shove"];
  return ["raise", "shove"];
}

function passiveAction(node: StudyNode) {
  if (node.spotType === "cbet" || node.spotType === "flop_check" || node.spotType === "bb_iso") return "check";
  if (node.spotType === "vs_cbet" || node.spotType === "facing_rfi" || node.spotType === "facing_3bet") return "call";
  return "fold";
}

export function shiftMatrix(cells: StudyMatrixCell[], node: StudyNode, deltaPct: number, prune: boolean): StudyMatrixCell[] {
  if (Math.abs(deltaPct) < 0.05) return cells;
  const aggro = aggressiveActions(node);
  const passive = passiveAction(node);
  const next = cells.map((cell) => ({ ...cell, mix: { ...cell.mix }, rawMix: { ...cell.rawMix }, prunedMix: { ...cell.prunedMix } }));
  let remaining = (Math.abs(deltaPct) / 100) * 1326;
  const widen = deltaPct > 0;
  const ranked = [...HANDS_BY_STRENGTH];
  const order = widen ? ranked : [...ranked].reverse();
  for (const hand of order) {
    if (remaining <= 1e-6) break;
    const cell = next.find((c) => c.hand === hand);
    if (!cell) continue;
    const n = comboCount(hand);
    if (widen) {
      const passiveFreq = cell.mix[passive] ?? cell.mix.fold ?? 0;
      if (passiveFreq <= 0.02) continue;
      const take = Math.min(passiveFreq, remaining / n);
      cell.mix[passive] = Math.max(0, (cell.mix[passive] ?? 0) - take);
      if (passive !== "fold" && cell.mix.fold) cell.mix.fold = Math.max(0, cell.mix.fold - take);
      const target = aggro[0] ?? "raise";
      cell.mix[target] = (cell.mix[target] ?? 0) + take;
      remaining -= take * n;
    } else {
      const aggroFreq = aggro.reduce((sum, action) => sum + (cell.mix[action] ?? 0), 0);
      if (aggroFreq <= 0.02) continue;
      const take = Math.min(aggroFreq, remaining / n);
      let left = take;
      for (const action of aggro) {
        const have = cell.mix[action] ?? 0;
        const used = Math.min(have, left);
        cell.mix[action] = have - used;
        left -= used;
      }
      cell.mix[passive] = (cell.mix[passive] ?? 0) + take;
      remaining -= take * n;
    }
    if (prune) cell.mix = pruneMix(cell.mix) as Record<string, number>;
    cell.prunedMix = pruneMix(cell.mix) as Record<string, number>;
    cell.rawMix = { ...cell.mix };
    cell.primary = primaryOf(cell.mix);
    cell.exploit = cell.primary;
    cell.shifted = cell.primary !== cell.gto;
  }
  return next;
}

export function sliderBaselines(stackBb: number, icm: string) {
  const bucket = stackBucket(stackBb);
  const poolLocks = onlineLocks(stackBb);
  const bb = facingRfi(bucket, "BB", "BTN");
  const co = facing3bet(bucket, "CO", "BTN");
  const cbet = postflop("SRP", "flop_cbet", bucket, "IP") ?? postflop("SRP", "flop_cbet", "15-40bb", "IP");
  const barrel = postflop("SRP", "fold_to_turn_barrel", bucket, "ALL") ?? postflop("SRP", "fold_to_turn_barrel", bucket, "OOP");
  const xr = postflop("SRP", "flop_check_raise", bucket, "OOP");
  const icmStage = icm === "final_table" || icm === "bubble" ? icm : "chip_ev";
  const gtoBb = matchBenchmark({ spotType: "facing_rfi", heroPos: "BB", villainPos: "BTN", stackBb, icmStage });
  const gtoCo = matchBenchmark({ spotType: "facing_3bet", heroPos: "CO", villainPos: "BTN", stackBb, icmStage });
  const btn3bp = postflopNode("3bp_btn_cbet");
  const btnSrp = postflopNode("srp_btn_cbet");
  const gtoCbet3bp = btn3bp ? round1(100 - (btn3bp.overall.check ?? 0)) : null;
  const gtoCbetSrp = btnSrp ? round1(100 - (btnSrp.overall.check ?? 0)) : null;
  return {
    pool: {
      bbFoldVsBtn: bb?.pct.fold ?? poolLocks.bbFoldVsBtn,
      foldTo3bet: co?.pct.fold ?? poolLocks.foldTo3bet,
      ipCbet: cbet?.pct.cbet ?? poolLocks.ipCbet,
      foldToTurnBarrel: barrel?.pct.fold ?? 43.47,
      nBbFold: bb?.n ?? poolLocks.nBbFold,
      nFoldTo3bet: co?.n ?? poolLocks.nFoldTo3bet,
      nIpCbet: cbet?.n ?? poolLocks.nIpCbet,
      nTurnBarrel: barrel?.n ?? 0,
      checkRaise: xr?.pct.xr ?? null,
    },
    gto: {
      bbFoldVsBtn: gtoBb?.freqs.fold ?? null,
      foldTo3bet: gtoCo?.freqs.fold ?? null,
      ipCbet: Math.abs(stackBb - 30) < 0.6 && icmStage === "chip_ev" ? gtoCbetSrp : null,
      ipCbet3bp: Math.abs(stackBb - 30) < 0.6 && icmStage === "chip_ev" ? gtoCbet3bp : null,
      foldToTurnBarrel: null as number | null,
    },
    live: liveLocks(),
  };
}

function deltaForNode(node: StudyNode, locks: StudyLocks, base: StudyLocks) {
  if (node.spotType === "rfi" || node.spotType === "sb_bb") return (locks.bbFoldVsBtn - base.bbFoldVsBtn) * 0.35;
  if (node.spotType === "facing_rfi") return (locks.foldTo3bet - base.foldTo3bet) * 0.28;
  if (node.spotType === "facing_3bet") return (locks.foldTo3bet - base.foldTo3bet) * 0.12;
  if (node.spotType === "cbet" || node.spotType === "flop_check") return (locks.foldToTurnBarrel - base.foldToTurnBarrel) * 0.4 + (locks.ipCbet - base.ipCbet) * 0.15;
  if (node.spotType === "vs_cbet") return (locks.ipCbet - base.ipCbet) * 0.22 + (locks.foldToTurnBarrel - base.foldToTurnBarrel) * 0.18;
  return 0;
}

function deltaForMulti(node: StudyNode, locks: StudyLocks, base: StudyLocks) {
  const multi = multistreetNode(node.nodeId);
  if (!multi) return 0;
  if (multi.street === "flop" && multi.spotType === "cbet") return (locks.ipCbet - base.ipCbet) * 0.35;
  if (multi.street === "turn" || multi.street === "river") return (locks.foldToTurnBarrel - base.foldToTurnBarrel) * 0.35;
  return (locks.ipCbet - base.ipCbet) * 0.2 + (locks.foldToTurnBarrel - base.foldToTurnBarrel) * 0.2;
}

function deltaLabel(node: StudyNode, delta: number) {
  const sign = delta >= 0 ? "+" : "";
  const amount = `${sign}${delta.toFixed(1)}%`;
  if (node.spotType === "rfi" || node.spotType === "sb_bb") return `${amount} ${delta >= 0 ? "more" : "fewer"} steals`;
  if (node.spotType === "facing_rfi") return `${amount} ${delta >= 0 ? "more" : "fewer"} 3-bets`;
  if (node.spotType === "cbet") return `${amount} ${delta >= 0 ? "more" : "fewer"} c-bets`;
  if (node.spotType === "vs_cbet") return `${amount} ${delta >= 0 ? "more" : "fewer"} check-raises`;
  return `${amount} range shift`;
}

export function buildStudyPayload(input: {
  stackBb: number;
  icm: string;
  table: TableKind;
  prune: boolean;
  history: TreeStep[];
  texture: StudyTexture;
  locks?: StudyLocks | null;
  baselineLocks?: StudyLocks | null;
}) {
  const walked = walkStudyTree(input.history, input.stackBb, input.icm);
  const locked = new Map<string, string>();
  input.history.forEach((step, i) => {
    const node = walked.nodes[i];
    if (node) locked.set(node.key, step.action);
  });

  const columns: StudyColumn[] = walked.nodes.map((node, index) => {
    const pack = resolveNodeFreqs(node, input.stackBb, input.icm, input.table, input.prune, input.texture, walked.flopLine);
    const exact = node.street !== "preflop" ? pack.raw : input.prune ? pack.freqs : pack.raw;
    const actionIds = Object.keys(exact).length
      ? Object.entries(exact)
          .filter(([, freq]) => freq > 0)
          .map(([id]) => id)
      : node.legalActions;
    const actions = actionIds.map((id) => ({
      id,
      label: actionTitle(id, sizeHintFrom(pack.sizes, id)),
      freq: exact[id] ?? null,
      rawFreq: pack.raw[id] ?? null,
      color: actionColor(id),
    }));
    return {
      key: `${node.key}-${index}`,
      seat: node.seat,
      street: node.street,
      label: node.label,
      lockedAction: locked.get(node.key) ?? (input.history[index] && walked.nodes[index] ? input.history[index].action : null),
      current: walked.current?.key === node.key && index === walked.nodes.length - 1,
      actions,
      source: pack.source,
      n: pack.n,
      note: pack.note,
      node,
    };
  });

  const current = walked.current;
  const pack = current
    ? resolveNodeFreqs(current, input.stackBb, input.icm, input.table, input.prune, input.texture, walked.flopLine)
    : null;
  const baselines = sliderBaselines(input.stackBb, input.icm);
  const poolLocks: StudyLocks = {
    bbFoldVsBtn: baselines.pool.bbFoldVsBtn,
    foldTo3bet: baselines.pool.foldTo3bet,
    ipCbet: baselines.pool.ipCbet,
    foldToTurnBarrel: baselines.pool.foldToTurnBarrel,
  };
  const baseLocks = input.baselineLocks ?? poolLocks;
  let matrix = current && pack ? baselineMatrix(current, input.stackBb, input.icm, input.prune, input.prune ? pack.freqs : pack.raw) : [];
  let adjusted = false;
  let delta = 0;
  const locksMoved = Boolean(
    input.locks &&
      (Math.abs(input.locks.bbFoldVsBtn - baseLocks.bbFoldVsBtn) >= 0.05 ||
        Math.abs(input.locks.foldTo3bet - baseLocks.foldTo3bet) >= 0.05 ||
        Math.abs(input.locks.ipCbet - baseLocks.ipCbet) >= 0.05 ||
        Math.abs(input.locks.foldToTurnBarrel - baseLocks.foldToTurnBarrel) >= 0.05),
  );
  if (current && input.locks && locksMoved) {
    delta = multistreetNode(current.nodeId) ? deltaForMulti(current, input.locks, baseLocks) : deltaForNode(current, input.locks, baseLocks);
    if (Math.abs(delta) >= 0.05) matrix = shiftMatrix(matrix, current, delta, input.prune);
    adjusted = true;
  }
  const gtoMatrix = current && pack ? baselineMatrix(current, input.stackBb, input.icm, false, pack.raw) : [];
  matrix = matrix.map((cell, i) => ({
    ...cell,
    gto: gtoMatrix[i]?.primary ?? cell.gto,
    exploit: cell.primary,
    shifted: adjusted && cell.primary !== (gtoMatrix[i]?.primary ?? cell.gto),
  }));
  if (current) {
    matrix = markReach(
      matrix,
      priorReach(
        {
          spotType: current.spotType === "flop_check" ? "cbet" : current.spotType,
          heroPos: current.heroPos,
          villainPos: current.villainPos,
          stackBb: input.stackBb,
          format: "online",
          icmStage: input.icm === "final_table" || input.icm === "bubble" ? input.icm : "chip_ev",
          nodeId: current.nodeId,
          opener: current.opener,
          line: current.line,
          heroPrior: current.heroPrior,
        },
        input.prune,
      ),
    );
  }

  const flips = adjusted
    ? matrix
        .filter((cell, i) => cell.primary !== (gtoMatrix[i]?.primary ?? cell.primary))
        .slice(0, 16)
        .map((cell) => {
          const before = gtoMatrix.find((g) => g.hand === cell.hand)?.primary ?? cell.gto;
          return `${cell.hand} ${actionTitle(before)} → ${actionTitle(cell.primary)}`;
        })
    : [];

  return {
    columns,
    current,
    closed: walked.closed,
    flopLine: walked.flopLine,
    multiStreetId: walked.multiStreetId,
    nodePool: current?.nodeId ? poolForMultistreet(current.nodeId) : null,
    historyLabels: walked.historyLabels,
    source: pack?.source ?? "",
    note: pack?.note ?? "",
    freqs: pack?.freqs ?? {},
    rawFreqs: pack?.raw ?? {},
    matrix,
    baselines,
    adjusted,
    adjustmentLabel: adjusted ? "Interactive Exploit Adjustment" : "",
    rangeDelta:
      current && adjusted
        ? Math.abs(delta) < 0.05
          ? "no frequency change on this node"
          : deltaLabel(current, comboFreq(matrix, aggressiveActions(current)) - comboFreq(gtoMatrix, aggressiveActions(current)))
        : "",
    flips,
    drillHref: current ? drillHref(current, input.stackBb, input.icm, input.table, input.texture) : null,
    playable: Boolean(current && !walked.closed),
  };
}
