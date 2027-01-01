"use client";

const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"] as const;
const SUITS = [
  { id: "c", label: "♣", cls: "c" },
  { id: "d", label: "♦", cls: "d" },
  { id: "h", label: "♥", cls: "h" },
  { id: "s", label: "♠", cls: "s" },
] as const;

export type PickedCard = { rank: string; suit: "c" | "d" | "h" | "s" };

export function cardsToHand(cards: PickedCard[]): string {
  if (cards.length < 2) return "";
  const order = "AKQJT98765432";
  const [a, b] = [...cards].sort((x, y) => order.indexOf(x.rank) - order.indexOf(y.rank));
  if (a.rank === b.rank) return `${a.rank}${b.rank}`;
  return `${a.rank}${b.rank}${a.suit === b.suit ? "s" : "o"}`;
}

export function CardPicker({
  selected,
  onChange,
}: {
  selected: PickedCard[];
  onChange: (cards: PickedCard[]) => void;
}) {
  function tap(card: PickedCard) {
    const exists = selected.find((c) => c.rank === card.rank && c.suit === card.suit);
    if (exists) {
      onChange(selected.filter((c) => !(c.rank === card.rank && c.suit === card.suit)));
      return;
    }
    if (selected.length >= 2) onChange([selected[1], card]);
    else onChange([...selected, card]);
  }

  return (
    <div className="card-picker">
      {SUITS.map((suit) => (
        <div key={suit.id} className="card-picker-row">
          {RANKS.map((rank) => {
            const active = selected.some((c) => c.rank === rank && c.suit === suit.id);
            return (
              <button
                key={`${rank}${suit.id}`}
                className={`pick-card ${suit.cls} ${active ? "active" : ""}`}
                onClick={() => tap({ rank, suit: suit.id })}
              >
                {rank}
                <span>{suit.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
