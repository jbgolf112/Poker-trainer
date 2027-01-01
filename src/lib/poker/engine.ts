import {
  HANDS_169,
  comboCount,
  handCategory,
  handStrength,
  topHandsByFreq,
  type HandCat,
} from "./hands";
import { defaultStacks, icmRiskPremium } from "./icm";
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
  type PoolLocks,
} from "./mda";
import { buildVerifiedRange, matchBenchmark, pruneMix, type GtowFreq } from "./gtow";
import { freqsForBoard, mixFromFreqs, parseCard, postflopNode, primaryAction, type Card } from "./postflop";
import { exampleMixFor, multistreetNode, pruneMultiFreqs } from "./multistreet";
import { poolCite } from "./multistreetPool";

export type Format = "online" | "live";
export type IcmStage = "chip_ev" | "early" | "mid" | "bubble" | "final_table" | "uneven_ft";
export type SpotType =
  | "rfi"
  | "facing_rfi"
  | "facing_3bet"
  | "sb_bb"
  | "bb_iso"
  | "cbet"
  | "vs_cbet";
export type Action =
  | "fold"
  | "check"
  | "call"
  | "limp"
  | "raise"
  | "3bet"
  | "4bet"
  | "shove"
  | "cbet"
  | "iso"
  | "bet_1.4"
  | "bet_2.2"
  | "bet_3.4"
  | "bet_3.7"
  | "bet_5.4"
  | "bet_6.4"
  | "bet_9"
  | "bet_13.5"
  | "raise_3.5"
  | "raise_5.6"
  | "raise_8.5"
  | "raise_13.6"
  | "bet_3"
  | "bet_8.9"
  | "bet_1.5"
  | "bet_6.6"
  | "bet_1.8"
  | "bet_1.9"
  | "bet_10.8"
  | "bet_6.2"
  | "bet_1.1"
  | "bet_5.1"
  | "raise_8.3"
  | "raise_5"
  | "raise_8.7"
  | "raise_3.8"
  | "raise_23.3"
  | "raise_4";
export type ViewMode = "gto" | "icm" | "exploit" | "diff";

export type Mix = Partial<Record<Action, number>>;

export type StrategyCell = {
  hand: string;
  mix: Mix;
  gtoMix?: Mix;
  icmMix?: Mix;
  primary: Action;
  gto: Action;
  icm: Action;
  exploit: Action;
  shifted: boolean;
  ev: Partial<Record<Action, number>>;
};

export type KillList = {
  removeNonAi4betBluffs: boolean;
  removeLowLimpReraise: boolean;
  removeThinOopRiverXr: boolean;
  simplifyMixed: boolean;
  includeLiveTrees: boolean;
};

export type Archetype =
  | "gto"
  | "online_mda"
  | "live_rec"
  | "nit"
  | "station"
  | "icm_blind"
  | "over_3bettor"
  | "fit_or_fold";

export type NodeLockConfig = {
  format: Format;
  icmStage: IcmStage;
  stackBb: number;
  locks: PoolLocks;
  archetypes: Record<string, Archetype>;
  killList: KillList;
  pruneBelow3?: boolean;
  room?: string;
  stakes?: string;
};

export type SpotSpec = {
  spotType: SpotType;
  heroPos: string;
  villainPos: string;
  heroHand: string;
  stackBb: number;
  format: Format;
  icmStage: IcmStage;
  potBb?: number;
  openSize?: number;
  nodeId?: string;
  opener?: string;
  line?: "3bp" | "srp" | "limp";
  heroPrior?: "none" | "open" | "call" | "3bet" | "4bet" | "limp";
  street?: "preflop" | "flop" | "turn" | "river";
  board?: string[];
  texture?: string;
  heroCardsExact?: string[];
  villainCardsExact?: string[];
};

export const DEFAULT_KILL: KillList = {
  removeNonAi4betBluffs: true,
  removeLowLimpReraise: true,
  removeThinOopRiverXr: true,
  simplifyMixed: true,
  includeLiveTrees: true,
};

export const DEFAULT_ARCHETYPES: Record<string, Archetype> = {
  UTG: "online_mda",
  "UTG+1": "online_mda",
  LJ: "online_mda",
  HJ: "online_mda",
  CO: "online_mda",
  BTN: "online_mda",
  SB: "online_mda",
  BB: "online_mda",
};

