/** Malmuth-Harville ICM equities. Payouts are prize shares, not necessarily summing to 1. */
export function malmuthHarville(stacks: number[], payouts: number[]): number[] {
  const n = stacks.length;
  const eq = Array(n).fill(0);
  const total = stacks.reduce((a, b) => a + b, 0);
  if (total <= 0) return eq;
  const paid = Math.min(payouts.length, n);

  function rec(remaining: number[], place: number, prob: number) {
    if (place >= paid || remaining.length === 0 || prob <= 0) return;
    const remTotal = remaining.reduce((a, i) => a + stacks[i], 0);
    if (remTotal <= 0) return;
    for (const i of remaining) {
      const p = (stacks[i] / remTotal) * prob;
      eq[i] += p * (payouts[place] ?? 0);
      rec(
        remaining.filter((x) => x !== i),
        place + 1,
        p,
      );
    }
  }

  rec(
    stacks.map((_, i) => i),
    0,
    1,
  );
  return eq;
}

export const PAYOUTS: Record<string, number[]> = {
  chip_ev: [1],
  early: [0.3, 0.2, 0.15, 0.12, 0.1, 0.08, 0.05],
  mid: [0.28, 0.18, 0.14, 0.11, 0.09, 0.08, 0.07, 0.05],
  bubble: [0.22, 0.16, 0.13, 0.11, 0.1, 0.09, 0.08, 0.06, 0.05],
  final_table: [0.32, 0.2, 0.14, 0.11, 0.09, 0.07, 0.04, 0.03],
  uneven_ft: [1519, 1096, 794, 576, 417, 306, 224, 164],
};

export function icmEquityForHero(stacks: number[], hero: number, stage: string): number {
  const payouts = PAYOUTS[stage] ?? PAYOUTS.chip_ev;
  if (stage === "chip_ev") {
    const t = stacks.reduce((a, b) => a + b, 0);
    return t > 0 ? stacks[hero] / t : 0;
  }
  return malmuthHarville(stacks, payouts)[hero] ?? 0;
}

/** Risk premium: extra equity needed to call an all-in under ICM vs chip EV. */
export function icmRiskPremium(stacks: number[], hero: number, villain: number, stage: string, risk: number): number {
  if (stage === "chip_ev") return 0;
  const win = stacks.slice();
  const lose = stacks.slice();
  win[hero] += risk;
  win[villain] = Math.max(0, win[villain] - risk);
  lose[hero] = Math.max(0, lose[hero] - risk);
  lose[villain] += risk;
  const eqNow = icmEquityForHero(stacks, hero, stage);
  const eqWin = icmEquityForHero(win, hero, stage);
  const eqLose = icmEquityForHero(lose, hero, stage);
  const chipNeed = risk / (stacks[hero] + stacks[villain] || 1);
  const icmNeed = (eqNow - eqLose) / Math.max(1e-9, eqWin - eqLose);
  return Math.max(0, icmNeed - chipNeed);
}

export function defaultStacks(heroBb: number, stage: string): number[] {
  if (stage === "uneven_ft") return [20, 38, 11, 25, 60, 9, 30, 15];
  if (stage === "final_table") return [28, 22, 18, 16, 14, 12, 10, 8].map((x, i) => (i === 0 ? heroBb : x));
  if (stage === "bubble") return [heroBb, heroBb * 1.4, heroBb * 0.7, heroBb * 1.1, heroBb * 0.9, heroBb * 1.6, heroBb * 0.5, heroBb];
  return Array(8).fill(heroBb);
}
