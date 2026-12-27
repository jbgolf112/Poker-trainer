"use client";

const SEATS = [
  { pos: "UTG", x: 18, y: 28 },
  { pos: "UTG+1", x: 38, y: 12 },
  { pos: "LJ", x: 62, y: 12 },
  { pos: "HJ", x: 82, y: 28 },
  { pos: "CO", x: 86, y: 58 },
  { pos: "BTN", x: 68, y: 84 },
  { pos: "SB", x: 32, y: 84 },
  { pos: "BB", x: 14, y: 58 },
];

const ORDER = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"];

function cardsFromHand(hand: string): Array<{ rank: string; suit: "c" | "d" | "h" | "s" }> {
  const a = hand[0] || "A";
  const b = hand[1] || "K";
  const suits: Array<"c" | "d" | "h" | "s"> = ["c", "d", "h", "s"];
  const i = (a.charCodeAt(0) + b.charCodeAt(0)) % 4;
  if (hand.length === 2) return [{ rank: a, suit: suits[i] }, { rank: b, suit: suits[(i + 1) % 4] }];
  if (hand.endsWith("s")) return [{ rank: a, suit: suits[i] }, { rank: b, suit: suits[i] }];
  return [{ rank: a, suit: suits[i] }, { rank: b, suit: suits[(i + 2) % 4] }];
}

export function HoleCards({ hand }: { hand: string }) {
  return (
    <div className="hole-cards">
      {cardsFromHand(hand).map((card, i) => (
        <div key={`${card.rank}-${card.suit}-${i}`} className={`hole-card ${card.suit}`}>
          {card.rank}
        </div>
      ))}
    </div>
  );
}

export function PokerTable({
  heroPos,
  villainPos,
  heroCards,
  stackBb,
  potBb,
  potOdds,
  rngRoll,
}: {
  heroPos: string;
  villainPos: string;
  heroCards: string;
  stackBb: number;
  potBb: number;
  potOdds: number;
  rngRoll?: number | null;
}) {
  const heroIndex = SEATS.findIndex((s) => s.pos === heroPos);
  return (
    <div className="poker-table">
      <div className="poker-table-oval" />
      {SEATS.map((seat, i) => {
        const folded = heroIndex >= 0 && i < heroIndex && seat.pos !== villainPos && seat.pos !== heroPos;
        const idle = seat.pos !== heroPos && seat.pos !== villainPos;
        const cls = [
          "seat",
          seat.pos === heroPos ? "hero" : "",
          seat.pos === villainPos ? "villain" : "",
          folded ? "folded" : "",
          idle ? "idle" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <div key={seat.pos} className={cls} style={{ left: `${seat.x}%`, top: `${seat.y}%` }}>
            <div>{seat.pos}</div>
            <div className="tiny">{stackBb}bb</div>
          </div>
        );
      })}
      <div className="dealer-btn" style={{ left: "74%", top: "74%" }}>
        D
      </div>
      <div className="pot">
        <div className="kpi" style={{ fontSize: 22 }}>
          {potBb.toFixed(1)}bb
        </div>
        <div className="tiny">{Math.round(potOdds)}% pot odds</div>
        <HoleCards hand={heroCards} />
        {rngRoll != null && <div className="rng-pill">RNG {rngRoll}</div>}
      </div>
    </div>
  );
}

export function handLabel(hand: string) {
  if (hand.length === 2) return hand;
  return `${hand[0]}${hand[1]}${hand.endsWith("s") ? "s" : "o"}`;
}

export { ORDER };