const OPEN_FREQ: Record<string, Record<string, number>> = {
  "50bb+": { UTG: 0.16, "UTG+1": 0.18, LJ: 0.21, HJ: 0.25, CO: 0.3, BTN: 0.46, SB: 0.4 },
  "35-50bb": { UTG: 0.15, "UTG+1": 0.17, LJ: 0.2, HJ: 0.24, CO: 0.29, BTN: 0.44, SB: 0.38 },
  "25-35bb": { UTG: 0.14, "UTG+1": 0.16, LJ: 0.19, HJ: 0.23, CO: 0.28, BTN: 0.42, SB: 0.36 },
  "18-25bb": { UTG: 0.13, "UTG+1": 0.15, LJ: 0.18, HJ: 0.22, CO: 0.27, BTN: 0.4, SB: 0.34 },
  "15-40bb": { UTG: 0.145, "UTG+1": 0.165, LJ: 0.195, HJ: 0.235, CO: 0.285, BTN: 0.43, SB: 0.37 },
  "12-18bb": { UTG: 0.12, "UTG+1": 0.14, LJ: 0.16, HJ: 0.2, CO: 0.26, BTN: 0.38, SB: 0.32 },
  "<18bb": { UTG: 0.12, "UTG+1": 0.135, LJ: 0.16, HJ: 0.2, CO: 0.255, BTN: 0.37, SB: 0.33 },
  "<12bb": { UTG: 0.14, "UTG+1": 0.16, LJ: 0.18, HJ: 0.22, CO: 0.28, BTN: 0.4, SB: 0.42 },
};

function bucketFor(bb: number) {
  if (bb >= 15 && bb < 40) return "15-40bb";
  return stackBucket(bb);
}

function mixFromVerified(freq: GtowFreq | undefined): Mix {
  if (!freq) return { fold: 1 };
  const mix: Mix = {};
  for (const [action, value] of Object.entries(freq)) mix[action as Action] = value;
  return mix;
}

function pruneOn(cfg: NodeLockConfig) {
  return cfg.pruneBelow3 !== false;
}

function verifiedFor(spot: SpotSpec, mode: "gto" | "icm" | "exploit", cfg: NodeLockConfig) {
  if (mode === "exploit") return null;
  const icmStage = mode === "gto" ? "chip_ev" : cfg.icmStage;
  const benchmark = matchBenchmark({ ...spot, icmStage });
  if (!benchmark) return null;
  const mix = buildVerifiedRange(benchmark)[spot.heroHand] ?? { fold: 1 };
  return pruneOn(cfg) ? pruneMix(mix) : mix;
}

function primaryOf(mix: Mix): Action {
  let best: Action = "fold";
  let v = -1;
  for (const [a, f] of Object.entries(mix) as [Action, number][]) {
    if ((f ?? 0) > v) {
      v = f ?? 0;
      best = a;
    }
  }
  return best;
}

function normalize(mix: Mix): Mix {
  const entries = Object.entries(mix).filter(([, v]) => (v ?? 0) > 0.001) as [Action, number][];
  const sum = entries.reduce((a, [, v]) => a + v, 0) || 1;
  const out: Mix = {};
  for (const [k, v] of entries) out[k] = v / sum;
  return out;
}

function simplify(mix: Mix, on: boolean): Mix {
  if (!on) return mix;
  const p = primaryOf(mix);
  if ((mix[p] ?? 0) >= 0.85) return { [p]: 1 };
  const cleaned: Mix = {};
  for (const [a, f] of Object.entries(mix) as [Action, number][]) {
    if ((f ?? 0) >= 0.15) cleaned[a] = f;
  }
  return normalize(Object.keys(cleaned).length ? cleaned : { [p]: 1 });
}

function archetypeAdjust(arch: Archetype, locks: PoolLocks): PoolLocks {
  const next = { ...locks };
  switch (arch) {
    case "gto":
      next.foldTo3bet = 38;
      next.fourBetNonAi = 8;
      next.sbLimp = 12;
      next.bbIso = 42;
      next.ipCbet = 70;
      next.foldToCbet = 45;
      next.bbFoldVsBtn = 45;
      next.threeBet = 9;
      break;
    case "live_rec":
      next.foldTo3bet = 40;
      next.fourBetNonAi = 3;
      next.sbLimp = 55;
      next.bbIso = 14;
      next.openSize = 3.5;
      next.ipCbet = 55;
      next.foldToCbet = 34;
      next.threeBet = 2.5;
      break;
    case "nit":
      next.foldTo3bet = 68;
      next.fourBetNonAi = 1.2;
      next.bbFoldVsBtn = 58;
      next.foldToCbet = 58;
      next.threeBet = 3;
      next.icmPressure = Math.max(next.icmPressure, 1.35);
      break;
    case "station":
      next.foldTo3bet = 28;
      next.foldToCbet = 28;
      next.bbFoldVsBtn = 24;
      next.ipCbet = 50;
      break;
    case "icm_blind":
      next.icmPressure = 0.7;
      next.foldTo3bet = Math.max(30, next.foldTo3bet - 8);
      break;
    case "over_3bettor":
      next.threeBet = 14;
      next.foldTo3bet = 36;
      next.fourBetNonAi = 3;
      break;
    case "fit_or_fold":
      next.foldToCbet = 62;
      next.ipCbet = 74;
      break;
    default:
      break;
  }
  return next;
}

