import { dealFromRange, rangesForPostflopNode } from "./ranges";

function pruneFreqs(freqs: PostflopFreqs, threshold = 3): PostflopFreqs {
  const entries = Object.entries(freqs).filter(([, v]) => v > 0);
  if (!entries.length) return { ...freqs };
  let best = entries[0][0];
  let bestVal = entries[0][1];
  for (const [action, value] of entries) {
    if (value > bestVal) {
      best = action;
      bestVal = value;
    }
  }
  const out: PostflopFreqs = {};
  let rolled = 0;
  for (const [action, value] of entries) {
    if (value < threshold && action !== best) rolled += value;
    else out[action] = (out[action] ?? 0) + value;
  }
  out[best] = (out[best] ?? 0) + rolled;
  for (const [action, value] of Object.entries(out)) out[action] = Math.round(value * 10) / 10;
  return out;
}

export type Suit = "c" | "d" | "h" | "s";
export type Card = { rank: string; suit: Suit };

export type PostflopNodeId = "3bp_btn_cbet" | "3bp_co_vs_cbet" | "srp_btn_cbet" | "srp_bb_vs_cbet";

export type TextureBucket =
  | "Rainbow"
  | "Flush draw"
  | "Monotone"
  | "Not paired"
  | "Paired"
  | "Tripled"
  | "Disconnected"
  | "OESD possible"
  | "Connected"
  | "High A"
  | "High K"
  | "High Q"
  | "High J"
  | "High T"
  | "High 9"
  | "High 8"
  | "High 7"
  | "High 6"
  | "High 5"
  | "High 4"
  | "High 3"
  | "High 2";

export type PostflopFreqs = Record<string, number>;

export type PostflopNode = {
  id: PostflopNodeId;
  label: string;
  potType: "3bp" | "srp";
  heroPos: string;
  villainPos: string;
  stackBb: number;
  remainBb: number;
  potBb: number;
  spotType: "cbet" | "vs_cbet";
  facingBetBb?: number;
  actions: string[];
  overall: PostflopFreqs;
  buckets: Partial<Record<TextureBucket, PostflopFreqs>>;
  history: string[];
  context: string;
};

const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"] as const;
const SUITS: Suit[] = ["c", "d", "h", "s"];
const RANK_VAL: Record<string, number> = {
  A: 14, K: 13, Q: 12, J: 11, T: 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2,
};

function row(values: number[], keys: string[]): PostflopFreqs {
  const out: PostflopFreqs = {};
  keys.forEach((key, i) => {
    out[key] = values[i] ?? 0;
  });
  return out;
}

const BTN_3BP_KEYS = ["check", "bet_3.4", "bet_5.4", "bet_9", "bet_13.5", "shove"];
const CO_3BP_KEYS = ["fold", "call", "raise_8.5", "raise_13.6", "shove"];
const BTN_SRP_KEYS = ["check", "bet_1.4", "bet_2.2", "bet_3.7", "bet_6.4", "shove"];
const BB_SRP_KEYS = ["fold", "call", "raise_3.5", "raise_5.6", "raise_8.5", "shove"];

