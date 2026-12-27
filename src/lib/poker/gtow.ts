import { comboCount, HANDS_169, HANDS_BY_STRENGTH } from "./hands";
import { bbVsSbLimp, facing3bet, facingRfi, rfi, sbVsBb } from "./mda";

export type GtowAction = "fold" | "limp" | "raise" | "call" | "3bet" | "4bet" | "shove";

export type GtowFreq = Partial<Record<GtowAction, number>>;

export type GtowBenchmark = {
  id: string;
  label: string;
  stackBb: number;
  icm: "chip_ev" | "final_table";
  spotType: "sb_bb" | "rfi" | "facing_rfi" | "facing_3bet";
  heroPos: string;
  villainPos: string;
  weighting: "combo" | "reach";
  freqs: GtowFreq;
  sizes?: string;
};

export const GTOW_BENCHMARKS: GtowBenchmark[] = [
  {
    id: "20-sb-chipev",
    label: "20bb ChipEV — SB Unopened",
    stackBb: 20,
    icm: "chip_ev",
    spotType: "sb_bb",
    heroPos: "SB",
    villainPos: "BB",
    weighting: "combo",
    freqs: { fold: 15.1, limp: 54.2, raise: 19.9, shove: 10.7 },
    sizes: "Raise 3x",
  },
  {
    id: "20-btn-chipev",
    label: "20bb ChipEV — BTN Unopened",
    stackBb: 20,
    icm: "chip_ev",
    spotType: "rfi",
    heroPos: "BTN",
    villainPos: "BB",
    weighting: "combo",
    freqs: { fold: 58.5, raise: 37.2, shove: 4.3 },
    sizes: "Raise 2x",
  },
  {
    id: "20-bb-btn-chipev",
    label: "20bb ChipEV — BB vs BTN 2x",
    stackBb: 20,
    icm: "chip_ev",
    spotType: "facing_rfi",
    heroPos: "BB",
    villainPos: "BTN",
    weighting: "combo",
    freqs: { fold: 12.3, call: 67.8, "3bet": 5.1, shove: 14.8 },
    sizes: "3-bet 6x",
  },
  {
    id: "30-co-3bet-chipev",
    label: "30bb ChipEV — CO vs BTN 3-Bet",
    stackBb: 30,
    icm: "chip_ev",
    spotType: "facing_3bet",
    heroPos: "CO",
    villainPos: "BTN",
    weighting: "reach",
    freqs: { fold: 33.2, call: 44.7, "4bet": 0.1, shove: 22.0 },
    sizes: "4-bet 11x",
  },
  {
    id: "40-co-3bet-chipev",
    label: "40bb ChipEV — CO vs BTN 3-Bet",
    stackBb: 40,
    icm: "chip_ev",
    spotType: "facing_3bet",
    heroPos: "CO",
    villainPos: "BTN",
    weighting: "reach",
    freqs: { fold: 41.9, call: 38.4, "4bet": 4.8, shove: 14.9 },
    sizes: "4-bet 13.65x",
  },
  {
    id: "60-btn-chipev",
    label: "60bb ChipEV — BTN Unopened",
    stackBb: 60,
    icm: "chip_ev",
    spotType: "rfi",
    heroPos: "BTN",
    villainPos: "BB",
    weighting: "combo",
    freqs: { raise: 54.3 },
    sizes: "Raise 2.2x; audit published the raise frequency only",
  },
  {
    id: "60-bb-btn-chipev",
    label: "60bb ChipEV — BB vs BTN",
    stackBb: 60,
    icm: "chip_ev",
    spotType: "facing_rfi",
    heroPos: "BB",
    villainPos: "BTN",
    weighting: "combo",
    freqs: { fold: 14.1, call: 70.8, "3bet": 15.2 },
  },
  {
    id: "20-sb-ft",
    label: "20bb ICM FT — SB Unopened",
    stackBb: 20,
    icm: "final_table",
    spotType: "sb_bb",
    heroPos: "SB",
    villainPos: "BB",
    weighting: "combo",
    freqs: { fold: 17.7, limp: 27.8, raise: 17.1, shove: 37.3 },
    sizes: "Raise 3x",
  },
  {
    id: "20-btn-ft",
    label: "20bb ICM FT — BTN Unopened",
    stackBb: 20,
    icm: "final_table",
    spotType: "rfi",
    heroPos: "BTN",
    villainPos: "BB",
    weighting: "combo",
    freqs: { fold: 63.5, raise: 25.8, shove: 10.7 },
    sizes: "Raise 2x",
  },
];