export function defaultConfig(format: Format, stackBb: number, icmStage: IcmStage, room = "all", stakes = "all"): NodeLockConfig {
  const locks = format === "live" ? liveLocks() : onlineLocks(stackBb, room, stakes);
  const archetypes = { ...DEFAULT_ARCHETYPES };
  if (format === "live") {
    for (const k of Object.keys(archetypes)) archetypes[k] = "live_rec";
  }
  return {
    format,
    icmStage,
    stackBb,
    locks,
    archetypes,
    killList: { ...DEFAULT_KILL, includeLiveTrees: format === "live" },
    pruneBelow3: true,
    room,
    stakes,
  };
}

function openFreq(pos: string, stackBb: number, format: Format, exploit: boolean, locks: PoolLocks): number {
  const b = bucketFor(stackBb);
  const table = OPEN_FREQ[b] ?? OPEN_FREQ["25-35bb"];
  let f = table[pos] ?? 0.22;
  if (stackBb < 12) f += 0.04;
  if (exploit) {
    if (format === "online") {
      if (pos === "BTN" || pos === "CO" || pos === "SB") f += Math.max(0, (locks.bbFoldVsBtn - 38) / 200);
      if (pos === "BTN") f += 0.06;
    } else {
      if (locks.openSize >= 3) f -= 0.03;
      if (pos === "BTN") f += 0.02;
    }
  }
  return Math.max(0.08, Math.min(0.72, f));
}

