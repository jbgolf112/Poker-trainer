export const JESSE_TOTALS = {
  hands: 7548,
  handsLabel: "7,548",
  scorePct: 78,
  mistakes: 1124,
  mistakesLabel: "1,124",
  evLossBb: 777.2,
};

export const JESSE_POT_TYPES = [
  { potType: "3-Bet Pots", scorePct: 59, evLossPerMistakeBb: 1.43, hands: 524, mistakes: 151, totalEvLossBb: 215.5 },
  { potType: "4-Bet Pots", scorePct: 67, evLossPerMistakeBb: 3.01, hands: 99, mistakes: 22, totalEvLossBb: 66.3 },
  { potType: "Iso", scorePct: 63, evLossPerMistakeBb: 0.89, hands: 183, mistakes: 49, totalEvLossBb: 43.5 },
  { potType: "SRP", scorePct: 67, evLossPerMistakeBb: 0.48, hands: 1833, mistakes: 454, totalEvLossBb: 216.7 },
  { potType: "Limp", scorePct: 73, evLossPerMistakeBb: 0.29, hands: 159, mistakes: 36, totalEvLossBb: 10.6 },
];

export const JESSE_ROADMAP = [
  { step: 1, label: "3BP Turn/River", detail: "3BP as caller and as 3-bettor (turn/river decisions after c-bet)." },
  { step: 2, label: "4BP", detail: "4BP preflop + flop (small sample, biggest bb/hand)." },
  { step: 3, label: "Iso", detail: "Iso pots." },
  { step: 4, label: "SRP", detail: "SRP volume errors." },
  { step: 5, label: "Blind vs Blind", detail: "Blind vs blind drills." },
];

export type JesseBlunder = {
  rank: number;
  date: string;
  potType: string;
  heroPos: string;
  heroHand: string;
  board: string | null;
  evLossBb: number;
  score: string;
  street: "preflop" | "flop" | "turn" | "river" | null;
  note: string | null;
  actions: string | null;
};

export const JESSE_TOP_BLUNDERS: JesseBlunder[] = [
  { rank: 1, date: "9/14/2024", potType: "3BP", heroPos: "LJ", heroHand: "AA", board: "K96 K", evLossBb: 31.24, score: "33%", street: "turn", note: "flop B-C, turn B-R, fold to raise", actions: "Preflop FFFFFFFFC | Flop BC | Turn XBRF" },
  { rank: 2, date: "11/10/2024", potType: "3BP", heroPos: "BTN", heroHand: "99", board: "K66 Q A", evLossBb: 13.03, score: "30%", street: "river", note: "checked down to river", actions: "Preflop FFFFFFFFC | Flop XBC | Turn XBC | River XX" },
  { rank: 3, date: "9/10/2024", potType: "3BP", heroPos: "BTN", heroHand: "AJo", board: "973 9", evLossBb: 7.85, score: "-50%", street: "turn", note: "flop X-B-C, turn bet, fold", actions: "Preflop FFFFFRFFC | Flop XBC | Turn BF" },
  { rank: 4, date: "9/30/2024", potType: "Squeeze", heroPos: "UTG1", heroHand: "KK", board: "JT8 7", evLossBb: 26.36, score: "0%", street: "turn", note: "flop B-C, turn bet, fold", actions: "Preflop RCFFFFFRFC | Flop BC | Turn BF" },
  { rank: 5, date: "12/6/2024", potType: "Preflop", heroPos: "SB", heroHand: "Q2o", board: null, evLossBb: 0.8, score: "-100%", street: "preflop", note: "folded SB", actions: "Preflop FFFFFFF" },
  { rank: 6, date: "9/14/2024", potType: "3BP", heroPos: "BB", heroHand: "76s", board: "J55 Q A", evLossBb: 19.19, score: "-34%", street: null, note: null, actions: "Preflop FFFFFFFRC | Flop BC | Turn BC | River XX" },
  { rank: 7, date: "12/23/2024", potType: "3BP", heroPos: "UTG1", heroHand: "JTo", board: "A55", evLossBb: 3.29, score: "-100%", street: "flop", note: "flop bet, fold", actions: "Preflop FRFRFFFFC | Flop BF" },
  { rank: 8, date: "1/14/2026", potType: "SRP", heroPos: "UTG", heroHand: "55", board: "A72 T K", evLossBb: 2.07, score: "15%", street: null, note: null, actions: "Preflop RFFFFFFFC | Flop XBC | Turn XX | River XX" },
  { rank: 9, date: "9/9/2024", potType: "Preflop", heroPos: "SB", heroHand: "88", board: null, evLossBb: 0.65, score: "-100%", street: "preflop", note: "call vs SB open decision", actions: "Preflop FFFFFFRC" },
  { rank: 10, date: "9/15/2024", potType: "Squeeze", heroPos: "SB", heroHand: "88", board: "AJJ Q A", evLossBb: 13.07, score: "4%", street: null, note: null, actions: "Preflop FFRCFFRFFC | Flop BC | Turn XX | River BF" },
];

const SUITS = ["h", "d", "c", "s"] as const;

export function parseRecordedBoard(board: string | null): string[] {
  if (!board) return [];
  const ranks = board.replace(/\s+/g, "").split("");
  return ranks.map((rank, i) => `${rank}${SUITS[i % 4]}`);
}

export function cardsForHand(hand: string): string[] {
  const a = hand[0];
  const b = hand[1];
  if (hand.length === 2) return [`${a}h`, `${b}d`];
  if (hand.endsWith("s")) return [`${a}h`, `${b}h`];
  return [`${a}h`, `${b}d`];
}

export function blunderTitle(hand: JesseBlunder): string {
  const board = hand.board ? ` on ${hand.board.replace(/\s+/g, "")}` : "";
  return `${hand.heroPos} ${hand.heroHand}${board} -${hand.evLossBb.toFixed(2)}bb`;
}
