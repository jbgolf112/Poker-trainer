import { THREE_BET_EXPANSION_SPOTS } from "./threeBetExpansion";

export type MultiStreet = "flop" | "turn" | "river";

export type MultiStreetPrior = "open" | "call" | "3bet" | "limp" | "check";

export type MultiStreetExample = {
  hand: string;
  mix: Record<string, number>;
  ev?: number;
};

export type MultiStreetNode = {
  id: string;
  spotId: string;
  label: string;
  street: MultiStreet;
  actor: string;
  heroPos: string;
  villainPos: string;
  stackBb: number;
  remainBb: number;
  potBb: number;
  facingBetBb?: number;
  spotType: "cbet" | "vs_cbet";
  vs?: string;
  actions: string[];
  freqs: Record<string, number>;
  ev?: number;
  exampleHands?: MultiStreetExample[];
  exampleHandsSource?: string;
  continueActions: string[];
  board: string[];
  history: string[];
  context: string;
  heroPrior: MultiStreetPrior;
  opener?: string;
  line: "3bp" | "srp" | "limp";
  potType: "3-Bet Pot" | "Limped Pot" | "SRP";
};

export type MultiStreetSpot = {
  id: string;
  stackBb: number;
  potType: "3-Bet Pot" | "Limped Pot" | "SRP";
  matchup: string;
  preflopLine: string;
  board: { flop: string; turn: string; river: string };
  seats: [string, string];
  preflop: Array<[string, string]>;
  nodes: MultiStreetNode[];
};

function cards(raw: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 2) out.push(raw.slice(i, i + 2));
  return out;
}

function actionId(label: string): string {
  if (label === "Check") return "check";
  if (label === "Call") return "call";
  if (label === "Fold") return "fold";
  if (label.startsWith("Bet ")) return `bet_${label.slice(4)}`;
  if (label.startsWith("Raise ")) return `raise_${label.slice(6)}`;
  if (label.startsWith("Allin")) return "shove";
  return label;
}

function boardFor(spotBoard: { flop: string; turn: string; river: string }, street: MultiStreet): string[] {
  const flop = cards(spotBoard.flop);
  if (street === "flop") return flop;
  if (street === "turn") return [...flop, spotBoard.turn];
  return [...flop, spotBoard.turn, spotBoard.river];
}

function facingBet(vs?: string): number | undefined {
  if (!vs) return undefined;
  const bet = vs.match(/Bet ([0-9.]+)/);
  if (bet) return Number(bet[1]);
  return undefined;
}

type RawAction = { label: string; freq: number };
type RawNode = {
  street: MultiStreet;
  actor: string;
  vs?: string;
  pot_bb: number;
  eff_stack_bb: number;
  ev?: number;
  actions: RawAction[];
  example_hands?: Array<{ hand: string; mix: Record<string, number>; ev?: number }>;
  example_hands_source?: string;
};

function buildNode(
  spot: Omit<MultiStreetSpot, "nodes">,
  raw: RawNode,
  index: number,
  priorHistory: string[],
  continueActions: string[],
  heroPrior: MultiStreetPrior,
  opener?: string,
): MultiStreetNode {
  const freqs: Record<string, number> = {};
  const actions: string[] = [];
  for (const action of raw.actions) {
    const id = actionId(action.label);
    freqs[id] = action.freq;
    actions.push(id);
  }
  const villainPos = spot.seats[0] === raw.actor ? spot.seats[1] : spot.seats[0];
  const facing = facingBet(raw.vs);
  const spotType = facing || raw.vs ? "vs_cbet" : "cbet";
  const exampleHands = raw.example_hands?.map((row) => {
    const mix: Record<string, number> = {};
    for (const [label, pct] of Object.entries(row.mix)) mix[actionId(label)] = pct;
    return { hand: row.hand, mix, ev: row.ev };
  });
  return {
    id: `${spot.id}_${raw.street}_${raw.actor}_${index}`,
    spotId: spot.id,
    label: `${spot.stackBb}bb ${spot.potType} · ${raw.actor} ${raw.street}${raw.vs ? ` vs ${raw.vs}` : ""}`,
    street: raw.street,
    actor: raw.actor,
    heroPos: raw.actor,
    villainPos,
    stackBb: spot.stackBb,
    remainBb: raw.eff_stack_bb,
    potBb: raw.pot_bb,
    facingBetBb: facing,
    spotType,
    vs: raw.vs,
    actions,
    freqs,
    ev: raw.ev,
    exampleHands,
    exampleHandsSource: raw.example_hands_source,
    continueActions,
    board: boardFor(spot.board, raw.street),
    history: [...priorHistory, `${raw.actor} Take action`],
    context: `${spot.matchup} · ${spot.potType} · ${spot.stackBb}bb · ${raw.street}`,
    heroPrior,
    opener,
    line: spot.potType === "3-Bet Pot" ? "3bp" : spot.potType === "Limped Pot" ? "limp" : "srp",
    potType: spot.potType,
  };
}