function gtoActionFor(
  spot: SpotSpec,
  hand: string,
  mode: "gto" | "icm" | "exploit",
  cfg: NodeLockConfig,
): { mix: Mix; ev: Partial<Record<Action, number>> } {
  const s = handStrength(hand);
  const cat = handCategory(hand);
  const locks = mode === "exploit" ? archetypeAdjust(cfg.archetypes[spot.villainPos] ?? "online_mda", cfg.locks) : cfg.locks;
  const icmOn = mode !== "gto" && cfg.icmStage !== "chip_ev";
  const stacks = defaultStacks(spot.stackBb, cfg.icmStage);
  const premium = icmOn ? icmRiskPremium(stacks, 0, 1, cfg.icmStage, Math.min(spot.stackBb, 12)) * locks.icmPressure : 0;
  const stageBoost = cfg.icmStage === "bubble" ? 0.1 : cfg.icmStage === "final_table" || cfg.icmStage === "uneven_ft" ? 0.08 : cfg.icmStage === "mid" ? 0.04 : 0;
  const tight = premium * 0.55 + (icmOn ? stageBoost : 0);

  const ev: Partial<Record<Action, number>> = {};

  if (spot.spotType === "rfi" || spot.spotType === "sb_bb") {
    const pos = spot.spotType === "sb_bb" ? "SB" : spot.heroPos;
    let freq = openFreq(pos, spot.stackBb, cfg.format, mode === "exploit", locks);
    if (mode === "icm" || icmOn) freq *= 1 - tight;
    const openSet = topHandsByFreq(freq);
    const shoveBand = spot.stackBb <= 14;
    const inRange = openSet.has(hand) || s > 1 - freq;
    if (spot.spotType === "sb_bb" && mode === "exploit" && cfg.format === "online" && locks.sbLimp > 30) {
      if (s > 0.36 && s < 0.64 && cat !== "pairs") {
        ev.limp = 0.09;
        ev.raise = 0.03;
        ev.fold = 0;
        return { mix: simplify({ limp: 0.7, raise: 0.12, fold: 0.18 }, cfg.killList.simplifyMixed), ev };
      }
    }
    if (spot.spotType === "sb_bb" && mode === "gto" && spot.stackBb >= 18 && spot.stackBb <= 40 && s > 0.42 && s < 0.58 && cat !== "pairs") {
      return { mix: simplify({ limp: 0.55, raise: 0.25, fold: 0.2 }, cfg.killList.simplifyMixed && mode !== "gto"), ev: { limp: 0.04, raise: 0.03, fold: 0 } };
    }
    if (spot.spotType === "sb_bb" && mode === "exploit" && cfg.format === "live" && cfg.killList.includeLiveTrees && s > 0.4 && s < 0.62) {
      ev.limp = 0.08;
      ev.raise = 0.05;
      ev.fold = 0;
      return { mix: simplify({ limp: 0.62, raise: 0.18, fold: 0.2 }, cfg.killList.simplifyMixed), ev };
    }
    if (!inRange) {
      ev.fold = 0;
      ev.raise = -0.15 - (0.5 - s);
      ev.shove = -0.4;
      return { mix: { fold: 1 }, ev };
    }
    if (shoveBand && s > 0.62) {
      ev.shove = 0.4 + s;
      ev.raise = 0.2;
      ev.fold = 0;
      return { mix: simplify({ shove: 0.75, raise: 0.25 }, cfg.killList.simplifyMixed), ev };
    }
    if (shoveBand) {
      ev.shove = 0.15 + s * 0.3;
      ev.fold = 0;
      return { mix: { shove: 1 }, ev };
    }
    ev.raise = 0.12 + s * 0.4;
    ev.fold = 0;
    ev.limp = cfg.format === "live" ? 0.02 : -0.08;
    return { mix: { raise: 1 }, ev };
  }

  if (spot.spotType === "bb_iso") {
    const isoTarget = mode === "exploit" ? Math.min(0.62, 0.28 + (locks.sbLimp - 20) / 120) : 0.32;
    const set = topHandsByFreq(isoTarget + (spot.stackBb < 16 ? 0.08 : 0));
    if (set.has(hand) || s > 0.7) {
      if (spot.stackBb < 14 && s > 0.66) return { mix: { shove: 1 }, ev: { shove: 0.5, iso: 0.3, check: 0 } };
      ev.iso = 0.18 + s * 0.3;
      ev.check = 0.02;
      return { mix: { iso: 1 }, ev };
    }
    if (s > 0.48 && mode !== "exploit") return { mix: simplify({ check: 0.7, iso: 0.3 }, cfg.killList.simplifyMixed), ev: { check: 0.04, iso: 0.03 } };
    return { mix: { check: 1 }, ev: { check: 0.03, iso: -0.05, fold: -0.2 } };
  }

  if (spot.spotType === "facing_rfi") {
    const defendBase = spot.heroPos === "BB" ? 0.42 : spot.heroPos === "BTN" ? 0.22 : 0.16;
    let threeBet = spot.heroPos === "BB" ? 0.09 : 0.07;
    let call = defendBase - threeBet;
    if (mode === "exploit") {
      if (cfg.format === "online") {
        threeBet += Math.max(0, (locks.foldTo3bet - 40) / 180);
        threeBet += Math.max(0, (4 - locks.fourBetNonAi) / 80);
        if (spot.heroPos === "BB") call += 0.04;
        if (spot.heroPos === "BB" && spot.villainPos === "BTN") {
          threeBet = Math.max(0.04, threeBet - 0.03);
          call += 0.05;
        }
        if (spot.heroPos === "BTN") threeBet += 0.04;
      } else {
        threeBet = Math.max(0.035, threeBet - 0.03);
        call += 0.02;
      }
      if ((cfg.archetypes[spot.villainPos] ?? "") === "nit") threeBet += 0.04;
      if ((cfg.archetypes[spot.villainPos] ?? "") === "station") {
        threeBet = Math.max(0.04, threeBet - 0.03);
        call += 0.05;
      }
    }
    if (icmOn) {
      call *= 1 - tight * 1.2;
      threeBet *= 1 - tight * 0.6;
    }
    if (spot.stackBb < 16) {
      const shoveSet = topHandsByFreq(threeBet + 0.06);
      if (shoveSet.has(hand) && s > 0.58) return { mix: { shove: 1 }, ev: { shove: 0.35, call: 0.1, fold: 0 } };
    }
    const value3 = topHandsByFreq(threeBet * 0.55);
    const bluff3 = ["A5s", "A4s", "A3s", "A2s", "K9s", "Q9s", "J9s", "T8s", "76s", "65s", "KTo", "QJo"];
    const callSet = topHandsByFreq(call + threeBet);
    const polarBluff = mode === "exploit" && cfg.format === "online" && locks.foldTo3bet >= 48 && locks.fourBetNonAi <= 3;
    if (value3.has(hand) || s > 0.86) {
      ev["3bet"] = 0.4 + s * 0.3;
      ev.call = 0.2;
      ev.fold = 0;
      return { mix: { "3bet": 1 }, ev };
    }
    if ((polarBluff && bluff3.includes(hand)) || (mode !== "exploit" && bluff3.includes(hand) && s > 0.5 && threeBet > 0.08)) {
      if (cfg.killList.removeLowLimpReraise && mode === "exploit" && cfg.format === "live") {
        return { mix: { fold: 1 }, ev: { fold: 0, "3bet": -0.12 } };
      }
      ev["3bet"] = 0.12 + (locks.foldTo3bet - 40) / 100;
      ev.fold = 0;
      return { mix: simplify({ "3bet": 0.7, fold: 0.3 }, cfg.killList.simplifyMixed), ev };
    }
    if (callSet.has(hand) && s > 0.45) {
      ev.call = 0.08 + s * 0.15;
      ev.fold = 0;
      ev["3bet"] = 0.02;
      return { mix: { call: 1 }, ev };
    }
    return { mix: { fold: 1 }, ev: { fold: 0, call: -0.12, "3bet": -0.18 } };
  }

  if (spot.spotType === "facing_3bet") {
    let defend = 0.48;
    let fourBet = 0.08;
    if (mode === "exploit" && cfg.format === "online") {
      defend += 0.04;
      fourBet = 0.06;
    }
    if (icmOn) {
      defend *= 1 - tight;
      fourBet *= 1 - tight * 0.5;
    }
    if (cfg.killList.removeNonAi4betBluffs && spot.stackBb >= 30 && spot.stackBb <= 40) {
      fourBet = Math.min(fourBet, 0.045);
    }
    const fourSet = topHandsByFreq(fourBet);
    const callSet = topHandsByFreq(defend);
    if (s > 0.9 || fourSet.has(hand) && s > 0.82) {
      if (spot.stackBb < 22) return { mix: { shove: 1 }, ev: { shove: 0.6, call: 0.3, fold: 0 } };
      return { mix: { "4bet": 1 }, ev: { "4bet": 0.45, call: 0.25, fold: 0 } };
    }
    if (cfg.killList.removeNonAi4betBluffs && ["A5s", "A4s", "KJs"].includes(hand) && spot.stackBb >= 30) {
      if (callSet.has(hand)) return { mix: { call: 1 }, ev: { call: 0.08, "4bet": -0.05, fold: 0 } };
    }
    if (callSet.has(hand) && s > 0.55) return { mix: { call: 1 }, ev: { call: 0.1 + s * 0.1, fold: 0 } };
    return { mix: { fold: 1 }, ev: { fold: 0, call: -0.14, "4bet": -0.2 } };
  }

  if (spot.spotType === "cbet") {
    let freq = mode === "exploit" ? locks.ipCbet / 100 : 0.7;
    if (mode === "exploit" && locks.foldToCbet < 45) freq -= 0.08;
    if (mode === "exploit" && (cfg.archetypes[spot.villainPos] ?? "") === "fit_or_fold") freq += 0.1;
    if (mode === "exploit" && (cfg.archetypes[spot.villainPos] ?? "") === "station") freq = Math.min(freq, 0.55);
    const set = topHandsByFreq(Math.max(0.35, Math.min(0.9, freq)));
    if (set.has(hand) || s > 0.58) {
      if (mode === "exploit" && locks.foldToCbet < 45 && s < 0.5) {
        return { mix: { check: 1 }, ev: { check: 0.04, cbet: -0.06 } };
      }
      return { mix: { cbet: 1 }, ev: { cbet: 0.12 + s * 0.2, check: 0.02 } };
    }
    return { mix: { check: 1 }, ev: { check: 0.03, cbet: -0.04 } };
  }

  // vs cbet
  let foldFreq = mode === "gto" ? 0.5 : locks.foldToCbet / 100;
  if (mode === "exploit" && cfg.format === "online") foldFreq = Math.min(foldFreq, 0.42);
  if (icmOn) foldFreq += 0.04;
  const continueSet = topHandsByFreq(1 - foldFreq);
  if (cfg.killList.removeThinOopRiverXr && s > 0.5 && s < 0.62 && cat === "other") {
    if (continueSet.has(hand)) return { mix: { call: 1 }, ev: { call: 0.05, raise: -0.04, fold: 0 } };
  }
  if (s > 0.78) return { mix: { raise: 1 }, ev: { raise: 0.3, call: 0.18, fold: 0 } };
  if (mode === "exploit" && cfg.format === "online" && locks.ipCbet >= 75 && s > 0.52 && s < 0.74) {
    return { mix: { raise: 0.55, call: 0.45 }, ev: { raise: 0.16, call: 0.1, fold: 0 } };
  }
  if (continueSet.has(hand) || s > 0.46) return { mix: { call: 1 }, ev: { call: 0.08, fold: 0 } };
  return { mix: { fold: 1 }, ev: { fold: 0, call: -0.1 } };
}

