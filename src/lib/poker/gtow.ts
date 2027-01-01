import { comboCount, HANDS_169, HANDS_BY_STRENGTH } from "./hands";
import { bbVsSbLimp, facing3bet, facingRfi, mdaMeta, rfi, sbVsBb, stackBucket } from "./mda";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "./stacks";

export { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS };

export type GtowAction = "fold" | "limp" | "raise" | "call" | "3bet" | "4bet" | "shove";

export type GtowFreq = Partial<Record<GtowAction, number>>;

export type GtowBenchmark = {
  id: string;
  label: string;
  stackBb: number;
  icm: "chip_ev" | "final_table" | "bubble";
  spotType: "sb_bb" | "rfi" | "facing_rfi" | "facing_3bet";
  heroPos: string;
  villainPos: string;
  weighting: "combo" | "reach";
  freqs: GtowFreq;
  sizes?: string;
};

function spot(
  id: string,
  label: string,
  stackBb: number,
  icm: GtowBenchmark["icm"],
  spotType: GtowBenchmark["spotType"],
  heroPos: string,
  villainPos: string,
  freqs: GtowFreq,
  sizes = "",
  weighting: GtowBenchmark["weighting"] = "combo",
): GtowBenchmark {
  return { id, label, stackBb, icm, spotType, heroPos, villainPos, weighting, freqs, sizes };
}

export const PRUNE_THRESHOLD_PCT = 3;
export const PRUNE_THRESHOLD = 0.03;

function pruneFreqMap<T extends Record<string, number | undefined>>(freqs: T, threshold: number): T {
  const entries = Object.entries(freqs).filter(([, v]) => (v ?? 0) > 0) as [string, number][];
  if (!entries.length) return { ...freqs };
  let best = entries[0][0];
  let bestVal = entries[0][1];
  for (const [action, value] of entries) {
    if (value > bestVal) {
      best = action;
      bestVal = value;
    }
  }
  const out = {} as T;
  let rolled = 0;
  for (const [action, value] of entries) {
    if (value < threshold && action !== best) rolled += value;
    else (out as Record<string, number>)[action] = ((out as Record<string, number>)[action] ?? 0) + value;
  }
  (out as Record<string, number>)[best] = ((out as Record<string, number>)[best] ?? 0) + rolled;
  return out;
}

export function pruneFreqs<T extends Record<string, number | undefined>>(freqs: T, threshold = PRUNE_THRESHOLD_PCT): T {
  const pruned = pruneFreqMap(freqs, threshold);
  const out = { ...pruned };
  for (const [action, value] of Object.entries(pruned)) {
    if (typeof value === "number") (out as Record<string, number>)[action] = Math.round(value * 10) / 10;
  }
  return out;
}

export function pruneMix(mix: GtowFreq, threshold = PRUNE_THRESHOLD): GtowFreq {
  return pruneFreqMap(mix, threshold);
}

export function pruneRange(range: Record<string, GtowFreq>): Record<string, GtowFreq> {
  const out: Record<string, GtowFreq> = {};
  for (const [hand, mix] of Object.entries(range)) out[hand] = pruneMix(mix);
  return out;
}

export function playableFreqs(freqs: GtowFreq, prune: boolean): GtowFreq {
  return prune ? pruneFreqs(freqs) : { ...freqs };
}