export const POSTFLOP_NODES: PostflopNode[] = [
  {
    id: "3bp_btn_cbet",
    label: "30bb 3-Bet Pot — BTN IP c-bet after CO check",
    potType: "3bp",
    heroPos: "BTN",
    villainPos: "CO",
    stackBb: 30,
    remainBb: 24.5,
    potBb: 13.5,
    spotType: "cbet",
    actions: BTN_3BP_KEYS,
    overall: row([10.6, 78.9, 9.9, 0.4, 0, 0.3], BTN_3BP_KEYS),
    buckets: {
      Rainbow: row([5.9, 86.8, 7.3, 0, 0, 0], BTN_3BP_KEYS),
      "Flush draw": row([13.4, 72.7, 12.6, 0.7, 0, 0.5], BTN_3BP_KEYS),
      Monotone: row([15.8, 84.0, 0.2, 0, 0, 0], BTN_3BP_KEYS),
      "Not paired": row([11.8, 75.6, 11.8, 0.5, 0, 0.3], BTN_3BP_KEYS),
      Paired: row([5.0, 94.7, 0.3, 0, 0, 0], BTN_3BP_KEYS),
      Tripled: row([0, 100, 0, 0, 0, 0], BTN_3BP_KEYS),
      Disconnected: row([7.9, 83.2, 8.9, 0, 0, 0], BTN_3BP_KEYS),
      "OESD possible": row([10.0, 80.0, 9.4, 0.2, 0, 0.5], BTN_3BP_KEYS),
      Connected: row([16.8, 68.8, 12.8, 1.5, 0, 0.2], BTN_3BP_KEYS),
      "High A": row([8.9, 79.2, 11.9, 0, 0, 0], BTN_3BP_KEYS),
      "High K": row([11.0, 74.9, 14.0, 0, 0, 0], BTN_3BP_KEYS),
      "High Q": row([10.3, 82.3, 7.2, 0.2, 0, 0], BTN_3BP_KEYS),
      "High J": row([20.6, 69.3, 6.0, 1.8, 0, 2.3], BTN_3BP_KEYS),
      "High T": row([11.8, 69.9, 16.9, 1.3, 0, 0], BTN_3BP_KEYS),
      "High 9": row([10.6, 76.3, 13.1, 0, 0, 0], BTN_3BP_KEYS),
      "High 8": row([4.3, 94.8, 0.9, 0, 0, 0], BTN_3BP_KEYS),
      "High 7": row([6.0, 90.8, 3.2, 0, 0, 0], BTN_3BP_KEYS),
      "High 6": row([1.2, 98.8, 0, 0, 0, 0], BTN_3BP_KEYS),
      "High 5": row([0.7, 99.3, 0, 0, 0, 0], BTN_3BP_KEYS),
      "High 4": row([0.5, 99.5, 0, 0, 0, 0], BTN_3BP_KEYS),
      "High 3": row([0, 100, 0, 0, 0, 0], BTN_3BP_KEYS),
      "High 2": row([0, 100, 0, 0, 0, 0], BTN_3BP_KEYS),
    },
    history: ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Raise 2", "BTN Raise 5.5", "SB Fold", "BB Fold", "CO Check"],
    context: "CO vs BTN · 3-Bet Pot · 30bb",
  },
  {
    id: "3bp_co_vs_cbet",
    label: "30bb 3-Bet Pot — CO OOP vs BTN 3.4bb c-bet",
    potType: "3bp",
    heroPos: "CO",
    villainPos: "BTN",
    stackBb: 30,
    remainBb: 24.5,
    potBb: 16.9,
    spotType: "vs_cbet",
    facingBetBb: 3.4,
    actions: CO_3BP_KEYS,
    overall: row([37.0, 35.1, 24.2, 0.7, 3.0], CO_3BP_KEYS),
    buckets: {
      Rainbow: row([38.6, 33.2, 25.5, 0.7, 2.0], CO_3BP_KEYS),
      "Flush draw": row([36.0, 35.8, 23.7, 0.8, 3.6], CO_3BP_KEYS),
      Monotone: row([34.3, 41.9, 19.0, 0.5, 4.3], CO_3BP_KEYS),
      "Not paired": row([35.2, 36.7, 24.3, 0.8, 3.1], CO_3BP_KEYS),
      Paired: row([44.1, 29.1, 24.0, 0.3, 2.6], CO_3BP_KEYS),
      Tripled: row([56.2, 23.7, 10.7, 4.0, 5.4], CO_3BP_KEYS),
      Disconnected: row([45.5, 26.4, 27.2, 0.2, 0.7], CO_3BP_KEYS),
      "OESD possible": row([34.8, 36.6, 24.9, 0.4, 3.2], CO_3BP_KEYS),
      Connected: row([29.9, 45.1, 16.3, 2.7, 6.1], CO_3BP_KEYS),
      "High A": row([46.2, 30.1, 21.6, 0.1, 2.0], CO_3BP_KEYS),
      "High K": row([38.5, 32.2, 28.6, 0.4, 0.4], CO_3BP_KEYS),
      "High Q": row([35.0, 35.1, 26.2, 1.2, 2.5], CO_3BP_KEYS),
      "High J": row([33.4, 31.5, 30.0, 1.2, 3.8], CO_3BP_KEYS),
      "High T": row([36.8, 29.9, 28.4, 1.1, 3.8], CO_3BP_KEYS),
      "High 9": row([29.3, 42.8, 21.4, 0.7, 5.8], CO_3BP_KEYS),
      "High 8": row([34.1, 39.9, 21.9, 1.2, 2.9], CO_3BP_KEYS),
      "High 7": row([28.5, 48.8, 17.2, 0.5, 5.0], CO_3BP_KEYS),
      "High 6": row([29.3, 52.1, 13.3, 0.3, 5.1], CO_3BP_KEYS),
      "High 5": row([32.7, 50.2, 8.4, 1.4, 7.3], CO_3BP_KEYS),
      "High 4": row([35.7, 49.8, 0.8, 3.1, 10.5], CO_3BP_KEYS),
      "High 3": row([43.4, 44.7, 0, 0, 11.9], CO_3BP_KEYS),
      "High 2": row([57.3, 24.9, 0, 0, 17.8], CO_3BP_KEYS),
    },
    history: ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Raise 2", "BTN Raise 5.5", "SB Fold", "BB Fold", "CO Check", "BTN Bet 3.4"],
    context: "CO vs BTN · 3-Bet Pot · 30bb",
  },
  {
    id: "srp_btn_cbet",
    label: "30bb SRP — BTN IP c-bet after BB check",
    potType: "srp",
    heroPos: "BTN",
    villainPos: "BB",
    stackBb: 30,
    remainBb: 28,
    potBb: 5.5,
    spotType: "cbet",
    actions: BTN_SRP_KEYS,
    overall: row([12.0, 48.7, 20.9, 18.1, 0.3, 0], BTN_SRP_KEYS),
    buckets: {
      Rainbow: row([12.7, 53.3, 14.8, 18.3, 0.8, 0], BTN_SRP_KEYS),
      "Flush draw": row([12.1, 47.8, 20.6, 19.5, 0, 0], BTN_SRP_KEYS),
      Monotone: row([5.2, 22.1, 71.7, 1.0, 0, 0], BTN_SRP_KEYS),
      "Not paired": row([12.3, 41.0, 24.6, 21.7, 0.4, 0], BTN_SRP_KEYS),
      Paired: row([10.6, 86.5, 2.9, 0, 0, 0], BTN_SRP_KEYS),
      Tripled: row([0, 30.8, 30.8, 38.5, 0, 0], BTN_SRP_KEYS),
      Disconnected: row([4.5, 57.1, 23.5, 14.8, 0.2, 0], BTN_SRP_KEYS),
      "OESD possible": row([12.3, 54.9, 12.0, 20.3, 0.5, 0], BTN_SRP_KEYS),
      Connected: row([22.7, 15.6, 45.8, 15.9, 0, 0], BTN_SRP_KEYS),
      "High A": row([0.4, 15.9, 42.2, 41.5, 0, 0], BTN_SRP_KEYS),
      "High K": row([2.4, 85.1, 10.2, 2.4, 0, 0], BTN_SRP_KEYS),
      "High Q": row([8.3, 72.5, 12.3, 6.8, 0, 0], BTN_SRP_KEYS),
      "High J": row([12.3, 61.5, 15.3, 10.4, 0.4, 0], BTN_SRP_KEYS),
      "High T": row([16.4, 48.8, 18.0, 15.4, 1.4, 0], BTN_SRP_KEYS),
      "High 9": row([26.9, 28.6, 19.1, 24.9, 0.6, 0], BTN_SRP_KEYS),
      "High 8": row([31.6, 23.7, 12.5, 30.6, 1.7, 0], BTN_SRP_KEYS),
      "High 7": row([34.6, 23.5, 35.9, 6.0, 0, 0], BTN_SRP_KEYS),
      "High 6": row([38.2, 25.5, 26.6, 9.7, 0, 0], BTN_SRP_KEYS),
      "High 5": row([39.8, 29.9, 2.9, 27.4, 0, 0], BTN_SRP_KEYS),
      "High 4": row([31.9, 45.1, 2.2, 20.8, 0, 0], BTN_SRP_KEYS),
      "High 3": row([11.1, 81.2, 0, 7.7, 0, 0], BTN_SRP_KEYS),
      "High 2": row([0, 0, 0, 100, 0, 0], BTN_SRP_KEYS),
    },
    history: ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Raise 2", "SB Fold", "BB Call", "BB Check"],
    context: "BB vs BTN · SRP · 30bb",
  },
  {
    id: "srp_bb_vs_cbet",
    label: "30bb SRP — BB OOP vs BTN 1.4bb c-bet",
    potType: "srp",
    heroPos: "BB",
    villainPos: "BTN",
    stackBb: 30,
    remainBb: 28,
    potBb: 6.9,
    spotType: "vs_cbet",
    facingBetBb: 1.4,
    actions: BB_SRP_KEYS,
    overall: row([42.0, 29.4, 18.5, 8.5, 1.5, 0], BB_SRP_KEYS),
    buckets: {
      Rainbow: row([43.4, 26.8, 20.0, 8.6, 1.2, 0], BB_SRP_KEYS),
      "Flush draw": row([41.5, 30.7, 17.4, 8.6, 1.8, 0], BB_SRP_KEYS),
      Monotone: row([30.0, 50.1, 17.5, 2.4, 0, 0], BB_SRP_KEYS),
      "Not paired": row([38.8, 36.7, 15.1, 7.2, 2.2, 0.1], BB_SRP_KEYS),
      Paired: row([48.7, 14.2, 25.8, 11.2, 0, 0], BB_SRP_KEYS),
      Tripled: row([53.8, 38.3, 6.9, 1.0, 0, 0], BB_SRP_KEYS),
      Disconnected: row([48.7, 20.2, 21.7, 9.2, 0.2, 0], BB_SRP_KEYS),
      "OESD possible": row([39.4, 32.4, 18.1, 8.1, 1.9, 0], BB_SRP_KEYS),
      Connected: row([32.5, 49.5, 5.7, 7.7, 4.0, 0.6], BB_SRP_KEYS),
      "High A": row([58.5, 27.4, 6.7, 6.5, 0.9, 0], BB_SRP_KEYS),
      "High K": row([44.0, 29.0, 21.4, 3.6, 1.9, 0], BB_SRP_KEYS),
      "High Q": row([40.5, 29.7, 22.4, 6.7, 0.7, 0], BB_SRP_KEYS),
      "High J": row([39.2, 31.2, 18.3, 8.9, 2.4, 0], BB_SRP_KEYS),
      "High T": row([39.1, 31.6, 16.7, 10.7, 1.9, 0.1], BB_SRP_KEYS),
      "High 9": row([41.8, 24.8, 18.1, 13.0, 2.1, 0.1], BB_SRP_KEYS),
      "High 8": row([42.3, 20.9, 21.9, 14.2, 0, 0.7], BB_SRP_KEYS),
      "High 7": row([34.9, 28.1, 11.7, 25.1, 0, 0.2], BB_SRP_KEYS),
      "High 6": row([30.7, 33.2, 9.0, 27.0, 0, 0], BB_SRP_KEYS),
      "High 5": row([29.8, 36.6, 0, 33.5, 0, 0], BB_SRP_KEYS),
      "High 4": row([31.0, 35.6, 0, 33.4, 0, 0], BB_SRP_KEYS),
      "High 3": row([31.5, 36.8, 0, 31.6, 0, 0], BB_SRP_KEYS),
      "High 2": row([0, 0, 0, 0, 0, 0], BB_SRP_KEYS),
    },
    history: ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Raise 2", "SB Fold", "BB Call", "BB Check", "BTN Bet 1.4"],
    context: "BB vs BTN · SRP · 30bb",
  },
];