function postflopBoard(spot: Omit<SpotSpec, "heroHand">): Card[] {
  return (spot.board ?? []).map(parseCard).filter((c): c is Card => Boolean(c));
}

function postflopMix(spot: Omit<SpotSpec, "heroHand"> & { heroCardsExact?: string[] }, cfg: NodeLockConfig) {
  const multi = multistreetNode(spot.nodeId);
  if (multi) {
    const example = exampleMixFor(multi, spot.heroCardsExact);
    const raw = example ?? multi.freqs;
    const freqs = pruneOn(cfg) ? pruneMultiFreqs(raw) : { ...raw };
    const mix = mixFromFreqs(freqs) as Mix;
    const primary = primaryAction(freqs) as Action;
    return {
      node: { id: multi.id, label: multi.label, overall: multi.freqs },
      picked: { bucket: example ? "Per-combo example" : "Range-level", freqs, raw },
      mix,
      primary,
      multi,
      example: Boolean(example),
    };
  }
  const node = postflopNode(spot.nodeId);
  if (!node) return null;
  const board = postflopBoard(spot);
  const picked = board.length === 3 ? freqsForBoard(node, board, pruneOn(cfg)) : { bucket: "Overall" as const, freqs: node.overall, raw: node.overall };
  const mix = mixFromFreqs(picked.freqs) as Mix;
  const primary = primaryAction(picked.freqs) as Action;
  return { node, picked, mix, primary, multi: null, example: false };
}