const FOLDS_TO_BTN: Array<[string, string]> = [
  ["UTG", "fold"],
  ["UTG+1", "fold"],
  ["LJ", "fold"],
  ["HJ", "fold"],
  ["CO", "fold"],
];

const SPOT_SB_BTN_35: Omit<MultiStreetSpot, "nodes"> = {
  id: "sb_vs_btn_35bb_3bp",
  stackBb: 35,
  potType: "3-Bet Pot",
  matchup: "SB (OOP) vs BTN (IP)",
  preflopLine: "UTG-CO fold, BTN Raise 2, SB Raise 6.5, BB fold, BTN Call",
  board: { flop: "Ts3d2c", turn: "5h", river: "Jc" },
  seats: ["SB", "BTN"],
  preflop: [...FOLDS_TO_BTN, ["BTN", "raise"], ["SB", "3bet"], ["BB", "fold"], ["BTN", "call"]],
};

const SPOT_SB_BB_30: Omit<MultiStreetSpot, "nodes"> = {
  id: "sb_vs_bb_30bb_limp",
  stackBb: 30,
  potType: "Limped Pot",
  matchup: "SB (OOP) vs BB (IP)",
  preflopLine: "UTG-BTN fold, SB Call (limp), BB Check",
  board: { flop: "As9d7c", turn: "3h", river: "Ad" },
  seats: ["SB", "BB"],
  preflop: [...FOLDS_TO_BTN, ["BTN", "fold"], ["SB", "limp"], ["BB", "check"]],
};

const SPOT_BTN_BB_50: Omit<MultiStreetSpot, "nodes"> = {
  id: "btn_vs_bb_50bb_srp",
  stackBb: 50,
  potType: "SRP",
  matchup: "BB (OOP) vs BTN (IP)",
  preflopLine: "UTG-CO fold, BTN Raise 2.1 (solution open size), SB fold, BB Call",
  board: { flop: "Ks7d2c", turn: "9h", river: "4s" },
  seats: ["BB", "BTN"],
  preflop: [...FOLDS_TO_BTN, ["BTN", "raise"], ["SB", "fold"], ["BB", "call"]],
};

const SPOT_CO_BB_20: Omit<MultiStreetSpot, "nodes"> = {
  id: "co_vs_bb_20bb_srp",
  stackBb: 20,
  potType: "SRP",
  matchup: "BB (OOP) vs CO (IP)",
  preflopLine: "UTG-HJ fold, CO Raise 2, BTN fold, SB fold, BB Call",
  board: { flop: "Qs8d4c", turn: "Th", river: "2s" },
  seats: ["BB", "CO"],
  preflop: [
    ["UTG", "fold"],
    ["UTG+1", "fold"],
    ["LJ", "fold"],
    ["HJ", "fold"],
    ["CO", "raise"],
    ["BTN", "fold"],
    ["SB", "fold"],
    ["BB", "call"],
  ],
};

function history35(until: number): string[] {
  const lines = ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Raise 2", "SB Raise 6.5", "BB Fold", "BTN Call"];
  const extra = [
    [],
    ["SB Bet 3"],
    ["SB Bet 3", "BTN Call"],
    ["SB Bet 3", "BTN Call", "SB Bet 8.9"],
    ["SB Bet 3", "BTN Call", "SB Bet 8.9", "BTN Call"],
  ];
  return [...lines, ...(extra[until] ?? [])];
}

