"use client";

import { useEffect, useMemo, useState } from "react";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { api } from "@/lib/client";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";

type SpotRow = {
  id: string;
  label: string;
  sizes: string;
  freqs: Record<string, number>;
  rawFreqs: Record<string, number>;
  prunedFreqs: Record<string, number>;
  combos: number;
  stackBb?: number;
  heroPos?: string;
  villainPos?: string;
  spotType?: string;
};

const POSITIONS = ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"];

export default function SpotsPage() {
  const [icm, setIcm] = useState<"chip_ev" | "final_table" | "bubble">("chip_ev");
  const [stackBb, setStackBb] = useState(10);
  const [prune, setPrune] = useState(true);
  const [hero, setHero] = useState("BTN");
  const [spots, setSpots] = useState<SpotRow[]>([]);
  const [matrix, setMatrix] = useState<MatrixCell[]>([]);
  const [picked, setPicked] = useState<MatrixCell | null>(null);
  const [count, setCount] = useState(0);

  const available = useMemo(() => {
    const stacks = stacksForIcm(icm);
    return stacks.length ? stacks : [...VERIFIED_STACKS];
  }, [icm]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("icm") === "final_table" || params.get("icm") === "bubble" || params.get("icm") === "chip_ev") {
      setIcm(params.get("icm") as typeof icm);
    }
    if (params.get("stack")) setStackBb(Number(params.get("stack")));
    if (params.get("hero")) setHero(params.get("hero") || "BTN");
    if (window.localStorage.getItem("jesse-prune") === "0") setPrune(false);
  }, []);

  useEffect(() => {
    const snapped = nearestVerifiedStack(stackBb, available);
    api<{ spots: SpotRow[]; count: number }>(`/api/spots?icm=${icm}&stack=${snapped}&prune=${prune ? "1" : "0"}`)
      .then((d) => {
        setSpots(d.spots);
        setCount(d.count);
      })
      .catch(() => undefined);
  }, [icm, stackBb, prune, available]);

  const active = spots.find((s) => s.heroPos === hero) ?? spots[0];

  useEffect(() => {
    if (!active) return;
    const snapped = nearestVerifiedStack(stackBb, available);
    api<{ matrix: MatrixCell[] }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({
        spot: {
          spotType: active.spotType || "rfi",
          heroPos: active.heroPos || hero,
          villainPos: active.villainPos || "BB",
          stackBb: snapped,
          format: "online",
          icmStage: icm,
        },
        view: "gto",
        pruneBelow3: prune,
      }),
    })
      .then((d) => {
        setMatrix(d.matrix);
        setPicked((cur) => (cur ? d.matrix.find((c) => c.hand === cur.hand) ?? cur : null));
      })
      .catch(() => undefined);
  }, [active, hero, icm, stackBb, prune, available]);

  const freqs = active ? (prune ? active.prunedFreqs : active.rawFreqs) : {};
  const tiles = Object.entries(freqs).filter(([, v]) => Number(v) > 0);

  function togglePrune(next: boolean) {
    setPrune(next);
    window.localStorage.setItem("jesse-prune", next ? "1" : "0");
    window.dispatchEvent(new Event("prune-changed"));
  }

  return (
    <div className="stack">
      <div>
        <p className="tiny">Study · {count} verified spots</p>
        <h1 style={{ margin: "4px 0 0", fontSize: 28 }}>Range matrix</h1>
      </div>
      <div className="row">
        {(["chip_ev", "final_table", "bubble"] as const).map((s) => (
          <button key={s} className={`chip ${icm === s ? "active" : ""}`} onClick={() => setIcm(s)}>
            {s === "chip_ev" ? "ChipEV" : s === "final_table" ? "FT ICM" : "Bubble ICM"}
          </button>
        ))}
      </div>
      <div className="row">
        {available.map((depth) => (
          <button
            key={depth}
            className={`chip ${nearestVerifiedStack(stackBb, available) === depth ? "active" : ""}`}
            onClick={() => setStackBb(depth)}
          >
            {depth}bb
          </button>
        ))}
      </div>
      <div className="row">
        {POSITIONS.map((pos) => (
          <button key={pos} className={`chip ${hero === pos ? "active" : ""}`} onClick={() => setHero(pos)}>
            {pos}
          </button>
        ))}
        <label className="row">
          <input type="checkbox" checked={prune} onChange={(e) => togglePrune(e.target.checked)} />
          Prune &lt;3% — Jesse K Rule
        </label>
      </div>
      <div className="study-layout">
        <div className="card">
          <HandMatrix
            cells={matrix}
            heroHand={picked?.hand}
            onPick={(hand) => {
              const cell = matrix.find((c) => c.hand === hand) ?? { hand, primary: "fold" };
              setPicked(cell);
            }}
          />
        </div>
        <div className="stack">
          <div className="action-tiles">
            {tiles.map(([action, pct]) => (
              <div
                key={action}
                className="action-tile"
                style={{ background: action === "fold" ? "#2563eb" : action === "shove" ? "#7f1d1d" : action === "call" || action === "limp" ? "#16a34a" : "#dc2626" }}
              >
                <span>{action}</span>
                <strong>{Number(pct).toFixed(1)}%</strong>
                <span className="tiny" style={{ color: "white" }}>
                  {Math.round((Number(pct) / 100) * 1326)} combos
                </span>
              </div>
            ))}
          </div>
          {active && (
            <div className="card">
              <h3>GTO vs 6.8M Human Pool</h3>
              <p className="tiny">{active.label}</p>
              <p>
                Raw GTO:{" "}
                {Object.entries(active.rawFreqs)
                  .map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`)
                  .join(" · ")}
              </p>
            </div>
          )}
          <div className="card scroll-x">
            <h3>Spots at this depth</h3>
            {spots.map((s) => (
              <p key={s.id} className="tiny">
                {s.label} · {s.combos.toLocaleString()} combos
              </p>
            ))}
          </div>
        </div>
      </div>
      <div className="study-readout">
        {picked ? (
          <>
            <strong>{picked.hand}</strong>
            <span>
              Pruned{" "}
              {fmtMix(picked.prunedMix ?? picked.mix) || picked.primary}
            </span>
            <span>
              Raw {fmtMix(picked.rawMix ?? picked.mix) || picked.primary}
            </span>
            <span>
              Exploit delta{" "}
              {picked.gto && picked.exploit && picked.gto !== picked.exploit
                ? `${picked.gto} → ${picked.exploit}`
                : "none"}
            </span>
          </>
        ) : (
          <span>Tap a hand to inspect pruned, raw, and exploit delta.</span>
        )}
      </div>
    </div>
  );
}

function fmtMix(mix?: Record<string, number>) {
  if (!mix) return "";
  return Object.entries(mix)
    .filter(([, v]) => Number(v) > 0)
    .map(([k, v]) => `${k} ${Math.round((Number(v) > 1 ? Number(v) : Number(v) * 100))}%`)
    .join(" · ");
}