export function buildMatrix(spot: Omit<SpotSpec, "heroHand">, cfg: NodeLockConfig) {
  const post = postflopMix(spot, cfg);
  if (post) {
    return HANDS_169.map((hand) => ({
      hand,
      mix: post.mix,
      gtoMix: post.mix,
      icmMix: post.mix,
      primary: post.primary,
      gto: post.primary,
      icm: post.primary,
      exploit: post.primary,
      shifted: false,
      ev: {} as Partial<Record<Action, number>>,
    }));
  }
  const cells: StrategyCell[] = HANDS_169.map((hand) => {
    const spec = { ...spot, heroHand: hand };
    const gtoVerified = verifiedFor(spec, "gto", cfg);
    const icmVerified = verifiedFor(spec, "icm", cfg);
    const gto = gtoVerified ? { mix: mixFromVerified(gtoVerified), ev: {} } : gtoActionFor(spec, hand, "gto", { ...cfg, icmStage: "chip_ev" });
    const icm = icmVerified ? { mix: mixFromVerified(icmVerified), ev: {} } : gtoActionFor(spec, hand, "icm", cfg);
    const exploit = gtoActionFor(spec, hand, "exploit", cfg);
    const gP = primaryOf(simplify(gto.mix, false));
    const iP = primaryOf(icmVerified ? icm.mix : simplify(icm.mix, cfg.killList.simplifyMixed));
    const eP = primaryOf(simplify(exploit.mix, cfg.killList.simplifyMixed));
    return {
      hand,
      mix: exploit.mix,
      gtoMix: gto.mix,
      icmMix: icm.mix,
      primary: eP,
      gto: gP,
      icm: iP,
      exploit: eP,
      shifted: eP !== gP,
      ev: exploit.ev,
    };
  });
  return cells;
}

export function strategyForView(cells: StrategyCell[], view: ViewMode, baseline: "gto" | "icm" = "gto"): StrategyCell[] {
  return cells.map((c) => {
    const primary = view === "gto" ? c.gto : view === "icm" ? c.icm : c.exploit;
    const base = baseline === "icm" ? c.icm : c.gto;
    const mix = view === "gto" ? c.gtoMix ?? c.mix : c.mix;
    return { ...c, mix, primary, shifted: view === "diff" && c.exploit !== base };
  });
}

function citeOnline(cfg: NodeLockConfig, spot: SpotSpec): string {
  const b = bucketFor(spot.stackBb);
  const opts = { room: cfg.room, stakes: cfg.stakes };
  if (spot.spotType === "facing_rfi" || spot.spotType === "facing_3bet") {
    const f3 = facing3bet(b, "ALL", "ALL", opts);
    if (f3) {
      return `Online ${b} pool folds ${f3.pct.fold.toFixed(1)}% to 3-bets and only 4-bets non-all-in ${f3.pct["4bet"].toFixed(1)}% of the time across n=${f3.n.toLocaleString()} spots.`;
    }
  }
  if (spot.spotType === "sb_bb" || spot.spotType === "bb_iso") {
    const sb = sbVsBb(b, opts);
    const iso = bbVsSbLimp(b, opts);
    if (sb && iso) {
      return `Online ${b} SB limps ${sb.pct.limp.toFixed(1)}% (n=${sb.n.toLocaleString()}) and BB iso-raises ${iso.pct.iso_raise.toFixed(1)}% vs those limps (n=${iso.n.toLocaleString()}).`;
    }
  }
  if (spot.spotType === "rfi") {
    const cell = rfi(b, spot.heroPos, opts);
    const bb = facingRfi(b, "BB", "BTN", opts);
    if (cell && bb) {
      return `Online ${spot.heroPos} RFI raise ${cell.pct.raise.toFixed(1)}% + shove ${cell.pct.shove.toFixed(1)}% (n=${cell.n.toLocaleString()}). BB folds ${bb.pct.fold.toFixed(1)}% vs BTN opens (n=${bb.n.toLocaleString()}).`;
    }
  }
  if (spot.spotType === "cbet" || spot.spotType === "vs_cbet") {
    const postStack = b;
    const cbet = postflop("SRP", "flop_cbet", postStack, "IP", opts);
    const fold = postflop("SRP", "fold_to_flop_cbet", postStack, "OOP", opts);
    if (cbet && fold) {
      return `Online SRP ${postStack} IP c-bet ${cbet.pct.cbet.toFixed(1)}% (n=${cbet.n.toLocaleString()}); OOP defenders fold ${fold.pct.fold.toFixed(1)}% (n=${fold.n.toLocaleString()}).`;
    }
  }
  return "Online pool habit uses the 10,288,800-hand, 12-room 2026 MDA baseline.";
}