export const GTOW_BENCHMARKS: GtowBenchmark[] = [
  spot("4-utg-chipev", "4bb ChipEV — UTG Unopened", 4, "chip_ev", "rfi", "UTG", "BB", { fold: 71.8, shove: 28.2 }, "Push/fold"),
  spot("4-co-chipev", "4bb ChipEV — CO Unopened", 4, "chip_ev", "rfi", "CO", "BB", { fold: 58.8, shove: 41.2 }, "Push/fold"),
  spot("4-btn-chipev", "4bb ChipEV — BTN Unopened", 4, "chip_ev", "rfi", "BTN", "BB", { fold: 49.8, shove: 50.2 }, "Push/fold"),
  spot("4-sb-chipev", "4bb ChipEV — SB Unopened", 4, "chip_ev", "sb_bb", "SB", "BB", { fold: 20.2, limp: 0.0, raise: 0.4, shove: 79.4 }, "Raise 2x"),
  spot("4-bb-btn-chipev", "4bb ChipEV — BB vs BTN All-in", 4, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 52.6, call: 47.4 }, "vs BTN all-in 4bb"),
  spot("5-utg-chipev", "5bb ChipEV — UTG Unopened", 5, "chip_ev", "rfi", "UTG", "BB", { fold: 74.6, shove: 25.4 }, "Push/fold"),
  spot("5-co-chipev", "5bb ChipEV — CO Unopened", 5, "chip_ev", "rfi", "CO", "BB", { fold: 60.5, shove: 39.5 }, "Push/fold"),
  spot("5-btn-chipev", "5bb ChipEV — BTN Unopened", 5, "chip_ev", "rfi", "BTN", "BB", { fold: 52.7, shove: 47.3 }, "Push/fold"),
  spot("5-sb-chipev", "5bb ChipEV — SB Unopened", 5, "chip_ev", "sb_bb", "SB", "BB", { fold: 23.1, limp: 0.6, raise: 0.3, shove: 76.0 }, "Raise 2x"),
  spot("5-bb-btn-chipev", "5bb ChipEV — BB vs BTN All-in", 5, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 61.7, call: 38.3 }, "vs BTN all-in 5bb"),
  spot("6-utg-chipev", "6bb ChipEV — UTG Unopened", 6, "chip_ev", "rfi", "UTG", "BB", { fold: 77.1, shove: 22.9 }, "Push/fold"),
  spot("6-co-chipev", "6bb ChipEV — CO Unopened", 6, "chip_ev", "rfi", "CO", "BB", { fold: 63.7, shove: 36.3 }, "Push/fold"),
  spot("6-btn-chipev", "6bb ChipEV — BTN Unopened", 6, "chip_ev", "rfi", "BTN", "BB", { fold: 54.1, shove: 45.9 }, "Push/fold"),
  spot("6-sb-chipev", "6bb ChipEV — SB Unopened", 6, "chip_ev", "sb_bb", "SB", "BB", { fold: 22.5, limp: 8.6, raise: 0.1, shove: 68.8 }, "Raise 2x"),
  spot("6-bb-btn-chipev", "6bb ChipEV — BB vs BTN All-in", 6, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 65.8, call: 34.2 }, "vs BTN all-in 6bb"),
  spot("7-utg-chipev", "7bb ChipEV — UTG Unopened", 7, "chip_ev", "rfi", "UTG", "BB", { fold: 79.3, shove: 20.7 }, "Push/fold"),
  spot("7-co-chipev", "7bb ChipEV — CO Unopened", 7, "chip_ev", "rfi", "CO", "BB", { fold: 65.5, shove: 34.5 }, "Push/fold"),
  spot("7-btn-chipev", "7bb ChipEV — BTN Unopened", 7, "chip_ev", "rfi", "BTN", "BB", { fold: 55.8, shove: 44.2 }, "Push/fold"),
  spot("7-sb-chipev", "7bb ChipEV — SB Unopened", 7, "chip_ev", "sb_bb", "SB", "BB", { fold: 22.3, limp: 13.4, shove: 64.3 }, "Push/fold + limp"),
  spot("7-bb-btn-chipev", "7bb ChipEV — BB vs BTN All-in", 7, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 68.4, call: 31.6 }, "vs BTN all-in 7bb"),
  spot("8-utg-chipev", "8bb ChipEV — UTG Unopened", 8, "chip_ev", "rfi", "UTG", "BB", { fold: 80.6, shove: 19.4 }, "Push/fold"),
  spot("8-co-chipev", "8bb ChipEV — CO Unopened", 8, "chip_ev", "rfi", "CO", "BB", { fold: 66.9, shove: 33.1 }, "Push/fold"),
  spot("8-btn-chipev", "8bb ChipEV — BTN Unopened", 8, "chip_ev", "rfi", "BTN", "BB", { fold: 58.1, shove: 41.9 }, "Push/fold"),
  spot("8-sb-chipev", "8bb ChipEV — SB Unopened", 8, "chip_ev", "sb_bb", "SB", "BB", { fold: 22.9, limp: 16.4, shove: 60.6 }, "Push/fold + limp"),
  spot("8-bb-btn-chipev", "8bb ChipEV — BB vs BTN All-in", 8, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 70.8, call: 29.2 }, "vs BTN all-in 8bb"),
  spot("9-utg-chipev", "9bb ChipEV — UTG Unopened", 9, "chip_ev", "rfi", "UTG", "BB", { fold: 81.9, raise: 1.8, shove: 16.3 }, "Raise 2x"),
  spot("9-co-chipev", "9bb ChipEV — CO Unopened", 9, "chip_ev", "rfi", "CO", "BB", { fold: 68.1, shove: 31.9 }, "Push/fold"),
  spot("9-btn-chipev", "9bb ChipEV — BTN Unopened", 9, "chip_ev", "rfi", "BTN", "BB", { fold: 59.7, shove: 40.3 }, "Push/fold"),
  spot("9-sb-chipev", "9bb ChipEV — SB Unopened", 9, "chip_ev", "sb_bb", "SB", "BB", { fold: 22.4, limp: 22.9, raise: 0.1, shove: 54.5 }, "Raise 2x"),
  spot("9-bb-btn-chipev", "9bb ChipEV — BB vs BTN All-in", 9, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 71.5, call: 28.5 }, "vs BTN all-in 9bb"),
  spot("10-utg-chipev", "10bb ChipEV — UTG Unopened", 10, "chip_ev", "rfi", "UTG", "BB", { fold: 83.1, raise: 4.4, shove: 12.5 }, "Raise 2x"),
  spot("10-btn-chipev", "10bb ChipEV — BTN Unopened", 10, "chip_ev", "rfi", "BTN", "BB", { fold: 61.0, raise: 5.6, shove: 33.5 }, "Raise 2x"),
  spot("10-sb-chipev", "10bb ChipEV — SB Unopened", 10, "chip_ev", "sb_bb", "SB", "BB", { fold: 22.5, limp: 26.9, raise: 1.6, shove: 48.9 }, "Raise 2x"),
  spot("10-bb-btn-chipev", "10bb ChipEV — BB vs BTN All-in", 10, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 69.2, call: 30.8 }, "vs BTN all-in 10bb"),
  spot("15-utg-chipev", "15bb ChipEV — UTG Unopened", 15, "chip_ev", "rfi", "UTG", "BB", { fold: 84.4, raise: 15.5, shove: 0.1 }, "Raise 2x"),
  spot("15-btn-chipev", "15bb ChipEV — BTN Unopened", 15, "chip_ev", "rfi", "BTN", "BB", { fold: 61.7, raise: 18.1, shove: 20.2 }, "Raise 2x"),
  spot("15-sb-chipev", "15bb ChipEV — SB Unopened", 15, "chip_ev", "sb_bb", "SB", "BB", { fold: 16.6, limp: 48.0, raise: 11.5, shove: 23.9 }, "Raise 2.5x"),
  spot("15-bb-btn-chipev", "15bb ChipEV — BB vs BTN 2x", 15, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 22.5, call: 59.7, "3bet": 2.2, shove: 15.6 }, "3-bet 5x"),
  spot("20-sb-chipev", "20bb ChipEV — SB Unopened", 20, "chip_ev", "sb_bb", "SB", "BB", { fold: 15.1, limp: 54.2, raise: 19.9, shove: 10.7 }, "Raise 3x"),
  spot("20-btn-chipev", "20bb ChipEV — BTN Unopened", 20, "chip_ev", "rfi", "BTN", "BB", { fold: 58.5, raise: 37.2, shove: 4.3 }, "Raise 2x"),
  spot("20-bb-btn-chipev", "20bb ChipEV — BB vs BTN 2x", 20, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 12.3, call: 67.8, "3bet": 5.1, shove: 14.8 }, "3-bet 6x"),
  spot("25-btn-chipev", "25bb ChipEV — BTN Unopened", 25, "chip_ev", "rfi", "BTN", "BB", { fold: 54.9, raise: 45.1, shove: 0.0 }, "Raise 2x"),
  spot("25-sb-chipev", "25bb ChipEV — SB Unopened", 25, "chip_ev", "sb_bb", "SB", "BB", { fold: 15.2, limp: 55.0, raise: 24.4, shove: 5.4 }, "Raise 3x"),
  spot("25-bb-btn-chipev", "25bb ChipEV — BB vs BTN 2x", 25, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 11.3, call: 69.0, "3bet": 7.2, shove: 12.5 }, "3-bet 6.5x"),
  spot("25-co-chipev", "25bb ChipEV — CO Unopened", 25, "chip_ev", "rfi", "CO", "BB", { fold: 66.0, raise: 34.0 }, "Raise 2x"),
  spot("25-btn-co-chipev", "25bb ChipEV — BTN vs CO 2x", 25, "chip_ev", "facing_rfi", "BTN", "CO", { fold: 78.0, call: 10.5, "3bet": 4.8, shove: 6.6 }, "3-bet 5x"),
  spot("25-co-3bet-chipev", "25bb ChipEV — CO vs BTN 3-Bet", 25, "chip_ev", "facing_3bet", "CO", "BTN", { fold: 30.1, call: 44.8, "4bet": 0.3, shove: 24.8 }, "4-bet 10x"),
  spot("30-co-3bet-chipev", "30bb ChipEV — CO vs BTN 3-Bet", 30, "chip_ev", "facing_3bet", "CO", "BTN", { fold: 33.2, call: 44.7, "4bet": 0.1, shove: 22.0 }, "4-bet 11x", "reach"),
  spot("40-co-3bet-chipev", "40bb ChipEV — CO vs BTN 3-Bet", 40, "chip_ev", "facing_3bet", "CO", "BTN", { fold: 41.9, call: 38.4, "4bet": 4.8, shove: 14.9 }, "4-bet 13.65x", "reach"),
  spot("50-utg-chipev", "50bb ChipEV — UTG Unopened", 50, "chip_ev", "rfi", "UTG", "BB", { fold: 82.7, raise: 17.3, shove: 0.0 }, "Raise 2x"),
  spot("50-btn-chipev", "50bb ChipEV — BTN Unopened", 50, "chip_ev", "rfi", "BTN", "BB", { fold: 46.2, raise: 53.8, shove: 0.0 }, "Raise 2.1x"),
  spot("50-sb-chipev", "50bb ChipEV — SB Unopened", 50, "chip_ev", "sb_bb", "SB", "BB", { fold: 13.1, limp: 68.3, raise: 18.6, shove: 0.0 }, "Raise 3.5x"),
  spot("50-bb-btn-chipev", "50bb ChipEV — BB vs BTN 2.1x", 50, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 11.3, call: 73.0, "3bet": 15.6, shove: 0.0 }, "3-bet 9.97x"),
  spot("50-co-3bet-chipev", "50bb ChipEV — CO vs BTN 3-Bet", 50, "chip_ev", "facing_3bet", "CO", "BTN", { fold: 42.3, call: 37.0, "4bet": 11.1, shove: 9.6 }, "4-bet 14.32x"),
  spot("60-btn-chipev", "60bb ChipEV — BTN Unopened", 60, "chip_ev", "rfi", "BTN", "BB", { raise: 54.3 }, "Raise 2.2x; audit published the raise frequency only"),
  spot("60-bb-btn-chipev", "60bb ChipEV — BB vs BTN", 60, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 14.1, call: 70.8, "3bet": 15.2 }),
  spot("80-utg-chipev", "80bb ChipEV — UTG Unopened", 80, "chip_ev", "rfi", "UTG", "BB", { fold: 83.0, raise: 17.0, shove: 0.0 }, "Raise 2x"),
  spot("80-btn-chipev", "80bb ChipEV — BTN Unopened", 80, "chip_ev", "rfi", "BTN", "BB", { fold: 45.4, raise: 54.6, shove: 0.0 }, "Raise 2.3x"),
  spot("80-sb-chipev", "80bb ChipEV — SB Unopened", 80, "chip_ev", "sb_bb", "SB", "BB", { fold: 10.0, limp: 79.4, raise: 10.6, shove: 0.0 }, "Raise 3.5x"),
  spot("80-bb-btn-chipev", "80bb ChipEV — BB vs BTN 2.3x", 80, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 18.0, call: 66.9, "3bet": 15.0, shove: 0.0 }, "3-bet 11.5x"),
  spot("80-co-3bet-chipev", "80bb ChipEV — CO vs BTN 3-Bet", 80, "chip_ev", "facing_3bet", "CO", "BTN", { fold: 49.8, call: 32.1, "4bet": 16.0, shove: 2.1 }, "4-bet 18.97x"),
  spot("100-utg-chipev", "100bb ChipEV — UTG Unopened", 100, "chip_ev", "rfi", "UTG", "BB", { fold: 83.1, raise: 16.9, shove: 0.0 }, "Raise 2.1x"),
  spot("100-btn-chipev", "100bb ChipEV — BTN Unopened", 100, "chip_ev", "rfi", "BTN", "BB", { fold: 45.6, raise: 54.4, shove: 0.0 }, "Raise 2.5x"),
  spot("100-sb-chipev", "100bb ChipEV — SB Unopened", 100, "chip_ev", "sb_bb", "SB", "BB", { fold: 9.6, limp: 81.4, raise: 9.0, shove: 0.0 }, "Raise 3.5x"),
  spot("100-bb-btn-chipev", "100bb ChipEV — BB vs BTN 2.5x", 100, "chip_ev", "facing_rfi", "BB", "BTN", { fold: 22.8, call: 62.8, "3bet": 14.4, shove: 0.0 }, "3-bet 13.12x"),
  spot("100-co-3bet-chipev", "100bb ChipEV — CO vs BTN 3-Bet", 100, "chip_ev", "facing_3bet", "CO", "BTN", { fold: 51.3, call: 32.2, "4bet": 16.1, shove: 0.4 }, "4-bet 22x"),
  spot("10-utg-ft", "10bb ICM FT — UTG Unopened", 10, "final_table", "rfi", "UTG", "BB", { fold: 85.5, raise: 7.6, shove: 6.9 }, "Raise 2x · MTTGeneral_ICM8m1000PTFT"),
  spot("10-btn-ft", "10bb ICM FT — BTN Unopened", 10, "final_table", "rfi", "BTN", "BB", { fold: 50.6, raise: 8.6, shove: 40.8 }, "Raise 2x · MTTGeneral_ICM8m1000PTFT"),
  spot("10-sb-ft", "10bb ICM FT — SB Unopened", 10, "final_table", "sb_bb", "SB", "BB", { fold: 14.5, limp: 0.0, raise: 8.4, shove: 77.1 }, "Raise 2.25x · MTTGeneral_ICM8m1000PTFT"),
  spot("15-btn-ft", "15bb ICM FT — BTN Unopened", 15, "final_table", "rfi", "BTN", "BB", { fold: 59.8, raise: 15.9, shove: 24.3 }, "Raise 2x"),
  spot("15-sb-ft", "15bb ICM FT — SB Unopened", 15, "final_table", "sb_bb", "SB", "BB", { fold: 20.8, limp: 0.4, raise: 16.1, shove: 62.7 }, "Raise 3x"),
  spot("20-sb-ft", "20bb ICM FT — SB Unopened", 20, "final_table", "sb_bb", "SB", "BB", { fold: 17.7, limp: 27.8, raise: 17.1, shove: 37.3 }, "Raise 3x"),
  spot("20-btn-ft", "20bb ICM FT — BTN Unopened", 20, "final_table", "rfi", "BTN", "BB", { fold: 63.5, raise: 25.8, shove: 10.7 }, "Raise 2x"),
  spot("30-btn-ft", "30bb ICM FT — BTN Unopened", 30, "final_table", "rfi", "BTN", "BB", { fold: 57.3, raise: 42.7, shove: 0.0 }, "Raise 2x"),
  spot("30-sb-ft", "30bb ICM FT — SB Unopened", 30, "final_table", "sb_bb", "SB", "BB", { fold: 5.6, limp: 85.4, raise: 9.0, shove: 0.0 }, "Raise 4.5x"),
  spot("40-btn-ft", "40bb ICM FT — BTN Unopened", 40, "final_table", "rfi", "BTN", "BB", { fold: 53.4, raise: 46.6, shove: 0.0 }, "Raise 2.1x"),
  spot("40-sb-ft", "40bb ICM FT — SB Unopened", 40, "final_table", "sb_bb", "SB", "BB", { fold: 10.9, limp: 85.1, raise: 3.0, shove: 1.0 }, "Raise 4x"),
  spot("25-btn-bubble", "25bb ICM Bubble — BTN Unopened", 25, "bubble", "rfi", "BTN", "BB", { fold: 57.9, raise: 42.1, shove: 0.0 }, "Raise 2x"),
  spot("25-sb-bubble", "25bb ICM Bubble — SB Unopened", 25, "bubble", "sb_bb", "SB", "BB", { fold: 9.6, limp: 77.7, raise: 12.7, shove: 0.0 }, "Raise 3x"),
  spot("40-btn-bubble", "40bb ICM Bubble — BTN Unopened", 40, "bubble", "rfi", "BTN", "BB", { fold: 48.7, raise: 51.3, shove: 0.0 }, "Raise 2.1x"),
  spot("40-sb-bubble", "40bb ICM Bubble — SB Unopened", 40, "bubble", "sb_bb", "SB", "BB", { fold: 12.8, limp: 67.4, raise: 19.8, shove: 0.0 }, "Raise 2x"),
];

