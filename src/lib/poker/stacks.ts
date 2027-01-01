export const VERIFIED_STACKS = [4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100] as const;

export const STACKS_BY_ICM: Record<"chip_ev" | "final_table" | "bubble", number[]> = {
  chip_ev: [4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100],
  final_table: [10, 15, 20, 30, 40],
  bubble: [25, 40],
};

export function nearestVerifiedStack(stackBb: number, available: number[] = [...VERIFIED_STACKS]): number {
  const clamped = Math.max(4, Math.min(100, stackBb));
  let best = available[0] ?? 10;
  let dist = Math.abs(clamped - best);
  for (const depth of available) {
    const next = Math.abs(clamped - depth);
    if (next < dist) {
      best = depth;
      dist = next;
    }
  }
  return best;
}

export function stacksForIcm(icm: "chip_ev" | "final_table" | "bubble"): number[] {
  return STACKS_BY_ICM[icm] ?? [...VERIFIED_STACKS];
}
