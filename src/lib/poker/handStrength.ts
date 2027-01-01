import { parseCard, type Card } from "./postflop";

const RANK_VAL: Record<string, number> = {
  A: 14, K: 13, Q: 12, J: 11, T: 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2,
};

export type MadeHand =
  | "high"
  | "pair"
  | "two_pair"
  | "trips"
  | "straight"
  | "flush"
  | "full"
  | "quads";

export type HandStrength = {
  made: MadeHand;
  score: number;
  flushDraw: boolean;
  oesd: boolean;
  overpair: boolean;
  topPair: boolean;
  label: string;
};

function cardsOf(raw: string[]): Card[] {
  return raw.map(parseCard).filter((c): c is Card => Boolean(c));
}

function isStraight(vals: number[]): boolean {
  const uniq = [...new Set(vals)].sort((a, b) => a - b);
  if (uniq.includes(14)) uniq.unshift(1);
  let run = 1;
  for (let i = 1; i < uniq.length; i++) {
    run = uniq[i] === uniq[i - 1] + 1 ? run + 1 : 1;
    if (run >= 5) return true;
  }
  return false;
}

export function evaluateHand(hole: string[], board: string[]): HandStrength {
  const cards = cardsOf([...hole, ...board]);
  const boardCards = cardsOf(board);
  const counts = new Map<string, number>();
  const suits = new Map<string, number>();
  for (const card of cards) {
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
    suits.set(card.suit, (suits.get(card.suit) ?? 0) + 1);
  }
  const byCount = [...counts.values()].sort((a, b) => b - a);
  const flush = [...suits.values()].some((n) => n >= 5);
  const straight = isStraight(cards.map((c) => RANK_VAL[c.rank]));
  const flushDraw = !flush && [...suits.values()].some((n) => n === 4);
  const vals = cards.map((c) => RANK_VAL[c.rank]);
  const oesd = !straight && isStraight([...vals, Math.min(...vals) - 1]) === false
    ? (() => {
        const uniq = [...new Set(vals)].sort((a, b) => a - b);
        for (let i = 0; i < uniq.length - 3; i++) {
          if (uniq[i + 3] - uniq[i] === 3) return true;
        }
        return false;
      })()
    : false;
  let made: MadeHand = "high";
  if (byCount[0] === 4) made = "quads";
  else if (byCount[0] === 3 && byCount[1] >= 2) made = "full";
  else if (flush) made = "flush";
  else if (straight) made = "straight";
  else if (byCount[0] === 3) made = "trips";
  else if (byCount[0] === 2 && byCount[1] === 2) made = "two_pair";
  else if (byCount[0] === 2) made = "pair";
  const holeCards = cardsOf(hole);
  const boardHigh = Math.max(...boardCards.map((c) => RANK_VAL[c.rank]), 0);
  const pairRank = [...counts.entries()].find(([, n]) => n >= 2)?.[0];
  const overpair = holeCards.length === 2 && holeCards[0].rank === holeCards[1].rank && RANK_VAL[holeCards[0].rank] > boardHigh;
  const topPair = Boolean(pairRank && boardCards.some((c) => c.rank === pairRank) && RANK_VAL[pairRank] === boardHigh);
  const scoreMap: Record<MadeHand, number> = {
    high: 0.18,
    pair: topPair || overpair ? 0.62 : 0.4,
    two_pair: 0.78,
    trips: 0.84,
    straight: 0.9,
    flush: 0.93,
    full: 0.97,
    quads: 0.99,
  };
  let score = scoreMap[made];
  if (made === "high" && flushDraw) score = 0.46;
  else if (made === "high" && oesd) score = 0.4;
  else if (made === "pair" && (flushDraw || oesd)) score = Math.max(score, 0.58);
  return {
    made,
    score,
    flushDraw,
    oesd,
    overpair,
    topPair,
    label: overpair ? "overpair" : topPair ? "top pair" : made.replace("_", " "),
  };
}

export function pickWeighted(weights: Record<string, number>): string {
  const entries = Object.entries(weights).filter(([, v]) => v > 0);
  const sum = entries.reduce((a, [, v]) => a + v, 0) || 1;
  let roll = Math.random() * sum;
  for (const [action, value] of entries) {
    roll -= value;
    if (roll <= 0) return action;
  }
  return entries[entries.length - 1]?.[0] ?? "check";
}
