"use client";

import { useEffect, useMemo, useState } from "react";
import { FeltTable } from "@/components/FeltTable";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { api } from "@/lib/client";
import { availableActions } from "@/lib/poker/hands";
import type { Action, IcmStage, SpotSpec, ViewMode } from "@/lib/poker/engine";

type Grade = {
  correct: boolean;
  recommended: string;
  gto: string;
  icm: string;
  exploit: string;
  evLossBb: number;
  why: string;
};

export default function DrillsPage() {
  const [format, setFormat] = useState<"online" | "live">("online");
  const [icm, setIcm] = useState<IcmStage>("chip_ev");
  const [view, setView] = useState<ViewMode>("exploit");
  const [mode, setMode] = useState<"single" | "multi" | "range">("single");
  const [spot, setSpot] = useState<SpotSpec | null>(null);
  const [matrix, setMatrix] = useState<MatrixCell[]>([]);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [queue, setQueue] = useState<SpotSpec[]>([]);
  const [tables, setTables] = useState<SpotSpec[]>([]);
  const [clock, setClock] = useState(12);
  const [painted, setPainted] = useState<Record<string, string>>({});
  const [paintAction, setPaintAction] = useState<Action>("raise");
  const [rangeScore, setRangeScore] = useState<string>("");

  async function loadQueue() {
    const d = await api<{ queue: SpotSpec[] }>(`/api/drills?format=${format}&icm=${icm}`);
    setQueue(d.queue);
    const first = d.queue[0];
    if (first) await loadSpot(first);
  }

  async function loadSpot(next: SpotSpec) {
    setSpot(next);
    setGrade(null);
    const d = await api<{ matrix: MatrixCell[] }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({ spot: next, view }),
    });
    setMatrix(d.matrix);
  }

  useEffect(() => {
    loadQueue().catch(() => undefined);
    const fn = () => loadQueue().catch(() => undefined);
    window.addEventListener("player-changed", fn);
    return () => window.removeEventListener("player-changed", fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, icm, view]);

  useEffect(() => {
    setGrade(null);
  }, [mode]);

  useEffect(() => {
    if (mode !== "multi") return;
    const id = setInterval(() => setClock((c) => (c <= 1 ? 12 : c - 1)), 1000);
    return () => clearInterval(id);
  }, [mode]);

  const actions = useMemo(() => (spot ? availableActions(spot.spotType) : []), [spot]);

  async function act(heroAction: string, target = spot) {
    if (!target) return;
    const d = await api<{ grade: Grade }>("/api/drills", {
      method: "POST",
      body: JSON.stringify({ spot: target, heroAction }),
    });
    setGrade(d.grade);
    const refreshed = await api<{ matrix: MatrixCell[] }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({ spot: target, view, heroAction }),
    });
    setMatrix(refreshed.matrix);
  }

  async function startMulti() {
    const four = (queue.length ? queue : []).slice(0, 4);
    while (four.length < 4) four.push(queue[four.length % Math.max(queue.length, 1)] || spot!);
    setTables(four.filter(Boolean));
    setMode("multi");
    setClock(12);
  }

  async function gradeRange() {
    if (!spot) return;
    const d = await api<{ accuracy: number; evDelta: number; byCat: Record<string, { accuracy: number; evDelta: number }> }>(
      "/api/range",
      { method: "POST", body: JSON.stringify({ painted, spot }) },
    );
    setRangeScore(
      `Accuracy ${(d.accuracy * 100).toFixed(1)}% · EV delta ${d.evDelta.toFixed(2)} · ` +
        Object.entries(d.byCat)
          .map(([k, v]) => `${k} ${(v.accuracy * 100).toFixed(0)}%`)
          .join(" · "),
    );
  }

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>Exploitative Drill Arena</h1>
      <div className="row">
        <button className={`chip ${format === "online" ? "active" : ""}`} onClick={() => setFormat("online")}>
          Online MTT
        </button>
        <button className={`chip ${format === "live" ? "active" : ""}`} onClick={() => setFormat("live")}>
          Live MTT
        </button>
        {(["chip_ev", "early", "mid", "bubble", "final_table", "uneven_ft"] as IcmStage[]).map((s) => (
          <button key={s} className={`chip ${icm === s ? "active" : ""}`} onClick={() => setIcm(s)}>
            {s.replace("_", " ")}
          </button>
        ))}
      </div>
      <div className="row">
        {(["gto", "icm", "exploit", "diff"] as ViewMode[]).map((v) => (
          <button key={v} className={`tab ${view === v ? "active" : ""}`} onClick={() => setView(v)}>
            {v === "gto" ? "GTO Baseline" : v === "icm" ? "ICM Adjusted" : v === "exploit" ? "Pool Exploit" : "Diff View"}
          </button>
        ))}
      </div>
      <div className="row">
        <button className={`chip ${mode === "single" ? "active" : ""}`} onClick={() => setMode("single")}>
          Single table
        </button>
        <button className={`chip ${mode === "multi" ? "active" : ""}`} onClick={startMulti}>
          Timed 4-table
        </button>
        <button className={`chip ${mode === "range" ? "active" : ""}`} onClick={() => setMode("range")}>
          Range Builder
        </button>
      </div>

      {mode === "multi" && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3>Shot clock</h3>
            <div className="clock">{clock}s</div>
          </div>
          <div className="grid-2">
            {tables.map((t, i) => (
              <div key={i} className="card">
                <div className="tiny">
                  Table {i + 1}: {t.heroPos} {t.heroHand} · {t.spotType} · {t.stackBb}bb
                </div>
                <div className="actions" style={{ marginTop: 8 }}>
                  {availableActions(t.spotType).map((a) => (
                    <button key={a} className="btn" onClick={() => act(a, t)}>
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {spot && mode !== "multi" && (
        <div className="grid-2">
          <div className="card">
            <FeltTable
              heroPos={spot.heroPos}
              villainPos={spot.villainPos}
              heroCards={spot.heroHand}
              stackBb={spot.stackBb}
              pot="Pot 6.5bb"
              blinds="Blinds 1/2 · ante on"
              icm={icm}
              format={format}
            />
            <p>
              Hero {spot.heroPos} with <strong>{spot.heroHand}</strong> · {spot.spotType.replace("_", " ")} vs {spot.villainPos}
            </p>
            {mode === "single" && (
              <div className="actions">
                {actions.map((a) => (
                  <button key={a} className="btn primary" onClick={() => act(a)}>
                    {a}
                  </button>
                ))}
                <button
                  className="btn"
                  onClick={() => {
                    const next = queue[Math.floor(Math.random() * queue.length)];
                    if (next) loadSpot({ ...next, format, icmStage: icm });
                  }}
                >
                  Next spot
                </button>
              </div>
            )}
            {mode === "range" && (
              <div className="stack">
                <div className="row">
                  {actions.map((a) => (
                    <button key={a} className={`chip ${paintAction === a ? "active" : ""}`} onClick={() => setPaintAction(a as Action)}>
                      Paint {a}
                    </button>
                  ))}
                  <button className="btn primary" onClick={gradeRange}>
                    Grade range
                  </button>
                </div>
                {rangeScore && <div className="why">{rangeScore}</div>}
              </div>
            )}
            {grade && (
              <div className="stack" style={{ marginTop: 10 }}>
                <div className="why">{grade.why}</div>
                <div className="tiny">
                  GTO {grade.gto} · ICM {grade.icm} · Exploit {grade.exploit} · EV loss {grade.evLossBb}bb
                </div>
              </div>
            )}
          </div>
          <div className="card">
            <h3>169-hand matrix</h3>
            <p className="tiny">Diff outlines combos that shift from GTO when exploiting the active pool.</p>
            <HandMatrix
              cells={matrix}
              heroHand={spot.heroHand}
              paint={mode === "range" ? painted : undefined}
              onPick={(hand) => {
                if (mode === "range") setPainted((p) => ({ ...p, [hand]: paintAction }));
                else loadSpot({ ...spot, heroHand: hand, format, icmStage: icm });
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