function history30(until: number): string[] {
  const lines = ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Fold", "SB Limp 1", "BB Check"];
  const extra = [
    [],
    ["SB Bet 1.5"],
    ["SB Bet 1.5", "BB Call"],
    ["SB Bet 1.5", "BB Call", "SB Check"],
    ["SB Bet 1.5", "BB Call", "SB Check", "BB Bet 1.5"],
    ["SB Bet 1.5", "BB Call", "SB Check", "BB Bet 1.5", "SB Call"],
  ];
  return [...lines, ...(extra[until] ?? [])];
}

function history50(until: number): string[] {
  const lines = ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Raise 2.1", "SB Fold", "BB Call"];
  const extra = [
    [],
    ["BB Check"],
    ["BB Check", "BTN Bet 1.9"],
    ["BB Check", "BTN Bet 1.9", "BB Call"],
    ["BB Check", "BTN Bet 1.9", "BB Call", "BB Check"],
    ["BB Check", "BTN Bet 1.9", "BB Call", "BB Check", "BTN Bet 10.8"],
    ["BB Check", "BTN Bet 1.9", "BB Call", "BB Check", "BTN Bet 10.8", "BB Call"],
    ["BB Check", "BTN Bet 1.9", "BB Call", "BB Check", "BTN Bet 10.8", "BB Call", "BB Check"],
  ];
  return [...lines, ...(extra[until] ?? [])];
}

function history20(until: number): string[] {
  const lines = ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Raise 2", "BTN Fold", "SB Fold", "BB Call"];
  const extra = [
    [],
    ["BB Check"],
    ["BB Check", "CO Bet 1.1"],
    ["BB Check", "CO Bet 1.1", "BB Call"],
    ["BB Check", "CO Bet 1.1", "BB Call", "BB Check"],
    ["BB Check", "CO Bet 1.1", "BB Call", "BB Check", "CO Bet 5.1"],
    ["BB Check", "CO Bet 1.1", "BB Call", "BB Check", "CO Bet 5.1", "BB Call"],
    ["BB Check", "CO Bet 1.1", "BB Call", "BB Check", "CO Bet 5.1", "BB Call", "BB Check"],
  ];
  return [...lines, ...(extra[until] ?? [])];
}