const ACTION_ORDER: GtowAction[] = ["shove", "4bet", "3bet", "raise", "call", "limp", "fold"];

function benchmarkIcm(stage: string): GtowBenchmark["icm"] {
  if (stage === "final_table" || stage === "uneven_ft") return "final_table";
  if (stage === "bubble") return "bubble";
  return "chip_ev";
}

export function matchBenchmark(spot: {
  spotType: string;
  heroPos: string;
  villainPos: string;
  stackBb: number;
  icmStage: string;
}): GtowBenchmark | null {
  const icm = benchmarkIcm(spot.icmStage);
  return (
    GTOW_BENCHMARKS.find((b) => {
      if (Math.abs(b.stackBb - spot.stackBb) > 0.6) return false;
      if (b.icm !== icm) return false;
      if (b.spotType === "sb_bb") return (spot.spotType === "sb_bb" || spot.spotType === "rfi") && spot.heroPos === "SB";
      if (b.heroPos !== spot.heroPos) return false;
      if (b.spotType !== spot.spotType) return false;
      if (b.spotType === "facing_rfi" || b.spotType === "facing_3bet") return spot.villainPos === b.villainPos;
      return true;
    }) ?? null
  );
}

function normalizeFreqs(freqs: GtowFreq): Record<string, number> {
  const entries = Object.entries(freqs).filter(([, v]) => (v ?? 0) > 0) as [string, number][];
  const sum = entries.reduce((a, [, v]) => a + v, 0) || 1;
  const out: Record<string, number> = {};
  if (sum < 99.5 && freqs.fold == null) {
    for (const [k, v] of entries) out[k] = v / 100;
    out.fold = (100 - sum) / 100;
    return out;
  }
  for (const [k, v] of entries) out[k] = v / sum;
  return out;
}

