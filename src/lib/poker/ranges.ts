import { comboCount, HANDS_169 } from "./hands";
import { cardKey, fullDeck, type Card } from "./postflop";

const RANK_VAL: Record<string, number> = {
  A: 14, K: 13, Q: 12, J: 11, T: 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2,
};

function handFromCards(cards: Card[]): string {
  const [a, b] = cards;
  if (!a || !b) return "AJo";
  if (a.rank === b.rank) return `${a.rank}${b.rank}`;
  const hi = RANK_VAL[a.rank] >= RANK_VAL[b.rank] ? a : b;
  const lo = hi === a ? b : a;
  return `${hi.rank}${lo.rank}${a.suit === b.suit ? "s" : "o"}`;
}

export type RangeId =
  | "btn_3bet_vs_co"
  | "co_call_vs_btn_3bet"
  | "btn_open"
  | "bb_defend_vs_btn"
  | "co_open"
  | "bb_3bet_vs_btn";

const BTN_3BET_VS_CO = [
  "AA", "KK", "QQ", "JJ", "TT", "99", "88", "77", "66",
  "AKs", "AQs", "AJs", "ATs", "AKo", "AQo", "AJo",
  "KQs", "KJs", "KQo", "K9s",
  "QJs", "Q9s",
  "JTs", "T9s", "98s", "87s", "76s",
  "A5s", "A4s", "A3s", "A2s",
];

const CO_CALL_VS_BTN_3BET = [
  "JJ", "TT", "99", "88", "77", "66", "55",
  "AQs", "AJs", "ATs", "AQo", "AJo",
  "KQs", "KJs", "KTs", "KQo",
  "QJs", "QTs", "JTs", "T9s", "98s", "87s",
];

const CO_OPEN = [
  "AA", "KK", "QQ", "JJ", "TT", "99", "88", "77", "66", "55",
  "AKs", "AQs", "AJs", "ATs", "A9s", "A8s", "A5s", "A4s", "AKo", "AQo", "AJo", "ATo",
  "KQs", "KJs", "KTs", "K9s", "KQo", "KJo",
  "QJs", "QTs", "Q9s", "QJo",
  "JTs", "J9s", "T9s", "98s", "87s", "76s", "65s",
];

const BTN_OPEN = [
  "AA", "KK", "QQ", "JJ", "TT", "99", "88", "77", "66", "55", "44", "33", "22",
  "AKs", "AQs", "AJs", "ATs", "A9s", "A8s", "A7s", "A6s", "A5s", "A4s", "A3s", "A2s",
  "AKo", "AQo", "AJo", "ATo", "A9o", "A8o", "A7o", "A6o", "A5o", "A4o", "A3o", "A2o",
  "KQs", "KJs", "KTs", "K9s", "K8s", "K7s", "K6s", "K5s", "K4s", "K3s", "K2s", "KQo", "KJo", "KTo", "K9o", "K8o",
  "QJs", "QTs", "Q9s", "Q8s", "Q7s", "Q6s", "QJo", "QTo", "Q9o", "Q8o",
  "JTs", "J9s", "J8s", "J7s", "JTo", "J9o", "J8o",
  "T9s", "T8s", "T7s", "T9o", "T8o",
  "98s", "97s", "96s", "87s", "86s", "85s", "76s", "75s", "65s", "64s", "54s", "53s", "43s",
];

const BB_DEFEND_VS_BTN = [
  "AA", "KK", "QQ", "JJ", "TT", "99", "88", "77", "66", "55", "44", "33", "22",
  "AKs", "AQs", "AJs", "ATs", "A9s", "A8s", "A7s", "A6s", "A5s", "A4s", "A3s", "A2s",
  "AKo", "AQo", "AJo", "ATo", "A9o", "A8o", "A7o", "A6o", "A5o", "A4o", "A3o", "A2o",
  "KQs", "KJs", "KTs", "K9s", "K8s", "K7s", "K6s", "K5s", "K4s", "K3s", "K2s",
  "KQo", "KJo", "KTo", "K9o", "K8o", "K7o", "K6o", "K5o",
  "QJs", "QTs", "Q9s", "Q8s", "Q7s", "Q6s", "Q5s", "Q4s", "Q3s", "Q2s", "QJo", "QTo", "Q9o", "Q8o",
  "JTs", "J9s", "J8s", "J7s", "J6s", "J5s", "JTo", "J9o", "J8o",
  "T9s", "T8s", "T7s", "T6s", "T9o", "T8o", "T7o",
  "98s", "97s", "96s", "95s", "98o", "97o", "87s", "86s", "85s", "87o", "76s", "75s", "74s", "76o", "65s", "64s", "63s", "54s", "53s", "43s",
];

const BB_3BET_VS_BTN = ["AA", "KK", "QQ", "JJ", "AKs", "AKo", "AQs", "A5s", "A4s", "KQs"];

export const PREFLOP_RANGES: Record<RangeId, string[]> = {
  btn_3bet_vs_co: BTN_3BET_VS_CO,
  co_call_vs_btn_3bet: CO_CALL_VS_BTN_3BET,
  btn_open: BTN_OPEN,
  bb_defend_vs_btn: BB_DEFEND_VS_BTN,
  co_open: CO_OPEN,
  bb_3bet_vs_btn: BB_3BET_VS_BTN,
};

export function rangeComboPct(hands: string[]): number {
  const combos = hands.reduce((sum, hand) => sum + comboCount(hand), 0);
  return Math.round((combos / 1326) * 1000) / 10;
}

export function inRange(hand: string, rangeId: RangeId): boolean {
  return PREFLOP_RANGES[rangeId].includes(hand);
}

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function combosForHand(hand: string, deck: Card[]): Card[][] {
  const out: Card[][] = [];
  for (let i = 0; i < deck.length; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      const pair = [deck[i], deck[j]];
      if (handFromCards(pair) === hand) out.push(pair);
    }
  }
  return out;
}

export function dealFromRange(rangeId: RangeId, blocked: Card[] = []): { cards: Card[]; rest: Card[] } {
  const blockedKeys = new Set(blocked.map(cardKey));
  const deck = shuffle(fullDeck().filter((card) => !blockedKeys.has(cardKey(card))));
  const hands = shuffle(PREFLOP_RANGES[rangeId].filter((hand) => HANDS_169.includes(hand)));
  for (const hand of hands) {
    const combos = shuffle(combosForHand(hand, deck));
    if (combos[0]) {
      const cards = combos[0];
      const used = new Set(cards.map(cardKey));
      return { cards, rest: deck.filter((card) => !used.has(cardKey(card))) };
    }
  }
  return { cards: [deck[0], deck[1]], rest: deck.slice(2) };
}

export function rangesForPostflopNode(nodeId: string): { hero: RangeId; villain: RangeId } | null {
  if (nodeId === "3bp_btn_cbet") return { hero: "btn_3bet_vs_co", villain: "co_call_vs_btn_3bet" };
  if (nodeId === "3bp_co_vs_cbet") return { hero: "co_call_vs_btn_3bet", villain: "btn_3bet_vs_co" };
  if (nodeId === "srp_btn_cbet") return { hero: "btn_open", villain: "bb_defend_vs_btn" };
  if (nodeId === "srp_bb_vs_cbet") return { hero: "bb_defend_vs_btn", villain: "btn_open" };
  return null;
}
