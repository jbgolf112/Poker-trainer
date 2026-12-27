"use client";

import { POSITIONS_8 } from "@/lib/poker/hands";
import { parseCard, type Card } from "@/lib/poker/postflop";

const SLOTS = [
  { x: 50, y: 86 },
  { x: 20, y: 74 },
  { x: 8, y: 50 },
  { x: 20, y: 24 },
  { x: 50, y: 12 },
  { x: 80, y: 24 },
  { x: 92, y: 50 },
  { x: 80, y: 74 },
];

function cardsFromHand(hand: string): Card[] {
  const a = hand[0] || "A";
  const b = hand[1] || "K";
  const suits: Array<Card["suit"]> = ["c", "d", "h", "s"];
  const i = (a.charCodeAt(0) + b.charCodeAt(0)) % 4;
  if (hand.length === 2) return [{ rank: a, suit: suits[i] }, { rank: b, suit: suits[(i + 1) % 4] }];
  if (hand.endsWith("s")) return [{ rank: a, suit: suits[i] }, { rank: b, suit: suits[i] }];
  return [{ rank: a, suit: suits[i] }, { rank: b, suit: suits[(i + 2) % 4] }];
}

function FaceCard({ card, small }: { card: Card; small?: boolean }) {
  return <div className={`hole-card ${card.suit} ${small ? "small" : ""}`}>{card.rank}</div>;
}

function BackCards({ small }: { small?: boolean }) {
  return (
    <div className={`hole-cards ${small ? "small" : ""}`}>
      <div className={`hole-card back ${small ? "small" : ""}`} />
      <div className={`hole-card back ${small ? "small" : ""}`} />
    </div>
  );
}

export function HoleCards({ hand, exact, small }: { hand: string; exact?: string[]; small?: boolean }) {
  const cards = exact?.map(parseCard).filter((c): c is Card => Boolean(c)) ?? cardsFromHand(hand);
  return (
    <div className={`hole-cards ${small ? "small" : ""}`}>
      {cards.map((card, i) => (
        <FaceCard key={`${card.rank}-${card.suit}-${i}`} card={card} small={small} />
      ))}
    </div>
  );
}

export function BoardCards({ board }: { board: string[] }) {
  const cards = board.map(parseCard).filter((c): c is Card => Boolean(c));
  if (!cards.length) return null;
  return (
    <div className="board-cards">
      {cards.map((card, i) => (
        <FaceCard key={`${card.rank}-${card.suit}-${i}`} card={card} />
      ))}
    </div>
  );
}

function seatSlots(heroPos: string) {
  const heroIdx = Math.max(0, POSITIONS_8.indexOf(heroPos as (typeof POSITIONS_8)[number]));
  return POSITIONS_8.map((pos, i) => {
    const visual = (i - heroIdx + 8) % 8;
    return { pos, ...SLOTS[visual] };
  });
}

function towardPot(seat: { x: number; y: number }, dist: number) {
  const dx = 50 - seat.x;
  const dy = 44 - seat.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: seat.x + (dx / len) * dist, y: seat.y + (dy / len) * dist };
}

function dealerSide(btn: { x: number; y: number }, heroPos: string, cardsLeft: boolean) {
  if (heroPos === "BTN") return cardsLeft ? "side-right" : "side-left";
  if (btn.x >= 88) return "side-top";
  if (btn.x <= 12) return "side-top";
  return btn.x >= 50 ? "side-right" : "side-left";
}

export function PokerTable({
  heroPos,
  villainPos,
  heroCards,
  heroCardsExact,
  villainCardsExact,
  stackBb,
  remainBb,
  potBb,
  context,
  board,
  bets,
  rngRoll,
  showdown,
  foldedPositions,
}: {
  heroPos: string;
  villainPos: string;
  heroCards: string;
  heroCardsExact?: string[];
  villainCardsExact?: string[];
  stackBb: number;
  remainBb?: number;
  potBb: number;
  context: string;
  board?: string[];
  bets?: Array<{ pos: string; amount: number }>;
  rngRoll?: number | null;
  showdown?: boolean;
  foldedPositions?: string[];
}) {
  const seats = seatSlots(heroPos);
  const stack = remainBb ?? stackBb;
  const btn = seats.find((s) => s.pos === "BTN") ?? seats[0];
  const villainSeat = seats.find((s) => s.pos === villainPos);
  const cardsLeft = (villainSeat?.x ?? 80) >= 50;
  const dealerClass = dealerSide(btn, heroPos, cardsLeft);
  const foldedSet = new Set(foldedPositions ?? []);

  return (
    <div className="poker-table">
      <div className="poker-table-oval" />
      {seats.map((seat) => {
        const inactive = seat.pos !== heroPos && seat.pos !== villainPos;
        const folded = inactive && foldedSet.has(seat.pos);
        const cls = ["seat", seat.pos === heroPos ? "hero" : "", seat.pos === villainPos ? "villain" : "", inactive ? "folded" : ""]
          .filter(Boolean)
          .join(" ");
        const cardsAt = towardPot(seat, 15);
        const chipsAt = towardPot(seat, 24);
        const bet = bets?.find((b) => b.pos === seat.pos);
        return (
          <div key={seat.pos}>
            <div className={cls} style={{ left: `${seat.x}%`, top: `${seat.y}%` }}>
              <div className="seat-pos">{seat.pos}</div>
              <div className="seat-stack">{folded ? "FOLD" : `${stack}bb`}</div>
              {seat.pos === "BTN" && <span className={`dealer-btn ${dealerClass}`}>D</span>}
            </div>
            {seat.pos === villainPos && (
              <div className="villain-cards" style={{ left: `${cardsAt.x}%`, top: `${cardsAt.y}%` }}>
                {showdown && villainCardsExact?.length === 2 ? <HoleCards hand="" exact={villainCardsExact} small /> : <BackCards small />}
              </div>
            )}
            {bet && bet.amount > 0 && seat.pos !== heroPos && (
              <div className="chip-bet" style={{ left: `${chipsAt.x}%`, top: `${chipsAt.y}%` }}>
                <span className="chip-dot" />
                {bet.amount}
              </div>
            )}
          </div>
        );
      })}
      <div className="pot">
        <div className="tiny context-label">{context}</div>
        <div className="pot-size">{potBb.toFixed(1)}bb</div>
        {board && board.length > 0 && <BoardCards board={board} />}
        {rngRoll != null && <div className="rng-pill">RNG {rngRoll}</div>}
      </div>
      <div className={`hero-cluster ${cardsLeft ? "cards-left" : "cards-right"}`}>
        {bets?.find((b) => b.pos === heroPos) && (
          <div className="chip-bet hero-bet">
            <span className="chip-dot" />
            {bets.find((b) => b.pos === heroPos)?.amount}
          </div>
        )}
        <HoleCards hand={heroCards} exact={heroCardsExact} />
      </div>
    </div>
  );
}

export function handLabel(hand: string) {
  if (hand.length === 2) return hand;
  return `${hand[0]}${hand[1]}${hand.endsWith("s") ? "s" : "o"}`;
}