export function postflopNode(id: string | undefined): PostflopNode | null {
  return POSTFLOP_NODES.find((n) => n.id === id) ?? null;
}

export function cardKey(card: Card): string {
  return `${card.rank}${card.suit}`;
}

export function parseCard(raw: string): Card | null {
  const m = raw.trim().match(/^([AKQJT2-9])([cdhs])$/i);
  if (!m) return null;
  return { rank: m[1].toUpperCase(), suit: m[2].toLowerCase() as Suit };
}

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const rank of RANKS) for (const suit of SUITS) deck.push({ rank, suit });
  return deck;
}

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export function classifyFlop(board: Card[]): {
  suits: TextureBucket;
  pairing: TextureBucket;
  connectedness: TextureBucket;
  high: TextureBucket;
  tags: TextureBucket[];
  dryAce: boolean;
  low: boolean;
} {
  const suits = new Set(board.map((c) => c.suit));
  const suitBucket: TextureBucket = suits.size === 1 ? "Monotone" : suits.size === 2 ? "Flush draw" : "Rainbow";
  const counts = new Map<string, number>();
  for (const card of board) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  const maxCount = Math.max(...counts.values());
  const pairing: TextureBucket = maxCount >= 3 ? "Tripled" : maxCount === 2 ? "Paired" : "Not paired";
  const vals = [...new Set(board.map((c) => RANK_VAL[c.rank]))].sort((a, b) => a - b);
  const span = vals[vals.length - 1] - vals[0];
  let connectedness: TextureBucket = "Disconnected";
  if (vals.length === 3 && span <= 4) connectedness = "Connected";
  else if (vals.length >= 2 && (span <= 4 || vals.some((v, i) => i > 0 && v - vals[i - 1] <= 2))) connectedness = "OESD possible";
  const highRank = [...board].sort((a, b) => RANK_VAL[b.rank] - RANK_VAL[a.rank])[0]?.rank ?? "A";
  const high = `High ${highRank}` as TextureBucket;
  const dryAce = highRank === "A" && suitBucket === "Rainbow" && pairing === "Not paired";
  const low = RANK_VAL[highRank] <= 8;
  return {
    suits: suitBucket,
    pairing,
    connectedness,
    high,
    tags: [suitBucket, pairing, connectedness, high],
    dryAce,
    low,
  };
}

