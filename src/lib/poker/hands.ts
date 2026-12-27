import { MULTISTREET_SPOTS } from "./multistreet";

const MULTISTREET_ACTIONS: Record<string, string[]> = Object.fromEntries(
  MULTISTREET_SPOTS.flatMap((spot) => spot.nodes.map((node) => [node.id, node.actions])),
);

export const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"] as const;
export type Rank = (typeof RANKS)[number];

export const POSITIONS_8 = ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"] as const;
export type Position = (typeof POSITIONS_8)[number] | "UTG+2";

export type HandCat =
  | "pairs"
  | "suited_broadways"
  | "suited_aces"
  | "connectors"
  | "offsuit_broadways"
  | "other";

const RANK_VAL: Record<string, number> = {
  A: 14, K: 13, Q: 12, J: 11, T: 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2,
};

export function comboCount(hand: string): number {
  if (hand.length === 2) return 6;
  return hand.endsWith("s") ? 4 : 12;
}

export function allHands(): string[] {
  const out: string[] = [];
  for (let i = 0; i < 13; i++) {
    for (let j = 0; j < 13; j++) {
      const a = RANKS[i];
      const b = RANKS[j];
      if (i === j) out.push(`${a}${b}`);
      else if (i < j) out.push(`${a}${b}s`);
      else out.push(`${b}${a}o`);
    }
  }
  return [...new Set(out)];
}

export const HANDS_169 = allHands();

export function parseHand(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, "");
  if (!s) return null;
  const m = s.match(/^([AKQJT2-9])([AKQJT2-9])([soSO])?$/);
  if (m) {
    const r1 = m[1].toUpperCase();
    const r2 = m[2].toUpperCase();
    if (r1 === r2) return `${r1}${r2}`;
    const hi = RANK_VAL[r1] >= RANK_VAL[r2] ? r1 : r2;
    const lo = hi === r1 ? r2 : r1;
    const suited = (m[3] || "o").toLowerCase() === "s";
    return `${hi}${lo}${suited ? "s" : "o"}`;
  }
  const cards = s.match(/([AKQJT2-9])([shdcSHDC])/g);
  if (cards && cards.length >= 2) {
    const r1 = cards[0][0].toUpperCase();
    const r2 = cards[1][0].toUpperCase();
    const su1 = cards[0][1].toLowerCase();
    const su2 = cards[1][1].toLowerCase();
    if (r1 === r2) return `${r1}${r2}`;
    const hi = RANK_VAL[r1] >= RANK_VAL[r2] ? r1 : r2;
    const lo = hi === r1 ? r2 : r1;
    return `${hi}${lo}${su1 === su2 ? "s" : "o"}`;
  }
  return null;
}

export function handCategory(hand: string): HandCat {
  if (hand.length === 2) return "pairs";
  const hi = hand[0];
  const lo = hand[1];
  const suited = hand.endsWith("s");
  const broadway = (r: string) => "AKQJT".includes(r);
  if (suited && hi === "A") return "suited_aces";
  if (suited && broadway(hi) && broadway(lo)) return "suited_broadways";
  if (!suited && broadway(hi) && broadway(lo)) return "offsuit_broadways";
  const gap = Math.abs(RANK_VAL[hi] - RANK_VAL[lo]);
  if (gap <= 2 && RANK_VAL[hi] <= 13) return "connectors";
  return "other";
}

export function handStrength(hand: string): number {
  const hi = RANK_VAL[hand[0]];
  const lo = RANK_VAL[hand[1] === hand[0] ? hand[1] : hand[1]];
  if (hand.length === 2) {
    return 0.55 + ((hi - 2) / 12) * 0.45;
  }
  const suited = hand.endsWith("s");
  const gap = hi - lo;
  let s = (hi / 14) * 0.42 + (lo / 14) * 0.22;
  if (suited) s += 0.08;
  if (gap === 1) s += 0.05;
  else if (gap === 2) s += 0.03;
  else if (gap === 3) s += 0.015;
  if (hi === 14) s += 0.04;
  if (hi >= 13 && lo >= 10) s += 0.04;
  if (lo <= 5 && hi <= 9 && !suited) s -= 0.04;
  return Math.max(0.05, Math.min(0.99, s));
}

export const HANDS_BY_STRENGTH = [...HANDS_169].sort((a, b) => handStrength(b) - handStrength(a));

export function topHandsByFreq(freq: number): Set<string> {
  const target = Math.max(0, Math.min(1, freq)) * 1326;
  const chosen = new Set<string>();
  let acc = 0;
  for (const h of HANDS_BY_STRENGTH) {
    if (acc >= target) break;
    chosen.add(h);
    acc += comboCount(h);
  }
  return chosen;
}

export function matrixIndex(hand: string): { r: number; c: number } {
  const i = RANKS.indexOf(hand[0] as Rank);
  const j = RANKS.indexOf(hand[1] as Rank);
  if (hand.length === 2) return { r: i, c: i };
  if (hand.endsWith("s")) return { r: Math.min(i, j), c: Math.max(i, j) };
  return { r: Math.max(i, j), c: Math.min(i, j) };
}

export function handAt(r: number, c: number): string {
  if (r === c) return `${RANKS[r]}${RANKS[c]}`;
  if (r < c) return `${RANKS[r]}${RANKS[c]}s`;
  return `${RANKS[c]}${RANKS[r]}o`;
}

export function parseCardsPretty(cards: string): string {
  const parsed = parseHand(cards);
  return parsed ?? cards;
}

export type SpotTypeClient =
  | "rfi"
  | "facing_rfi"
  | "facing_3bet"
  | "sb_bb"
  | "bb_iso"
  | "cbet"
  | "vs_cbet";

export function availableActions(spotType: SpotTypeClient, nodeId?: string): string[] {
  const multi = nodeId ? MULTISTREET_ACTIONS[nodeId] : undefined;
  if (multi) return multi;
  if (nodeId === "3bp_btn_cbet") return ["check", "bet_3.4", "bet_5.4", "bet_9", "bet_13.5", "shove"];
  if (nodeId === "3bp_co_vs_cbet") return ["fold", "call", "raise_8.5", "raise_13.6", "shove"];
  if (nodeId === "srp_btn_cbet") return ["check", "bet_1.4", "bet_2.2", "bet_3.7", "bet_6.4", "shove"];
  if (nodeId === "srp_bb_vs_cbet") return ["fold", "call", "raise_3.5", "raise_5.6", "raise_8.5", "shove"];
  switch (spotType) {
    case "rfi":
    case "sb_bb":
      return ["fold", "limp", "raise", "shove"];
    case "bb_iso":
      return ["check", "iso", "shove"];
    case "facing_rfi":
      return ["fold", "call", "3bet", "shove"];
    case "facing_3bet":
      return ["fold", "call", "4bet", "shove"];
    case "cbet":
      return ["check", "cbet"];
    case "vs_cbet":
      return ["fold", "call", "raise"];
  }
}