export function openingReach(stackBb: number, pos: string): Set<string> {
  const openPct = pos === "CO" ? (stackBb >= 38 ? 0.3 : 0.28) : 0.25;
  const target = openPct * 1326;
  const set = new Set<string>();
  let acc = 0;
  for (const hand of HANDS_BY_STRENGTH) {
    if (acc >= target) break;
    set.add(hand);
    acc += comboCount(hand);
  }
  return set;
}

export function buildVerifiedRange(benchmark: GtowBenchmark): Record<string, GtowFreq> {
  const freqs = normalizeFreqs(benchmark.freqs);
  const eligible = benchmark.weighting === "reach" ? openingReach(benchmark.stackBb, benchmark.heroPos) : new Set(HANDS_169);
  const total = [...eligible].reduce((a, h) => a + comboCount(h), 0);
  const targets = ACTION_ORDER.filter((a) => a !== "fold").map((action) => ({
    action,
    combos: (freqs[action] ?? 0) * total,
  }));
  const range: Record<string, GtowFreq> = {};
  for (const hand of HANDS_169) range[hand] = { fold: 1 };

  let actionIdx = 0;
  let remaining = targets[0]?.combos ?? 0;
  for (const hand of HANDS_BY_STRENGTH) {
    if (!eligible.has(hand)) continue;
    const combos = comboCount(hand);
    const mix: GtowFreq = {};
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
    if (left > 1e-9) mix.fold = (mix.fold ?? 0) + left / combos;
    range[hand] = mix;
  }
  return range;
}

