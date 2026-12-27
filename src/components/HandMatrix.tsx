"use client";

import { handAt } from "@/lib/poker/hands";

export type MatrixCell = {
  hand: string;
  primary: string;
  shifted?: boolean;
};

export function HandMatrix({
  cells,
  heroHand,
  onPick,
  paint,
}: {
  cells: MatrixCell[];
  heroHand?: string;
  onPick?: (hand: string) => void;
  paint?: Record<string, string>;
}) {
  const map = new Map(cells.map((c) => [c.hand, c]));
  return (
    <div className="matrix">
      {Array.from({ length: 13 * 13 }, (_, i) => {
        const r = Math.floor(i / 13);
        const c = i % 13;
        const hand = handAt(r, c);
        const cell = map.get(hand);
        const action = paint?.[hand] || cell?.primary || "fold";
        const actionClass = action === "3bet" ? "threebet" : action === "4bet" ? "fourbet" : action;
        const cls = ["cell", actionClass, cell?.shifted ? "shift" : "", heroHand === hand ? "hero" : ""].filter(Boolean).join(" ");
        return (
          <button key={hand} className={cls} title={`${hand} ${action}`} onClick={() => onPick?.(hand)}>
            {hand}
          </button>
        );
      })}
    </div>
  );
}
