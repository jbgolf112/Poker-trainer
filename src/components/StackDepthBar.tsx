"use client";

import { nearestVerifiedStack, VERIFIED_STACKS } from "@/lib/poker/stacks";

export function StackDepthBar({
  stackBb,
  onChange,
  available = [...VERIFIED_STACKS],
}: {
  stackBb: number;
  onChange: (stackBb: number) => void;
  available?: number[];
}) {
  const snapped = nearestVerifiedStack(stackBb, available);
  return (
    <div className="stack">
      <label className="stack">
        <span className="tiny">
          Stack depth {stackBb}bb · verified {snapped}bb · 4bb–100bb
        </span>
        <input
          type="range"
          min={4}
          max={100}
          step={1}
          value={Math.max(4, Math.min(100, stackBb))}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </label>
      <div className="row">
        {available.map((depth) => (
          <button
            key={depth}
            className={`chip ${snapped === depth ? "active" : ""}`}
            onClick={() => onChange(depth)}
          >
            {depth}bb
          </button>
        ))}
      </div>
    </div>
  );
}

export function PruneToggle({
  prune,
  onChange,
  showRaw,
  onShowRaw,
}: {
  prune: boolean;
  onChange: (next: boolean) => void;
  showRaw?: boolean;
  onShowRaw?: (next: boolean) => void;
}) {
  return (
    <div className="row">
      <label className="row">
        <input type="checkbox" checked={prune} onChange={(e) => onChange(e.target.checked)} />
        Prune &lt;3% frequencies — Jesse K Rule
      </label>
      {onShowRaw && (
        <button className={`chip ${showRaw ? "active" : ""}`} onClick={() => onShowRaw(!showRaw)}>
          {showRaw ? "Showing raw GTO frequencies" : "Inspect raw GTO frequencies"}
        </button>
      )}
    </div>
  );
}