export function textureLabel(board: Card[]): string {
  const t = classifyFlop(board);
  if (t.dryAce) return "A-high dry";
  if (t.high === "High K") return "K-high";
  if (t.pairing === "Paired" || t.pairing === "Tripled") return t.pairing;
  if (t.suits === "Monotone") return "Monotone";
  if (t.connectedness === "Connected") return "Connected";
  if (t.low) return "Low board";
  return t.high;
}

export function textureMatches(board: Card[], texture: string) {
  if (!texture || texture === "all") return true;
  const bucket = primaryBucket(board);
  if (texture === "a_high") return bucket === "High A";
  if (texture === "k_high") return bucket === "High K";
  if (texture === "paired") return bucket === "Paired";
  if (texture === "monotone") return bucket === "Monotone";
  if (texture === "connected") return bucket === "Connected";
  if (texture === "low") return bucket === "High 8" || bucket === "High 7" || bucket === "High 6" || bucket === "High 5" || bucket === "High 4" || bucket === "High 3" || bucket === "High 2";
  return true;
}

export function primaryBucket(board: Card[]): TextureBucket {
  const t = classifyFlop(board);
  if (t.pairing === "Tripled") return "Tripled";
  if (t.pairing === "Paired") return "Paired";
  if (t.suits === "Monotone") return "Monotone";
  if (t.connectedness === "Connected") return "Connected";
  return t.high;
}

