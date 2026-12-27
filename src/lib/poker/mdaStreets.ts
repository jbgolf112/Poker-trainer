export type MdaCell = { n: number; pct: Record<string, number> };

export type StreetPot = "SRP" | "3BP";
export type StreetPos = "IP" | "OOP" | "ALL";

/** Verified 25-35bb overall cells from the 10,288,800-hand 12-room 2026 MDA. 30bb hands use this bucket. */
export const MDA_25_35: Record<StreetPot, Record<string, Record<StreetPos, MdaCell>>> = {
  SRP: {
    flop_cbet: {
      IP: { n: 324263, pct: { cbet: 77.48, check: 22.52 } },
      OOP: { n: 127032, pct: { cbet: 58.39, check: 41.61 } },
      ALL: { n: 451295, pct: { cbet: 72.1, check: 27.9 } },
    },
    fold_to_flop_cbet: {
      IP: { n: 74126, pct: { fold: 36.63, call: 51.47, raise: 11.91 } },
      OOP: { n: 251125, pct: { fold: 45.93, call: 42.09, raise: 11.99 } },
      ALL: { n: 325251, pct: { fold: 43.81, call: 44.22, raise: 11.97 } },
    },
    turn_barrel: {
      IP: { n: 97330, pct: { barrel: 53.49, check: 46.51 } },
      OOP: { n: 37622, pct: { barrel: 56.35, check: 43.65 } },
      ALL: { n: 134952, pct: { barrel: 54.29, check: 45.71 } },
    },
    fold_to_turn_barrel: {
      IP: { n: 21176, pct: { fold: 36.5, call: 51.39, raise: 12.11 } },
      OOP: { n: 52023, pct: { fold: 45.11, call: 43.17, raise: 11.73 } },
      ALL: { n: 73199, pct: { fold: 42.62, call: 45.55, raise: 11.84 } },
    },
    turn_delayed_cbet: {
      IP: { n: 41344, pct: { bet: 50.65, check: 49.35 } },
      OOP: { n: 40569, pct: { bet: 39.79, check: 60.21 } },
      ALL: { n: 81913, pct: { bet: 45.27, check: 54.73 } },
    },
    fold_to_turn_delayed_cbet: {
      IP: { n: 16133, pct: { fold: 45.77, continue: 54.23 } },
      OOP: { n: 20932, pct: { fold: 56.96, continue: 43.04 } },
      ALL: { n: 37065, pct: { fold: 52.09, continue: 47.91 } },
    },
    river_triple_barrel: {
      IP: { n: 18202, pct: { bet: 50.06, check: 49.94 } },
      OOP: { n: 10014, pct: { bet: 57.95, check: 42.05 } },
      ALL: { n: 28216, pct: { bet: 52.86, check: 47.14 } },
    },
    fold_to_river_triple_barrel: {
      IP: { n: 5790, pct: { fold: 40.24, call: 49.6, raise: 10.16 } },
      OOP: { n: 9087, pct: { fold: 53.76, call: 42.47, raise: 3.77 } },
      ALL: { n: 14877, pct: { fold: 48.5, call: 45.24, raise: 6.26 } },
    },
  },
  "3BP": {
    flop_cbet: {
      IP: { n: 38688, pct: { cbet: 83.59, check: 16.41 } },
      OOP: { n: 28732, pct: { cbet: 77.28, check: 22.72 } },
      ALL: { n: 67420, pct: { cbet: 80.9, check: 19.1 } },
    },
    fold_to_flop_cbet: {
      IP: { n: 22179, pct: { fold: 37.88, call: 45.66, raise: 16.47 } },
      OOP: { n: 32314, pct: { fold: 41.72, call: 41.54, raise: 16.75 } },
      ALL: { n: 54493, pct: { fold: 40.15, call: 43.21, raise: 16.63 } },
    },
    turn_barrel: {
      IP: { n: 12064, pct: { barrel: 56.1, check: 43.9 } },
      OOP: { n: 9189, pct: { barrel: 60.65, check: 39.35 } },
      ALL: { n: 21253, pct: { barrel: 58.07, check: 41.93 } },
    },
    fold_to_turn_barrel: {
      IP: { n: 5570, pct: { fold: 38.99, call: 50.34, raise: 10.66 } },
      OOP: { n: 6759, pct: { fold: 43.73, call: 43.44, raise: 12.83 } },
      ALL: { n: 12329, pct: { fold: 41.59, call: 46.56, raise: 11.85 } },
    },
    turn_delayed_cbet: {
      IP: { n: 3547, pct: { bet: 54.55, check: 45.45 } },
      OOP: { n: 5091, pct: { bet: 46.77, check: 53.23 } },
      ALL: { n: 8638, pct: { bet: 49.97, check: 50.03 } },
    },
    fold_to_turn_delayed_cbet: {
      IP: { n: 2378, pct: { fold: 44.45, continue: 55.55 } },
      OOP: { n: 1933, pct: { fold: 51.84, continue: 48.16 } },
      ALL: { n: 4311, pct: { fold: 47.76, continue: 52.24 } },
    },
    river_triple_barrel: {
      IP: { n: 1215, pct: { bet: 63.62, check: 36.38 } },
      OOP: { n: 1199, pct: { bet: 66.72, check: 33.28 } },
      ALL: { n: 2414, pct: { bet: 65.16, check: 34.84 } },
    },
    fold_to_river_triple_barrel: {
      IP: { n: 799, pct: { fold: 35.17, call: 56.45, raise: 8.39 } },
      OOP: { n: 772, pct: { fold: 47.28, call: 51.04, raise: 1.68 } },
      ALL: { n: 1571, pct: { fold: 41.12, call: 53.79, raise: 5.09 } },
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
  return `Online pool habit · 10,288,800 hands · 12 rooms · ${pot} ${stat.replaceAll("_", " ")} ${pos} 25-35bb: ${freqs} (n=${cell.n.toLocaleString()}).`;
}
