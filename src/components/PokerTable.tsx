"use client";

import { useEffect, useState } from "react";
import { POSITIONS_8 } from "@/lib/poker/hands";
import { parseCard, type Card } from "@/lib/poker/postflop";

const SLOTS = [
  { x: 50, y: 72 },
  { x: 24, y: 72 },
  { x: 14, y: 50 },
  { x: 24, y: 26 },
  { x: 50, y: 14 },
  { x: 76, y: 26 },
  { x: 86, y: 50 },
  { x: 76, y: 72 },
];

const PIPS: Record<Card["suit"], string> = { s: "♠", h: "♥", d: "♦", c: "♣" };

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
  return (
    <div className={`hole-card ${card.suit} ${small ? "small" : ""}`}>
      <span className="card-rank">{card.rank}</span>
      <span className="card-pip">{PIPS[card.suit]}</span>
    </div>
  );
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
  toCallBb,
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
  toCallBb?: number;
}) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const sync = () => setCompact(window.innerWidth < 768);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  const seats = seatSlots(heroPos);
  const stack = remainBb ?? stackBb;
  const btn = seats.find((s) => s.pos === "BTN") ?? seats[0];
  const villainSeat = seats.find((s) => s.pos === villainPos);
  const cardsLeft = (villainSeat?.x ?? 80) >= 50;
  const dealerClass = dealerSide(btn, heroPos, cardsLeft);
  const foldedSet = new Set(foldedPositions ?? []);
  const heroBet = bets?.find((b) => b.pos === heroPos)?.amount ?? 0;
  const villainBet = bets?.find((b) => b.pos === villainPos)?.amount ?? 0;
  const toCall = toCallBb ?? Math.max(0, villainBet - heroBet);
  const potOdds = toCall > 0 ? Math.round((toCall / (potBb + toCall)) * 100) : 0;

  return (
    <div className="poker-table">
      <div className="poker-table-oval" />
      {seats.map((seat) => {
        const folded = seat.pos !== heroPos && foldedSet.has(seat.pos);
        const villain = seat.pos === villainPos && !folded;
        const waiting = seat.pos !== heroPos && !folded && !villain;
        const cls = ["seat", seat.pos === heroPos ? "hero" : "", villain ? "villain" : "", folded ? "folded" : "", waiting ? "waiting" : ""]
          .filter(Boolean)
          .join(" ");
        const cardsAt = compact
          ? {
              x: Math.min(92, Math.max(8, seat.x + (seat.x <= 50 ? -12 : 12))),
              y: Math.min(88, Math.max(10, seat.y + (seat.y < 45 ? -13 : 13))),
            }
          : towardPot(seat, villain ? 15 : 13);
        const chipsAt = towardPot(seat, 24);
        const bet = bets?.find((b) => b.pos === seat.pos);
        const showVillainFace = showdown && seat.pos === villainPos && villainCardsExact?.length === 2;
        return (
          <div key={seat.pos}>
            <div className={cls} style={{ left: `${seat.x}%`, top: `${seat.y}%` }}>
              <div className="seat-pos">{seat.pos === "UTG+1" ? "UTG1" : seat.pos}</div>
              <div className="seat-stack">{folded ? "Fold" : stack}</div>
              {seat.pos === "BTN" && <span className={`dealer-btn ${dealerClass}`}>D</span>}
            </div>
            {seat.pos === villainPos && !folded && (
              <div className={`villain-cards ${villain ? "" : "side-cards"}`} style={{ left: `${cardsAt.x}%`, top: `${cardsAt.y}%` }}>
                {showVillainFace ? <HoleCards hand="" exact={villainCardsExact} small /> : <BackCards small />}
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
        <div className="eff-stack">{stack}bb</div>
        <div className="pot-size">
          {potBb.toFixed(1)}bb{potOdds > 0 ? <span className="pot-odds"> {potOdds}%</span> : null}
        </div>
        {toCall > 0 ? <div className="to-call">{toCall} to call</div> : <div className="tiny context-label">{context}</div>}
        {board && board.length > 0 && <BoardCards board={board} />}
        {rngRoll != null && <div className="rng-pill">RNG {rngRoll}</div>}
      </div>
      <div className="hero-cluster" data-hero-seat={heroPos}>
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