const ACTION_ORDER: GtowAction[] = ["shove", "4bet", "3bet", "raise", "call", "limp", "fold"];

export function matchBenchmark(spot: {
  spotType: string;
  heroPos: string;
  villainPos: string;
  stackBb: number;
  icmStage: string;
}): GtowBenchmark | null {
  const icm = spot.icmStage === "final_table" || spot.icmStage === "uneven_ft" ? "final_table" : "chip_ev";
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
  if (benchmark.spotType === "sb_bb") {
    const cell = sbVsBb(benchmark.stackBb >= 18 && benchmark.stackBb < 25 ? "18-25bb" : "15-40bb");
    const iso = bbVsSbLimp("15-40bb");
    return {
      label: "Online MDA SB vs BB",
      n: cell?.n ?? 0,
      pct: cell?.pct ?? {},
      extra: iso ? `BB checks ${iso.pct.check.toFixed(1)}% vs SB limp (n=${iso.n.toLocaleString()})` : "",
    };
  }
  if (benchmark.spotType === "rfi") {
    const bucket = benchmark.stackBb >= 50 ? "50bb+" : benchmark.stackBb >= 18 && benchmark.stackBb < 25 ? "18-25bb" : "15-40bb";
    const cell = rfi(bucket, benchmark.heroPos);
    return { label: `Online MDA ${benchmark.heroPos} RFI ${bucket}`, n: cell?.n ?? 0, pct: cell?.pct ?? {}, extra: "" };
  }
  if (benchmark.spotType === "facing_rfi") {
    const bucket = benchmark.stackBb >= 50 ? "50bb+" : benchmark.stackBb >= 18 && benchmark.stackBb < 25 ? "18-25bb" : "15-40bb";
    const cell = facingRfi(bucket, "BB", "BTN");
    return { label: `Online MDA BB vs BTN ${bucket}`, n: cell?.n ?? 0, pct: cell?.pct ?? {}, extra: "" };
  }
  const bucket = benchmark.stackBb >= 35 ? "35-50bb" : "25-35bb";
  const cell = facing3bet(bucket, "CO", "BTN") ?? facing3bet("15-40bb");
  const overall = facing3bet("15-40bb");
  return {
    label: `Online MDA CO facing BTN 3-bet ${bucket}`,
    n: cell?.n ?? 0,
    pct: cell?.pct ?? {},
    extra: overall
      ? `All openers vs 3-bet 15–40bb fold ${overall.pct.fold.toFixed(1)}%, non-AI 4-bet ${overall.pct["4bet"].toFixed(1)}% (n=${overall.n.toLocaleString()})`
      : "",
  };
}

export function benchmarkPayload(benchmark: GtowBenchmark) {
  const range = buildVerifiedRange(benchmark);
  const eligible = benchmark.weighting === "reach" ? openingReach(benchmark.stackBb, benchmark.heroPos) : undefined;
  return {
    id: benchmark.id,
    label: benchmark.label,
    verified: true,
    source: "GTO Wizard Verified",
    weighting: benchmark.weighting,
    sizes: benchmark.sizes ?? "",
    freqs: benchmark.freqs,
    matrixFreqs: aggregateRange(range, eligible).pct,
    mda: mdaForBenchmark(benchmark),
    handsParsed: 835501,
  };
}
