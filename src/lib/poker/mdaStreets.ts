export type MdaCell = { n: number; pct: Record<string, number> };

export type StreetPot = "SRP" | "3BP";
export type StreetPos = "IP" | "OOP" | "ALL";

/** Verified 25-35bb overall cells from the 6,800,807-hand 2026 MDA. 30bb hands use this bucket. */
export const MDA_25_35: Record<StreetPot, Record<string, Record<StreetPos, MdaCell>>> = {
  SRP: {
    flop_cbet: {
      IP: { n: 224337, pct: { cbet: 78.22, check: 21.78 } },
      OOP: { n: 85222, pct: { cbet: 57.65, check: 42.35 } },
      ALL: { n: 309559, pct: { cbet: 72.56, check: 27.44 } },
    },
    fold_to_flop_cbet: {
      IP: { n: 49122, pct: { fold: 36.18, call: 52.09, raise: 11.73 } },
      OOP: { n: 175435, pct: { fold: 45.78, call: 41.9, raise: 12.32 } },
      ALL: { n: 224557, pct: { fold: 43.68, call: 44.13, raise: 12.19 } },
    },
    turn_barrel: {
      IP: { n: 67668, pct: { barrel: 53.87, check: 46.13 } },
      OOP: { n: 25303, pct: { barrel: 55.76, check: 44.24 } },
      ALL: { n: 92971, pct: { barrel: 54.38, check: 45.62 } },
    },
    fold_to_turn_barrel: {
      IP: { n: 14099, pct: { fold: 37.22, call: 51.17, raise: 11.61 } },
      OOP: { n: 36435, pct: { fold: 45.89, call: 42.58, raise: 11.53 } },
      ALL: { n: 50534, pct: { fold: 43.47, call: 44.98, raise: 11.55 } },
    },
    turn_delayed_cbet: {
      IP: { n: 27453, pct: { bet: 50.56, check: 49.44 } },
      OOP: { n: 27728, pct: { bet: 39.54, check: 60.46 } },
      ALL: { n: 55181, pct: { bet: 45.02, check: 54.98 } },
    },
    fold_to_turn_delayed_cbet: {
      IP: { n: 10962, pct: { fold: 46.33, continue: 53.67 } },
      OOP: { n: 13876, pct: { fold: 57.74, continue: 42.26 } },
      ALL: { n: 24838, pct: { fold: 52.71, continue: 47.29 } },
    },
    river_triple_barrel: {
      IP: { n: 12675, pct: { bet: 50.78, check: 49.22 } },
      OOP: { n: 6637, pct: { bet: 57.09, check: 42.91 } },
      ALL: { n: 19312, pct: { bet: 52.95, check: 47.05 } },
    },
    fold_to_river_triple_barrel: {
      IP: { n: 3785, pct: { fold: 40.45, call: 50.52, raise: 9.04 } },
      OOP: { n: 6423, pct: { fold: 54.43, call: 42.19, raise: 3.38 } },
      ALL: { n: 10208, pct: { fold: 49.25, call: 45.28, raise: 5.48 } },
    },
  },
  "3BP": {
    flop_cbet: {
      IP: { n: 28655, pct: { cbet: 84.19, check: 15.81 } },
      OOP: { n: 20251, pct: { cbet: 78.35, check: 21.65 } },
      ALL: { n: 48906, pct: { cbet: 81.77, check: 18.23 } },
    },
    fold_to_flop_cbet: {
      IP: { n: 15858, pct: { fold: 37.48, call: 46.21, raise: 16.31 } },
      OOP: { n: 24116, pct: { fold: 41.28, call: 41.86, raise: 16.87 } },
      ALL: { n: 39974, pct: { fold: 39.77, call: 43.58, raise: 16.65 } },
    },
    turn_barrel: {
      IP: { n: 9128, pct: { barrel: 56.27, check: 43.73 } },
      OOP: { n: 6737, pct: { barrel: 60, check: 40 } },
      ALL: { n: 15865, pct: { barrel: 57.85, check: 42.15 } },
    },
    fold_to_turn_barrel: {
      IP: { n: 4041, pct: { fold: 39.35, call: 50.9, raise: 9.75 } },
      OOP: { n: 5132, pct: { fold: 44.04, call: 43.63, raise: 12.33 } },
      ALL: { n: 9173, pct: { fold: 41.97, call: 46.83, raise: 11.2 } },
    },
    turn_delayed_cbet: {
      IP: { n: 2509, pct: { bet: 54.44, check: 45.56 } },
      OOP: { n: 3407, pct: { bet: 46.23, check: 53.77 } },
      ALL: { n: 5916, pct: { bet: 49.71, check: 50.29 } },
    },
    fold_to_turn_delayed_cbet: {
      IP: { n: 1574, pct: { fold: 45.17, continue: 54.83 } },
      OOP: { n: 1365, pct: { fold: 51.28, continue: 48.72 } },
      ALL: { n: 2939, pct: { fold: 48.01, continue: 51.99 } },
    },
    river_triple_barrel: {
      IP: { n: 922, pct: { bet: 63.77, check: 36.23 } },
      OOP: { n: 850, pct: { bet: 66.94, check: 33.06 } },
      ALL: { n: 1772, pct: { bet: 65.29, check: 34.71 } },
    },
    fold_to_river_triple_barrel: {
      IP: { n: 569, pct: { fold: 36.56, call: 56.77, raise: 6.68 } },
      OOP: { n: 588, pct: { fold: 45.92, call: 52.55, raise: 1.53 } },
      ALL: { n: 1157, pct: { fold: 41.31, call: 54.62, raise: 4.06 } },
    },
  },
};

/** Verified 25-35bb preflop cells used by Full Hand villain responses. */
export const PREFLOP_25_35 = {
  btnVsCo: { n: 140848, pct: { fold: 75.72, call: 14.57, "3bet": 7.71, "3bet_shove": 1.99 } },
  bbVsBtn: { n: 92705, pct: { fold: 36.82, call: 49.7, "3bet": 7.59, "3bet_shove": 5.89 } },
  coVsBtn3bet: { n: 11802, pct: { fold: 54.02, call: 29, "4bet": 2.57, "4bet_shove": 14.41 } },
  btnVsBb3bet: { n: 15521, pct: { fold: 64.69, call: 24.47, "4bet": 1.15, "4bet_shove": 9.69 } },
};

export function mdaStreet(pot: StreetPot, stat: string, pos: StreetPos = "ALL"): MdaCell {
  return MDA_25_35[pot][stat][pos] ?? MDA_25_35[pot][stat].ALL;
}

export function citeMda(pot: StreetPot, stat: string, pos: StreetPos = "ALL"): string {
  const cell = mdaStreet(pot, stat, pos);
  const freqs = Object.entries(cell.pct)
    .map(([action, pct]) => `${action} ${pct}%`)
    .join(", ");
  return `2026 MDA ${pot} ${stat.replaceAll("_", " ")} ${pos} 25-35bb: ${freqs} (n=${cell.n.toLocaleString()}).`;
}