export function coachWhy(spot: SpotSpec, heroAction: string, cfg: NodeLockConfig, cell: StrategyCell): string {
  const rec = cell.exploit;
  const gto = cell.gto;
  const benchmark = matchBenchmark(spot) ?? matchBenchmark({ ...spot, icmStage: "chip_ev" });
  const verifiedNote = benchmark
    ? `GTO Wizard Verified ${benchmark.label}: ${Object.entries(benchmark.freqs)
        .map(([action, pct]) => `${action} ${pct}%`)
        .join(", ")}.`
    : "";
  const liveNote =
    cfg.format === "live"
      ? "Live MTT profile (heuristic, not MDA): 3x–4x opens, multi-way limps, and tight 3-betting. Empirical n is shown only on online MDA readouts."
      : citeOnline(cfg, spot);

  if (heroAction === rec) {
    if (rec !== gto) {
      return `${spot.heroHand} ${rec} is the exploit over the GTO baseline ${gto}. ${verifiedNote} ${liveNote} Deviating prints EV because this pool does not punish the extra aggression (or the extra fold) the way a solver opponent would.`;
    }
    return `${spot.heroHand} ${rec} matches both the GTO baseline and the active exploit. ${liveNote}`;
  }
  if (heroAction === gto && rec !== gto) {
    return `GTO wants ${gto} with ${spot.heroHand}, but the active pool makes ${rec} better. ${liveNote} Taking the solver line leaves EV on the table against these frequencies.`;
  }
  return `${spot.heroHand} should ${rec} here (GTO baseline ${gto}). You chose ${heroAction}. ${liveNote}`;
}

export function gradeDecision(
  spot: SpotSpec,
  heroAction: string,
  cfg: NodeLockConfig,
  opts?: { view?: ViewMode; rngRoll?: number | null },
) {
  const post = postflopMix(spot, cfg);
  if (post) {
    const mix = post.mix;
    const recBase = post.primary;
    const rolled =
      opts?.rngRoll != null && Number.isFinite(opts.rngRoll) ? actionFromRollSafe(mix, Number(opts.rngRoll)) : null;
    const rec = (rolled as Action | null) ?? recBase;
    const mixed = Object.values(mix).filter((v) => (v ?? 0) > 0).length > 1;
    const correct = rolled ? heroAction === rec : heroAction === recBase || (mix[heroAction as Action] ?? 0) >= 0.35;
    const freqLine = Object.entries(post.picked.freqs)
      .filter(([, v]) => Number(v) > 0)
      .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
      .join(" · ");
    const why = post.multi
      ? `GTO Wizard Study · ${post.node.label} · ${post.example ? "per-combo Summary tab mix for this exact hand" : "range-level baseline, not a per-hand solver mix"}: ${freqLine}.${
          post.multi.ev != null ? ` Node EV ${post.multi.ev}.` : ""
        } ${poolCite(post.multi.id)}${rolled ? ` RNG ${opts?.rngRoll} maps this ${mixed ? "mixed" : "pure"} node to ${rec}.` : ""}`
      : `GTO Wizard 1,755-flop LAG-IP report · ${post.node.label} · ${spot.texture ?? post.picked.bucket}: ${freqLine}. These are range-weighted texture frequencies, not combo-level mixes.${
          rolled ? ` RNG ${opts?.rngRoll} maps this ${mixed ? "mixed" : "pure"} node to ${rec}.` : ""
        }`;
    return {
      correct,
      recommended: rec,
      gto: recBase,
      icm: recBase,
      exploit: recBase,
      evLossBb: correct ? 0 : 0.4,
      why,
      mix,
      shifted: false,
      rngRoll: opts?.rngRoll ?? null,
      rngAction: rolled,
      matrix: buildMatrix(spot, cfg),
    };
  }
  const matrix = buildMatrix(spot, cfg);
  const cell = matrix.find((c) => c.hand === spot.heroHand) ?? matrix[0];
  const view = opts?.view ?? "exploit";
  const gtoMix = (verifiedFor(spot, "gto", cfg) ?? cell.mix) as Mix;
  const mix = view === "gto" ? gtoMix : cell.mix;
  const recBase = view === "gto" ? cell.gto : cell.exploit;
  const rolled =
    opts?.rngRoll != null && Number.isFinite(opts.rngRoll) ? actionFromRollSafe(mix, Number(opts.rngRoll)) : null;
  const rec = (rolled as Action | null) ?? recBase;
  const gto = cell.gto;
  const evRec = cell.ev[rec] ?? cell.ev[recBase] ?? 0.1;
  const evHero = cell.ev[heroAction as Action] ?? (heroAction === rec ? evRec : evRec - 0.18);
  const evLoss = Math.max(0, evRec - evHero);
  const mixed = Object.values(mix).filter((v) => (v ?? 0) > 0).length > 1;
  const correct = rolled
    ? heroAction === rec
    : heroAction === recBase || (mix[heroAction as Action] ?? 0) >= 0.35;
  const why = rolled
    ? `${coachWhy(spot, heroAction, cfg, { ...cell, exploit: recBase })} RNG ${opts?.rngRoll} maps this ${mixed ? "mixed" : "pure"} hand to ${rec}.`
    : coachWhy(spot, heroAction, cfg, view === "gto" ? { ...cell, exploit: cell.gto } : cell);
  return {
    correct,
    recommended: rec,
    gto,
    icm: cell.icm,
    exploit: cell.exploit,
    evLossBb: Number(evLoss.toFixed(3)),
    why,
    mix,
    shifted: cell.exploit !== gto,
    rngRoll: opts?.rngRoll ?? null,
    rngAction: rolled,
    matrix,
  };
}