const BASE_MULTISTREET_SPOTS: MultiStreetSpot[] = [
  {
    ...SPOT_SB_BTN_35,
    nodes: [
      buildNode(SPOT_SB_BTN_35, { street: "flop", actor: "SB", pot_bb: 15, eff_stack_bb: 28.5, actions: [{ label: "Bet 3", freq: 99.9 }, { label: "Check", freq: 0.1 }] }, 0, history35(0), ["bet_3"], "3bet", "BTN"),
      buildNode(SPOT_SB_BTN_35, { street: "flop", actor: "BTN", vs: "Bet 3", pot_bb: 18, eff_stack_bb: 28.5, actions: [{ label: "Raise 8.3", freq: 0 }, { label: "Call", freq: 92.7 }, { label: "Fold", freq: 7.3 }] }, 1, history35(1), ["call"], "call", "BTN"),
      buildNode(SPOT_SB_BTN_35, { street: "turn", actor: "SB", pot_bb: 21, eff_stack_bb: 25.5, actions: [{ label: "Bet 8.9", freq: 51.4 }, { label: "Check", freq: 48.6 }] }, 2, history35(2), ["bet_8.9"], "3bet", "BTN"),
      buildNode(SPOT_SB_BTN_35, { street: "turn", actor: "BTN", vs: "Bet 8.9", pot_bb: 29.9, eff_stack_bb: 25.5, actions: [{ label: "Allin 25.5", freq: 9.8 }, { label: "Call", freq: 60.0 }, { label: "Fold", freq: 30.2 }] }, 3, history35(3), ["call"], "call", "BTN"),
      buildNode(
        SPOT_SB_BTN_35,
        {
          street: "river",
          actor: "SB",
          pot_bb: 38.8,
          eff_stack_bb: 16.6,
          actions: [{ label: "Allin 16.6", freq: 74.3 }, { label: "Check", freq: 25.7 }],
          example_hands: [
            { hand: "AcKc", mix: { "Allin 16.6": 10.8, Check: 89.2 } },
            { hand: "AdKd", mix: { "Allin 16.6": 2.1, Check: 97.9 } },
            { hand: "AhKh", mix: { "Allin 16.6": 0, Check: 100 } },
            { hand: "AsKs", mix: { "Allin 16.6": 0, Check: 100 } },
          ],
          example_hands_source: "Summary tab rows (per-combo)",
        },
        4,
        history35(4),
        [],
        "3bet",
        "BTN",
      ),
    ],
  },
  {
    ...SPOT_SB_BB_30,
    nodes: [
      buildNode(SPOT_SB_BB_30, { street: "flop", actor: "SB", pot_bb: 3, eff_stack_bb: 29, ev: 1.61, actions: [{ label: "Bet 1.5", freq: 43.0 }, { label: "Check", freq: 57.0 }] }, 0, history30(0), ["bet_1.5"], "limp"),
      buildNode(SPOT_SB_BB_30, { street: "flop", actor: "BB", vs: "Bet 1.5", pot_bb: 4.5, eff_stack_bb: 29, actions: [{ label: "Raise 5", freq: 0 }, { label: "Call", freq: 67.3 }, { label: "Fold", freq: 32.7 }] }, 1, history30(1), ["call"], "check"),
      buildNode(SPOT_SB_BB_30, { street: "turn", actor: "SB", pot_bb: 6, eff_stack_bb: 27.5, ev: 2.8, actions: [{ label: "Bet 6.6", freq: 27.0 }, { label: "Check", freq: 73.0 }] }, 2, history30(2), ["check"], "limp"),
      buildNode(SPOT_SB_BB_30, { street: "turn", actor: "BB", vs: "Check", pot_bb: 6, eff_stack_bb: 27.5, ev: 3.86, actions: [{ label: "Bet 1.5", freq: 56.9 }, { label: "Check", freq: 43.1 }] }, 3, history30(3), ["bet_1.5"], "check"),
      buildNode(SPOT_SB_BB_30, { street: "turn", actor: "SB", vs: "Check, Bet 1.5", pot_bb: 7.5, eff_stack_bb: 27.5, actions: [{ label: "Raise 8.7", freq: 7.5 }, { label: "Call", freq: 58.1 }, { label: "Fold", freq: 34.5 }] }, 4, history30(4), ["call"], "limp"),
      buildNode(SPOT_SB_BB_30, { street: "river", actor: "SB", pot_bb: 9, eff_stack_bb: 26, ev: 4.58, actions: [{ label: "Bet 1.8", freq: 27.7 }, { label: "Check", freq: 72.3 }] }, 5, history30(5), [], "limp"),
    ],
  },
  {
    ...SPOT_BTN_BB_50,
    nodes: [
      buildNode(SPOT_BTN_BB_50, { street: "flop", actor: "BB", pot_bb: 5.7, eff_stack_bb: 47.9, actions: [{ label: "Bet 1.9", freq: 0 }, { label: "Check", freq: 100 }] }, 0, history50(0), ["check"], "call", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "flop", actor: "BTN", vs: "Check", pot_bb: 5.7, eff_stack_bb: 47.9, actions: [{ label: "Bet 1.9", freq: 96.4 }, { label: "Check", freq: 3.6 }] }, 1, history50(1), ["bet_1.9"], "open", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "flop", actor: "BB", vs: "Bet 1.9", pot_bb: 7.6, eff_stack_bb: 47.9, actions: [{ label: "Raise 3.8", freq: 28.1 }, { label: "Call", freq: 26.2 }, { label: "Fold", freq: 45.7 }] }, 2, history50(2), ["call"], "call", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "turn", actor: "BB", pot_bb: 9.5, eff_stack_bb: 46, actions: [{ label: "Bet 1.9", freq: 0 }, { label: "Check", freq: 100 }] }, 3, history50(3), ["check"], "call", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "turn", actor: "BTN", vs: "Check", pot_bb: 9.5, eff_stack_bb: 46, actions: [{ label: "Bet 10.8", freq: 48.5 }, { label: "Check", freq: 51.5 }] }, 4, history50(4), ["bet_10.8"], "open", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "turn", actor: "BB", vs: "Bet 10.8", pot_bb: 20.3, eff_stack_bb: 46, actions: [{ label: "Raise 23.3", freq: 2.6 }, { label: "Call", freq: 43.4 }, { label: "Fold", freq: 53.9 }] }, 5, history50(5), ["call"], "call", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "river", actor: "BB", pot_bb: 31.1, eff_stack_bb: 35.2, actions: [{ label: "Bet 6.2", freq: 9.5 }, { label: "Check", freq: 90.5 }] }, 6, history50(6), ["check"], "call", "BTN"),
      buildNode(SPOT_BTN_BB_50, { street: "river", actor: "BTN", vs: "Check", pot_bb: 31.1, eff_stack_bb: 35.2, actions: [{ label: "Allin 35.2", freq: 45.6 }, { label: "Check", freq: 54.4 }] }, 7, history50(7), [], "open", "BTN"),
    ],
  },
  {
    ...SPOT_CO_BB_20,
    nodes: [
      buildNode(SPOT_CO_BB_20, { street: "flop", actor: "BB", pot_bb: 5.5, eff_stack_bb: 18, actions: [{ label: "Allin 18", freq: 0 }, { label: "Check", freq: 100 }] }, 0, history20(0), ["check"], "call", "CO"),
      buildNode(SPOT_CO_BB_20, { street: "flop", actor: "CO", vs: "Check", pot_bb: 5.5, eff_stack_bb: 18, actions: [{ label: "Bet 1.1", freq: 96.9 }, { label: "Check", freq: 3.1 }] }, 1, history20(1), ["bet_1.1"], "open", "CO"),
      buildNode(SPOT_CO_BB_20, { street: "flop", actor: "BB", vs: "Bet 1.1", pot_bb: 6.6, eff_stack_bb: 18, actions: [{ label: "Raise 4", freq: 25.7 }, { label: "Call", freq: 38.3 }, { label: "Fold", freq: 35.9 }] }, 2, history20(2), ["call"], "call", "CO"),
      buildNode(SPOT_CO_BB_20, { street: "turn", actor: "BB", pot_bb: 7.7, eff_stack_bb: 16.9, actions: [{ label: "Allin 16.9", freq: 0 }, { label: "Check", freq: 100 }] }, 3, history20(3), ["check"], "call", "CO"),
      buildNode(SPOT_CO_BB_20, { street: "turn", actor: "CO", vs: "Check", pot_bb: 7.7, eff_stack_bb: 16.9, actions: [{ label: "Bet 5.1", freq: 68.5 }, { label: "Check", freq: 31.5 }] }, 4, history20(4), ["bet_5.1"], "open", "CO"),
      buildNode(SPOT_CO_BB_20, { street: "turn", actor: "BB", vs: "Bet 5.1", pot_bb: 12.8, eff_stack_bb: 16.9, actions: [{ label: "Allin 16.9", freq: 12.1 }, { label: "Call", freq: 41.9 }, { label: "Fold", freq: 46.0 }] }, 5, history20(5), ["call"], "call", "CO"),
      buildNode(SPOT_CO_BB_20, { street: "river", actor: "BB", pot_bb: 17.9, eff_stack_bb: 11.8, actions: [{ label: "Allin 11.8", freq: 0 }, { label: "Check", freq: 100 }] }, 6, history20(6), ["check"], "call", "CO"),
      buildNode(
        SPOT_CO_BB_20,
        {
          street: "river",
          actor: "CO",
          vs: "Check",
          pot_bb: 17.9,
          eff_stack_bb: 11.8,
          actions: [{ label: "Allin 11.8", freq: 66.3 }, { label: "Check", freq: 33.7 }],
          example_hands: [
            { hand: "QhJh", mix: { "Allin 11.8": 100, Check: 0 }, ev: 15.53 },
            { hand: "QdJd", mix: { "Allin 11.8": 100, Check: 0 }, ev: 16.03 },
            { hand: "QcJc", mix: { "Allin 11.8": 100, Check: 0 }, ev: 15.47 },
            { hand: "AsKs", mix: { "Allin 11.8": 1.7, Check: 98.3 }, ev: 0.31 },
            { hand: "AhKh", mix: { "Allin 11.8": 3.5, Check: 96.5 }, ev: 0.33 },
            { hand: "AdKd", mix: { "Allin 11.8": 0.4, Check: 99.6 }, ev: 0.31 },
            { hand: "AcKc", mix: { "Allin 11.8": 0.9, Check: 99.1 }, ev: 0.28 },
          ],
          example_hands_source: "Summary tab rows (per-combo)",
        },
        7,
        history20(7),
        [],
        "open",
        "CO",
      ),
    ],
  },
];

