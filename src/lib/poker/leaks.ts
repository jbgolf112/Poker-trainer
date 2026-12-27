export type LeakRow = {
  spotType: string;
  heroPos?: string;
  villainPos?: string;
  ev: number;
  n: number;
};

export function leakLabel(spotType: string, heroPos?: string, villainPos?: string): string {
  if (spotType === "facing_3bet" && heroPos === "CO" && villainPos === "BTN") return "CO vs BTN 3-bet";
  if (spotType === "facing_3bet") return "3-bet pots";
  if (spotType === "facing_rfi" && heroPos === "BB") return "BB defense";
  if (spotType === "facing_rfi") return "Facing open";
  if (spotType === "rfi") return "Open / RFI";
  if (spotType === "sb_bb") return "SB vs BB";
  if (spotType === "bb_iso") return "BB iso";
  if (spotType === "cbet") return "C-bet";
  if (spotType === "vs_cbet") return "Vs c-bet";
  return spotType.replaceAll("_", " ");
}

export function leakWeight(
  spot: { spotType: string; heroPos: string; villainPos: string },
  leaks: LeakRow[],
): number {
  let weight = 1;
  for (const leak of leaks) {
    if (leak.spotType !== spot.spotType) continue;
    const ev = Math.max(0, Number(leak.ev) || 0);
    let bump = 2 + ev * 4 + Math.min(6, leak.n);
    if (leak.heroPos && leak.heroPos === spot.heroPos) bump += 3;
    if (leak.villainPos && leak.villainPos === spot.villainPos) bump += 2;
    weight += bump;
  }
  return weight;
}

export function pickWeightedSpot<T extends { spotType: string; heroPos: string; villainPos: string }>(
  spots: T[],
  leaks: LeakRow[],
): T | undefined {
  if (!spots.length) return undefined;
  if (!leaks.length) return spots[Math.floor(Math.random() * spots.length)];
  const weights = spots.map((spot) => leakWeight(spot, leaks));
  const total = weights.reduce((a, b) => a + b, 0);
  let cursor = Math.random() * total;
  for (let i = 0; i < spots.length; i++) {
    cursor -= weights[i];
    if (cursor <= 0) return spots[i];
  }
  return spots[spots.length - 1];
}