export function freqsForBoard(node: PostflopNode, board: Card[], prune: boolean): { bucket: TextureBucket | "Overall"; freqs: PostflopFreqs; raw: PostflopFreqs } {
  const bucket = primaryBucket(board);
  const raw = node.buckets[bucket] ?? node.overall;
  const usable = Object.values(raw).some((v) => v > 0) ? raw : node.overall;
  return {
    bucket: node.buckets[bucket] && Object.values(raw).some((v) => v > 0) ? bucket : "Overall",
    raw: usable,
    freqs: prune ? pruneFreqs(usable) : { ...usable },
  };
}

export function dealPlayers(keep?: { heroCardsExact?: string[]; villainCardsExact?: string[] }) {
  if (keep?.heroCardsExact?.length === 2) {
    return { heroCardsExact: keep.heroCardsExact, villainCardsExact: keep.villainCardsExact ?? [] };
  }
  const deck = shuffle(fullDeck());
  return {
    heroCardsExact: [cardKey(deck.pop()!), cardKey(deck.pop()!)],
    villainCardsExact: [cardKey(deck.pop()!), cardKey(deck.pop()!)],
  };
}

function dealRangeCards(nodeId: string): { hero: Card[]; villain: Card[]; rest: Card[] } | null {
  // Lazy import avoided: ranges.ts does not import dealPostflop.
  const ids = rangesForPostflopNode(nodeId);
  if (!ids) return null;
  const hero = dealFromRange(ids.hero);
  const villain = dealFromRange(ids.villain, hero.cards);
  return { hero: hero.cards, villain: villain.cards, rest: villain.rest };
}