export const MULTISTREET_SPOTS: MultiStreetSpot[] = [...BASE_MULTISTREET_SPOTS, ...THREE_BET_EXPANSION_SPOTS];

const NODE_BY_ID = new Map(MULTISTREET_SPOTS.flatMap((spot) => spot.nodes.map((node) => [node.id, node] as const)));

export function multistreetSpot(id: string | undefined): MultiStreetSpot | null {
  return MULTISTREET_SPOTS.find((spot) => spot.id === id) ?? null;
}

export function multistreetNode(id: string | undefined): MultiStreetNode | null {
  if (!id) return null;
  return NODE_BY_ID.get(id) ?? null;
}

export function isMultistreetNode(id: string | undefined): boolean {
  return Boolean(multistreetNode(id));
}

export function pruneMultiFreqs(freqs: Record<string, number>, threshold = 3): Record<string, number> {
  const entries = Object.entries(freqs).filter(([, value]) => value > 0);
  if (!entries.length) return { ...freqs };
  let best = entries[0][0];
  let bestVal = entries[0][1];
  for (const [action, value] of entries) {
    if (value > bestVal) {
      best = action;
      bestVal = value;
    }
  }
  const out: Record<string, number> = {};
  let rolled = 0;
  for (const [action, value] of entries) {
    if (value < threshold && action !== best) rolled += value;
    else out[action] = (out[action] ?? 0) + value;
  }
  out[best] = (out[best] ?? 0) + rolled;
  for (const [action, value] of Object.entries(out)) out[action] = Math.round(value * 10) / 10;
  return out;
}