function actionFromRollSafe(mix: Mix | Record<string, number | undefined>, roll: number): string {
  const entries = Object.entries(mix).filter(([, v]) => (v ?? 0) > 0) as [string, number][];
  if (!entries.length) return "fold";
  const normalized = entries.map(([action, value]) => [action, value > 1 ? value / 100 : value] as [string, number]);
  const sum = normalized.reduce((a, [, v]) => a + v, 0) || 1;
  const clamped = Math.max(0, Math.min(100, roll));
  let cursor = 0;
  for (const [action, value] of normalized) {
    cursor += (value / sum) * 100;
    if (clamped < cursor) return action;
  }
  return normalized[normalized.length - 1][0];
}

export function gradePaintedRange(
  painted: Record<string, Action>,
  spot: Omit<SpotSpec, "heroHand">,
  cfg: NodeLockConfig,
) {
  const matrix = buildMatrix(spot, cfg);
  const cats: HandCat[] = ["pairs", "suited_broadways", "suited_aces", "connectors", "offsuit_broadways", "other"];
  const byCat: Record<string, { total: number; correct: number; evDelta: number }> = {};
  for (const c of cats) byCat[c] = { total: 0, correct: 0, evDelta: 0 };
  let correct = 0;
  let total = 0;
  let evDelta = 0;
  for (const cell of matrix) {
    const cat = handCategory(cell.hand);
    const pick = painted[cell.hand] ?? "fold";
    const ok = pick === cell.exploit;
    const loss = ok ? 0 : 0.12 * comboCount(cell.hand);
    byCat[cat].total += 1;
    byCat[cat].correct += ok ? 1 : 0;
    byCat[cat].evDelta -= loss;
    total += 1;
    correct += ok ? 1 : 0;
    evDelta -= loss;
  }
  return {
    accuracy: total ? correct / total : 0,
    evDelta,
    byCat: Object.fromEntries(
      Object.entries(byCat).map(([k, v]) => [k, { ...v, accuracy: v.total ? v.correct / v.total : 0 }]),
    ),
    matrix,
  };
}

export { availableActions } from "./hands";

export function randomSpot(format: Format, icmStage: IcmStage): SpotSpec {
  const spots: SpotType[] = ["rfi", "facing_rfi", "facing_3bet", "sb_bb", "bb_iso", "cbet", "vs_cbet"];
  const spotType = spots[Math.floor(Math.random() * spots.length)];
  const stacks = [4, 5, 6, 7, 8, 9, 10, 14, 20, 22, 30, 40, 45, 60, 80, 100];
  const stackBb = stacks[Math.floor(Math.random() * stacks.length)];
  const hands = HANDS_169;
  const heroHand = hands[Math.floor(Math.random() * hands.length)];
  const heroPos =
    spotType === "sb_bb"
      ? "SB"
      : spotType === "bb_iso"
        ? "BB"
        : spotType === "cbet"
          ? "BTN"
          : spotType === "vs_cbet"
            ? "BB"
            : ["UTG", "HJ", "CO", "BTN", "SB", "BB"][Math.floor(Math.random() * 6)];
  const villainPos = heroPos === "BB" ? "BTN" : spotType === "cbet" ? "BB" : "CO";
  const nodeId = spotType === "cbet" ? "srp_btn_cbet" : spotType === "vs_cbet" ? "srp_bb_vs_cbet" : undefined;
  return {
    spotType,
    heroPos,
    villainPos,
    heroHand,
    stackBb: nodeId ? 30 : stackBb,
    format,
    icmStage: nodeId ? "chip_ev" : icmStage,
    openSize: format === "live" ? 3 : 2.2,
    nodeId,
    street: nodeId ? "flop" : "preflop",
    opener: spotType === "facing_3bet" ? heroPos : spotType === "vs_cbet" ? "BTN" : undefined,
    heroPrior: spotType === "facing_3bet" ? "open" : spotType === "cbet" ? "open" : spotType === "vs_cbet" ? "call" : "none",
    line: nodeId ? "srp" : undefined,
  };
}