export function dealPostflop(
  node: PostflopNode,
  keep?: { board?: string[]; heroCardsExact?: string[]; villainCardsExact?: string[]; texture?: string },
) {
  if (keep?.board?.length === 3 && keep.heroCardsExact?.length === 2) {
    const board = keep.board.map(parseCard).filter((c): c is Card => Boolean(c));
    return {
      board: keep.board,
      heroCardsExact: keep.heroCardsExact,
      villainCardsExact: keep.villainCardsExact ?? [],
      texture: textureLabel(board),
      bucket: primaryBucket(board),
    };
  }
  const want = keep?.texture;
  for (let attempt = 0; attempt < (want && want !== "all" ? 80 : 24); attempt++) {
    const ranged = dealRangeCards(node.id);
    const deck = ranged ? shuffle(ranged.rest) : shuffle(fullDeck());
    const hero = ranged?.hero ?? [deck.pop()!, deck.pop()!];
    const villain = ranged?.villain ?? [deck.pop()!, deck.pop()!];
    const board = [deck.pop()!, deck.pop()!, deck.pop()!];
    if (node.id === "srp_bb_vs_cbet" && primaryBucket(board) === "High 2") continue;
    if (want && want !== "all" && !textureMatches(board, want)) continue;
    return {
      board: board.map(cardKey),
      heroCardsExact: hero.map(cardKey),
      villainCardsExact: villain.map(cardKey),
      texture: textureLabel(board),
      bucket: primaryBucket(board),
    };
  }
  const ranged = dealRangeCards(node.id);
  const deck = ranged ? shuffle(ranged.rest) : shuffle(fullDeck());
  const hero = ranged?.hero ?? [deck.pop()!, deck.pop()!];
  const villain = ranged?.villain ?? [deck.pop()!, deck.pop()!];
  const board = [deck.pop()!, deck.pop()!, deck.pop()!];
  return {
    board: board.map(cardKey),
    heroCardsExact: hero.map(cardKey),
    villainCardsExact: villain.map(cardKey),
    texture: textureLabel(board),
    bucket: primaryBucket(board),
  };
}

export function handFromExact(cards: string[]): string {
  const parsed = cards.map(parseCard).filter((c): c is Card => Boolean(c));
  if (parsed.length < 2) return "AJo";
  const [a, b] = parsed;
  if (a.rank === b.rank) return `${a.rank}${b.rank}`;
  const hi = RANK_VAL[a.rank] >= RANK_VAL[b.rank] ? a : b;
  const lo = hi === a ? b : a;
  return `${hi.rank}${lo.rank}${a.suit === b.suit ? "s" : "o"}`;
}

export function postflopQueue(format: "online" | "live", icmStage: string): Array<{
  spotType: "cbet" | "vs_cbet";
  heroPos: string;
  villainPos: string;
  heroHand: string;
  stackBb: number;
  format: "online" | "live";
  icmStage: "chip_ev" | "early" | "mid" | "bubble" | "final_table" | "uneven_ft";
  nodeId: PostflopNodeId;
  street: "flop";
  potBb: number;
}> {
  if (icmStage !== "chip_ev" && icmStage !== "early" && icmStage !== "mid") return [];
  return POSTFLOP_NODES.map((node) => ({
    spotType: node.spotType,
    heroPos: node.heroPos,
    villainPos: node.villainPos,
    heroHand: "AJo",
    stackBb: 30,
    format,
    icmStage,
    nodeId: node.id,
    street: "flop" as const,
    potBb: node.potBb,
  }));
}

export function actionLabel(action: string, remainBb: number): string {
  if (action === "shove") return `ALL-IN ${remainBb}`;
  if (action === "fold") return "FOLD";
  if (action === "call" || action === "check" || action === "limp") return action.toUpperCase();
  if (action.startsWith("bet_")) return `BET ${action.slice(4)}`;
  if (action.startsWith("raise_")) return `RAISE ${action.slice(6)}`;
  if (action === "raise") return "RAISE 2.0";
  if (action === "3bet") return "RAISE 5.5";
  if (action === "4bet") return "4-BET";
  if (action === "cbet") return "BET";
  if (action === "iso") return "ISO";
  return action.toUpperCase();
}

export function mixFromFreqs(freqs: PostflopFreqs): Record<string, number> {
  const mix: Record<string, number> = {};
  for (const [action, pct] of Object.entries(freqs)) {
    if (pct > 0) mix[action] = pct / 100;
  }
  return mix;
}

export function primaryAction(freqs: PostflopFreqs): string {
  let best = "fold";
  let v = -1;
  for (const [action, pct] of Object.entries(freqs)) {
    if (pct > v) {
      best = action;
      v = pct;
    }
  }
  return best;
}