export function exampleMixFor(node: MultiStreetNode, heroCardsExact?: string[]): Record<string, number> | null {
  if (!node.exampleHands?.length || !heroCardsExact || heroCardsExact.length !== 2) return null;
  const dealt = [...heroCardsExact].sort().join("");
  const hit = node.exampleHands.find((row) => {
    const cards = row.hand.match(/.{2}/g) ?? [];
    return cards.sort().join("") === dealt;
  });
  return hit?.mix ?? null;
}

export function multistreetQueue(format: "online" | "live", icmStage: string, stackBb: number | null) {
  if (icmStage !== "chip_ev" && icmStage !== "early" && icmStage !== "mid") return [];
  return MULTISTREET_SPOTS.filter((spot) => stackBb == null || Math.abs(spot.stackBb - stackBb) < 0.6).flatMap((spot) =>
    spot.nodes.map((node) => ({
      spotType: node.spotType,
      heroPos: node.heroPos,
      villainPos: node.villainPos,
      heroHand: "AJo",
      stackBb: node.stackBb,
      format,
      icmStage,
      nodeId: node.id,
      street: node.street,
      potBb: node.potBb,
      opener: node.opener,
      heroPrior: node.heroPrior === "check" ? "none" : node.heroPrior,
      line: node.line === "limp" ? undefined : node.line,
    })),
  );
}

export function pickWeightedAction(freqs: Record<string, number>): string {
  const entries = Object.entries(freqs).filter(([, value]) => value > 0);
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  let roll = Math.random() * (total || 1);
  for (const [action, value] of entries) {
    roll -= value;
    if (roll <= 0) return action;
  }
  return entries[entries.length - 1]?.[0] ?? "check";
}

export function samePreflopLine(history: Array<{ seat: string; action: string; street: string }>, expected: Array<[string, string]>) {
  const pre = history.filter((step) => step.street === "preflop");
  if (pre.length !== expected.length) return false;
  return expected.every(([seat, action], i) => pre[i]?.seat === seat && pre[i]?.action === action);
}