export function aggregateRange(range: Record<string, GtowFreq>, eligible?: Set<string>) {
  const totals: Record<string, number> = {};
  let combos = 0;
  for (const hand of HANDS_169) {
    if (eligible && !eligible.has(hand)) continue;
    const n = comboCount(hand);
    combos += n;
    for (const [action, freq] of Object.entries(range[hand] ?? { fold: 1 })) {
      totals[action] = (totals[action] ?? 0) + (freq ?? 0) * n;
    }
  }
  const pct: Record<string, number> = {};
  for (const [action, n] of Object.entries(totals)) pct[action] = combos ? (n / combos) * 100 : 0;
  return { pct, combos };
}

export function mdaForBenchmark(benchmark: GtowBenchmark) {
  const bucket = stackBucket(benchmark.stackBb);
  if (benchmark.spotType === "sb_bb") {
    const cell = sbVsBb(bucket);
    const iso = bbVsSbLimp(bucket);
    return {
      label: `Online MDA SB vs BB ${bucket}`,
      n: cell?.n ?? 0,
      pct: cell?.pct ?? {},
      extra: iso ? `BB checks ${iso.pct.check.toFixed(1)}% vs SB limp (n=${iso.n.toLocaleString()})` : "",
    };
  }
  if (benchmark.spotType === "rfi") {
    const cell = rfi(bucket, benchmark.heroPos);
    return { label: `Online MDA ${benchmark.heroPos} RFI ${bucket}`, n: cell?.n ?? 0, pct: cell?.pct ?? {}, extra: "" };
  }
  if (benchmark.spotType === "facing_rfi") {
    const cell = facingRfi(bucket, benchmark.heroPos, benchmark.villainPos);
    const vsAllIn = benchmark.sizes?.includes("all-in") ? " MDA cell is BB vs BTN opens, not all-in only." : "";
    return {
      label: `Online MDA ${benchmark.heroPos} vs ${benchmark.villainPos} ${bucket}`,
      n: cell?.n ?? 0,
      pct: cell?.pct ?? {},
      extra: vsAllIn.trim(),
    };
  }
  const cell = facing3bet(bucket, benchmark.heroPos, benchmark.villainPos) ?? facing3bet("15-40bb");
  const overall = facing3bet("15-40bb");
  return {
    label: `Online MDA ${benchmark.heroPos} facing ${benchmark.villainPos} 3-bet ${bucket}`,
    n: cell?.n ?? 0,
    pct: cell?.pct ?? {},
    extra: overall
      ? `All openers vs 3-bet 15–40bb fold ${overall.pct.fold.toFixed(1)}%, non-AI 4-bet ${overall.pct["4bet"].toFixed(1)}% (n=${overall.n.toLocaleString()})`
      : "",
  };
}

export function benchmarkPayload(benchmark: GtowBenchmark, prune = true) {
  const range = buildVerifiedRange(benchmark);
  const playable = prune ? pruneRange(range) : range;
  const eligible = benchmark.weighting === "reach" ? openingReach(benchmark.stackBb, benchmark.heroPos) : undefined;
  const handsParsed = (mdaMeta().counts as { hands_parsed_total?: number }).hands_parsed_total ?? 0;
  const rawFreqs = benchmark.freqs;
  const prunedFreqs = pruneFreqs(rawFreqs);
  return {
    id: benchmark.id,
    label: benchmark.label,
    stackBb: benchmark.stackBb,
    icm: benchmark.icm,
    spotType: benchmark.spotType,
    heroPos: benchmark.heroPos,
    villainPos: benchmark.villainPos,
    verified: true,
    source: "GTO Wizard Verified",
    weighting: benchmark.weighting,
    sizes: benchmark.sizes ?? "",
    prune,
    freqs: prune ? prunedFreqs : rawFreqs,
    rawFreqs,
    prunedFreqs,
    matrixFreqs: aggregateRange(playable, eligible).pct,
    mda: mdaForBenchmark(benchmark),
    handsParsed,
    combos: 1326,
  };
}
