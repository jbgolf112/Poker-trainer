"use client";

import { useEffect, useMemo, useState } from "react";
import { ExploitBaseline } from "@/components/ExploitBaseline";
import { PruneToggle, StackDepthBar } from "@/components/StackDepthBar";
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
};

export default function SpotsPage() {
  const [icm, setIcm] = useState<"chip_ev" | "final_table" | "bubble">("chip_ev");
  const [stackBb, setStackBb] = useState(10);
  const [prune, setPrune] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [spots, setSpots] = useState<SpotRow[]>([]);
  const [count, setCount] = useState(0);

  const available = useMemo(() => {
    const stacks = stacksForIcm(icm);
    return stacks.length ? stacks : [...VERIFIED_STACKS];
  }, [icm]);

  useEffect(() => {
    const snapped = nearestVerifiedStack(stackBb, available);
    api<{ spots: SpotRow[]; count: number }>(`/api/spots?icm=${icm}&stack=${snapped}&prune=${prune ? "1" : "0"}`)
      .then((d) => {
        setSpots(d.spots);
        setCount(d.count);
      })
      .catch(() => undefined);
  }, [icm, stackBb, prune, available]);

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>Spot Browser</h1>
      <p className="muted">
        Verified GTO Wizard MTT spots from 4bb to 100bb · 8-max · 0.125bb ante · 1,326 combos each · {count} published
        baselines.
      </p>
      <div className="row">
        {(["chip_ev", "final_table", "bubble"] as const).map((s) => (
          <button key={s} className={`chip ${icm === s ? "active" : ""}`} onClick={() => setIcm(s)}>
            {s.replace("_", " ")}
          </button>
        ))}
      </div>
      <StackDepthBar stackBb={stackBb} onChange={setStackBb} available={available} />
      <PruneToggle prune={prune} onChange={setPrune} showRaw={showRaw} onShowRaw={setShowRaw} />
      <div className="card scroll-x">
        <table>
          <thead>
            <tr>
              <th>Spot</th>
              <th>{prune && !showRaw ? "Playable frequencies" : "Raw GTO frequencies"}</th>
              <th>Combos</th>
            </tr>
          </thead>
          <tbody>
            {spots.map((s) => {
              const freqs = showRaw || !prune ? s.rawFreqs : s.prunedFreqs;
              return (
                <tr key={s.id}>
                  <td>
                    <div>{s.label}</div>
                    <div className="tiny">{s.sizes}</div>
                  </td>
                  <td>
                    {Object.entries(freqs)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                      .join(" · ")}
                    {prune && !showRaw && (
                      <div className="tiny">
                        Raw:{" "}
                        {Object.entries(s.rawFreqs)
                          .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                          .join(" · ")}
                      </div>
                    )}
                  </td>
                  <td>{s.combos.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ExploitBaseline />
    </div>
  );
}
