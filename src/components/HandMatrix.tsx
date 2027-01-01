"use client";

import { handAt } from "@/lib/poker/hands";

export type MatrixCell = {
  hand: string;
  primary: string;
  shifted?: boolean;
  mix?: Record<string, number>;
  rawMix?: Record<string, number>;
  prunedMix?: Record<string, number>;
  gto?: string;
  exploit?: string;
  reach?: number;
  outOfRange?: boolean;
};

function actionClass(action: string) {
  if (action === "3bet") return "threebet";
  if (action === "4bet") return "fourbet";
  if (action.startsWith("bet_") || action.startsWith("raise_")) return "raise";
  return action;
}

function mixBackground(mix?: Record<string, number>) {
  if (!mix) return undefined;
  const colors: Record<string, string> = {
    fold: "#2563eb",
    call: "#16a34a",
    check: "#16a34a",
    limp: "#16a34a",
    raise: "#dc2626",
    iso: "#dc2626",
    cbet: "#dc2626",
    "3bet": "#dc2626",
    "4bet": "#7f1d1d",
    shove: "#7f1d1d",
    bet: "#dc2626",
  };
  const parts = Object.entries(mix).filter(([, v]) => v > 0);
  if (parts.length < 2) return undefined;
  let cursor = 0;
  const stops = parts.map(([action, value]) => {
    const start = cursor;
    cursor += value * 100;
    return `${colors[action] || "#334155"} ${start}% ${cursor}%`;
  });
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

export function HandMatrix({
  cells,
  heroHand,
  onPick,
  onHover,
  paint,
}: {
  cells: MatrixCell[];
  heroHand?: string;
  onPick?: (hand: string) => void;
  onHover?: (hand: string) => void;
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
        const cls = ["cell", actionClass(action), cell?.shifted ? "shift" : "", cell?.outOfRange ? "oor" : "", heroHand === hand ? "hero" : ""]
          .filter(Boolean)
          .join(" ");
        const mixLabel = cell?.outOfRange
          ? "out of range · 0% reach"
          : cell?.mix
            ? Object.entries(cell.mix)
                .filter(([, v]) => v > 0)
                .map(([k, v]) => `${k} ${Math.round(v * 100)}%`)
                .join(" · ")
            : action;
        return (
          <button
            key={hand}
            className={cls}
            title={`${hand} ${mixLabel}`}
            style={{ background: mixBackground(cell?.mix) }}
            onClick={() => onPick?.(hand)}
            onMouseEnter={() => onHover?.(hand)}
          >
            {hand}
          </button>
        );
      })}
    </div>
  );
}
