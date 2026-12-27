"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { PokerTable } from "@/components/PokerTable";
import { api } from "@/lib/client";
import { availableActions, HANDS_169 } from "@/lib/poker/hands";
import { pickWeightedSpot, type LeakRow } from "@/lib/poker/leaks";
import { rollHundred } from "@/lib/poker/rng";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";
import { TABLE_KINDS, tableMeta, type TableKind } from "@/lib/poker/table";
import type { IcmStage, SpotSpec } from "@/lib/poker/engine";

type Grade = {
  correct: boolean;
  recommended: string;
  gto: string;
  exploit: string;
  evLossBb: number;
  why: string;
  rngAction?: string | null;
};

type Benchmark = {
  label: string;
  freqs: Record<string, number>;
  rawFreqs: Record<string, number>;
  prunedFreqs: Record<string, number>;
  mda: { pct: Record<string, number> };
};

type SessionStats = { hands: number; moves: number; score: number; evLostBb: number; grades: Record<string, number> };
type LeakInfo = LeakRow & { label: string };
type PauseMode = "every" | "mistakes";

function actionClass(action: string) {
  return `act-${action}`;
}

function actionLabel(action: string, stackBb: number) {
  if (action === "shove") return `ALL-IN ${stackBb}`;
  if (action === "fold") return "FOLD";
  if (action === "call" || action === "check" || action === "limp") return action.toUpperCase();
  if (action === "raise") return "RAISE 2.0";
  return action.toUpperCase();
}

function gradeLabel(grade: Grade) {
  if (grade.correct && grade.evLossBb <= 0) return "Best";
  if (grade.correct) return "Correct";
  if (grade.evLossBb < 0.35) return "Inaccuracy";
  if (grade.evLossBb < 1.2) return "Wrong";
  return "Blunder";
}

export default function DrillsPage() {
  const router = useRouter();
  const [icm, setIcm] = useState<IcmStage>("chip_ev");
  const [table, setTable] = useState<TableKind>("online_pool");
  const [spot, setSpot] = useState<SpotSpec | null>(null);
  const [matrix, setMatrix] = useState<MatrixCell[]>([]);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [queue, setQueue] = useState<SpotSpec[]>([]);
  const [leaks, setLeaks] = useState<LeakInfo[]>([]);
  const [benchmark, setBenchmark] = useState<Benchmark | null>(null);
  const [stackBb, setStackBb] = useState(10);
  const [prune, setPrune] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [session, setSession] = useState<SessionStats | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [rngOn, setRngOn] = useState(false);
  const [rngRoll, setRngRoll] = useState<number | null>(null);
  const [pauseMode, setPauseMode] = useState<PauseMode>("every");
  const [leaksMode, setLeaksMode] = useState(false);
  const [toast, setToast] = useState("");

  const meta = tableMeta(table);
  const view = meta.view;
  const benchIcm = icm === "final_table" || icm === "uneven_ft" ? "final_table" : icm === "bubble" ? "bubble" : "chip_ev";
  const availableStacks = stacksForIcm(benchIcm).length ? stacksForIcm(benchIcm) : [...VERIFIED_STACKS];
  const snappedStack = nearestVerifiedStack(stackBb, availableStacks);

  async function loadSession() {
    const d = await api<{ session: SessionStats }>("/api/dashboard");
    setSession(d.session);
  }

  async function loadQueue(nextStack = snappedStack) {
    const d = await api<{ queue: SpotSpec[]; leaks: LeakInfo[]; pick?: SpotSpec }>(
      `/api/drills?format=${meta.format}&icm=${icm}&stack=${nextStack}&table=${table}&leaks=${leaksMode ? "1" : "0"}`,
    );
    setQueue(d.queue);
    setLeaks(d.leaks ?? []);
    const first = d.pick ?? d.queue[0];
    if (first) await loadSpot(first);
  }

  function randomHand() {
    return HANDS_169[Math.floor(Math.random() * HANDS_169.length)];
  }

  async function loadSpot(next: SpotSpec, keepHand = false) {
    const dealt = {
      ...next,
      format: meta.format,
      icmStage: icm,
      heroHand: keepHand && next.heroHand ? next.heroHand : randomHand(),
    };
    setSpot(dealt);
    setGrade(null);
    setRevealed(false);
    setShowRaw(false);
    setToast("");
    setRngRoll(rngOn ? rollHundred() : null);
    const d = await api<{ matrix: MatrixCell[]; benchmark: Benchmark | null }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({ spot: dealt, view, pruneBelow3: prune }),
    });
    setMatrix(d.matrix);
    setBenchmark(d.benchmark);
  }

  useEffect(() => {
    const stored = window.localStorage.getItem("jesse-prune");
    if (stored === "0") setPrune(false);
    if (window.localStorage.getItem("drill-rng") === "1") setRngOn(true);
    if (window.localStorage.getItem("drill-pause") === "mistakes") setPauseMode("mistakes");
    const params = new URLSearchParams(window.location.search);
    if (params.get("leaks") === "1") setLeaksMode(true);
    const storedTable = window.localStorage.getItem("drill-table") as TableKind | null;
    if (storedTable === "online_pool" || storedTable === "live_rec" || storedTable === "gto") setTable(storedTable);
  }, []);

  useEffect(() => {
    loadQueue().catch(() => undefined);
    loadSession().catch(() => undefined);
    const fn = () => {
      loadQueue().catch(() => undefined);
      loadSession().catch(() => undefined);
    };
    window.addEventListener("player-changed", fn);
    return () => window.removeEventListener("player-changed", fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [icm, snappedStack, table, leaksMode]);

  useEffect(() => {
    if (!spot) return;
    loadSpot(spot, true).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, prune, rngOn]);

  const actions = useMemo(() => (spot ? availableActions(spot.spotType) : []), [spot]);
  const showSpoilers = Boolean(grade) || revealed;
  const freqs = benchmark
    ? showRaw || !prune
      ? benchmark.rawFreqs ?? benchmark.freqs
      : benchmark.prunedFreqs ?? benchmark.freqs
    : {};

  async function act(heroAction: string) {
    if (!spot) return;
    const d = await api<{ grade: Grade }>("/api/drills", {
      method: "POST",
      body: JSON.stringify({ spot, heroAction, view, table, rngRoll: rngOn ? rngRoll : null }),
    });
    setGrade(d.grade);
    setHistory((h) => [`${spot.heroHand} ${heroAction} · ${d.grade.evLossBb.toFixed(2)}bb`, ...h].slice(0, 8));
    loadSession().catch(() => undefined);
    loadQueueKeepHand().catch(() => undefined);
  }

  async function loadQueueKeepHand() {
    const d = await api<{ queue: SpotSpec[]; leaks: LeakInfo[] }>(
      `/api/drills?format=${meta.format}&icm=${icm}&stack=${snappedStack}&table=${table}&leaks=${leaksMode ? "1" : "0"}`,
    );
    setQueue(d.queue);
    setLeaks(d.leaks ?? []);
  }

  function nextHand() {
    const next = leaksMode ? pickWeightedSpot(queue, leaks) : queue[Math.floor(Math.random() * Math.max(queue.length, 1))];
    if (next) loadSpot({ ...next, format: meta.format, icmStage: icm });
  }

  function studySpot() {
    if (!spot) return;
    router.push(`/spots?icm=${benchIcm}&stack=${spot.stackBb}&hero=${spot.heroPos}&villain=${spot.villainPos}&type=${spot.spotType}`);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "e" || e.key === "E") nextHand();
      if ((e.key === "r" || e.key === "R") && spot) loadSpot(spot, true);
      if (e.shiftKey && (e.key === "S" || e.key === "s") && showSpoilers) studySpot();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, spot, benchIcm, showSpoilers, leaksMode, leaks]);

  useEffect(() => {
    if (!grade || pauseMode !== "mistakes") return;
    const label = gradeLabel(grade);
    if (label !== "Best" && label !== "Correct") return;
    setToast(label);
    const id = window.setTimeout(() => nextHand(), 500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grade, pauseMode]);

  function togglePrune(next: boolean) {
    setPrune(next);
    window.localStorage.setItem("jesse-prune", next ? "1" : "0");
    window.dispatchEvent(new Event("prune-changed"));
  }

  function chooseTable(next: TableKind) {
    setTable(next);
    window.localStorage.setItem("drill-table", next);
  }

  const potBb = spot ? Math.max(2.5, spot.stackBb * 0.28) : 4;
  const potOdds = 30;
  const grades = session?.grades ?? {};
  const gradeTotal = Object.values(grades).reduce((a, b) => a + Number(b), 0) || 1;
  const mistakePause = grade && pauseMode === "mistakes" && gradeLabel(grade) !== "Best" && gradeLabel(grade) !== "Correct";
  const showFeedback = Boolean(grade) && (pauseMode === "every" || mistakePause);

  return (
    <div className="stack drill-page">
      <div className="action-strip">
        <span>{snappedStack}bb {benchIcm === "chip_ev" ? "ChipEV" : benchIcm === "final_table" ? "FT ICM" : "Bubble ICM"}</span>
        {spot && <span>{spot.heroPos} {spot.spotType.replace("_", " ")}</span>}
        {spot && spot.villainPos !== spot.heroPos && <span>vs {spot.villainPos}</span>}
        <span className="take">Take Action</span>
        {leaksMode && <span className="leaks-pill">Leaks on</span>}
        {showSpoilers && (
          <button className="btn" onClick={studySpot}>
            Study this spot
          </button>
        )}
        {!grade && !revealed && (
          <button className="btn" onClick={() => setRevealed(true)}>
            Hint / Reveal
          </button>
        )}
      </div>

      <div className="drill-canvas">
        <aside className="side-panel stack drill-controls">
          <h3>Session</h3>
          <div className="row">
            <div>
              <div className="tiny">Hands</div>
              <div className="kpi">{session?.hands ?? 0}</div>
            </div>
            <div>
              <div className="tiny">Moves</div>
              <div className="kpi">{session?.moves ?? 0}</div>
            </div>
            <div>
              <div className="tiny">Score</div>
              <div className="kpi">{session?.score ?? 0}%</div>
            </div>
          </div>
          <div className="grade-bar">
            <span className="grade-best" style={{ width: `${((grades.best ?? 0) / gradeTotal) * 100}%` }} />
            <span className="grade-correct" style={{ width: `${((grades.correct ?? 0) / gradeTotal) * 100}%` }} />
            <span className="grade-inaccuracy" style={{ width: `${((grades.inaccuracy ?? 0) / gradeTotal) * 100}%` }} />
            <span className="grade-wrong" style={{ width: `${((grades.wrong ?? 0) / gradeTotal) * 100}%` }} />
            <span className="grade-blunder" style={{ width: `${((grades.blunder ?? 0) / gradeTotal) * 100}%` }} />
          </div>
          <p className="tiny">EV loss {session?.evLostBb ?? 0}bb</p>
          <button className={`btn ${leaksMode ? "primary" : ""}`} onClick={() => setLeaksMode((v) => !v)}>
            Drill My Leaks
          </button>
          {leaksMode && (
            <p className="tiny">
              {leaks.length
                ? `Targeting ${leaks.map((l) => l.label).join(" · ")}`
                : "No leak history yet — dealing the current stack mix until misses land."}
            </p>
          )}
          <div className="tiny">Table</div>
          <div className="row">
            {TABLE_KINDS.map((kind) => (
              <button key={kind.id} className={`chip ${table === kind.id ? "active" : ""}`} onClick={() => chooseTable(kind.id)}>
                {kind.label}
              </button>
            ))}
          </div>
          <div className="row">
            {(["chip_ev", "final_table", "bubble"] as IcmStage[]).map((s) => (
              <button key={s} className={`chip ${icm === s ? "active" : ""}`} onClick={() => setIcm(s)}>
                {s === "chip_ev" ? "ChipEV" : s === "final_table" ? "FT ICM" : "Bubble ICM"}
              </button>
            ))}
          </div>
          <div className="row">
            {availableStacks.map((depth) => (
              <button key={depth} className={`chip ${snappedStack === depth ? "active" : ""}`} onClick={() => setStackBb(depth)}>
                {depth}bb
              </button>
            ))}
          </div>
          <label className="row">
            <input type="checkbox" checked={prune} onChange={(e) => togglePrune(e.target.checked)} />
            Prune &lt;3% — Jesse K Rule
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={rngOn}
              onChange={(e) => {
                setRngOn(e.target.checked);
                window.localStorage.setItem("drill-rng", e.target.checked ? "1" : "0");
              }}
            />
            RNG Dice
          </label>
          <div className="tiny">Pause After</div>
          <div className="row">
            <button
              className={`chip ${pauseMode === "every" ? "active" : ""}`}
              onClick={() => {
                setPauseMode("every");
                window.localStorage.setItem("drill-pause", "every");
              }}
            >
              Every Hand
            </button>
            <button
              className={`chip ${pauseMode === "mistakes" ? "active" : ""}`}
              onClick={() => {
                setPauseMode("mistakes");
                window.localStorage.setItem("drill-pause", "mistakes");
              }}
            >
              Mistakes Only
            </button>
          </div>
        </aside>

        <section className="drill-table">
          {spot && (
            <>
              <div className={`table-badge table-${table}`}>{meta.label}</div>
              <PokerTable
                heroPos={spot.heroPos}
                villainPos={spot.villainPos}
                heroCards={spot.heroHand}
                stackBb={spot.stackBb}
                potBb={potBb}
                potOdds={potOdds}
                rngRoll={rngOn ? rngRoll : null}
              />
              {!grade && (
                <div className="action-dock">
                  {actions.map((a) => (
                    <button key={a} className={actionClass(a)} onClick={() => act(a)}>
                      {actionLabel(a, spot.stackBb)}
                    </button>
                  ))}
                </div>
              )}
              {revealed && !grade && benchmark && (
                <div className="card stack">
                  <p className="tiny">
                    {Object.entries(freqs)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                      .join(" · ")}
                  </p>
                  <div className="why">
                    GTO {Object.entries(benchmark.rawFreqs ?? benchmark.freqs).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                    <div className="tiny">
                      Human pool {Object.entries(benchmark.mda.pct).filter(([k]) => !k.includes("raise_")).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                    </div>
                  </div>
                </div>
              )}
              {showFeedback && grade && (
                <div className="card stack" style={{ textAlign: "center" }}>
                  <div className="score-ring" style={{ ["--score" as string]: `${Math.max(8, 100 - grade.evLossBb * 40)}%` }}>
                    <strong>{Math.max(0, Math.round(100 - grade.evLossBb * 40))}%</strong>
                  </div>
                  <div className={`grade-badge grade-${gradeLabel(grade).toLowerCase()}`}>{gradeLabel(grade)}</div>
                  <p className="tiny">EV loss {grade.evLossBb.toFixed(2)}bb</p>
                  {rngOn && rngRoll != null && (
                    <p className="tiny">
                      RNG {rngRoll}
                      {grade.rngAction ? ` → ${grade.rngAction}` : ""}
                    </p>
                  )}
                  <div className="freq-bar">
                    {Object.entries(freqs)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([action, pct]) => (
                        <span
                          key={action}
                          className={action === "fold" ? "grade-wrong" : action === "shove" ? "grade-blunder" : "grade-correct"}
                          style={{ width: `${pct}%`, background: action === "fold" ? "#3b82f6" : action === "shove" ? "#7f1d1d" : action === "call" ? "#22c55e" : "#ef4444" }}
                        />
                      ))}
                  </div>
                  <p className="tiny">
                    {Object.entries(freqs)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                      .join(" · ")}
                  </p>
                  <button className="chip" onClick={() => setShowRaw((v) => !v)}>
                    {showRaw ? "Showing raw GTO" : "Peek raw GTO"}
                  </button>
                  <div className="why">{grade.why}</div>
                  <div className="row" style={{ justifyContent: "center" }}>
                    <button className="btn" onClick={() => loadSpot(spot, true)}>
                      Repeat Hand
                    </button>
                    <button className="btn primary" onClick={nextHand}>
                      Next Hand
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <aside className="side-panel stack">
          {showSpoilers ? (
            <>
              <h3>Show hero strategy</h3>
              <HandMatrix cells={matrix} heroHand={spot?.heroHand} />
              {benchmark && (
                <div className="why">
                  GTO {Object.entries(benchmark.rawFreqs ?? benchmark.freqs).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                  <div className="tiny">
                    Human pool {Object.entries(benchmark.mda.pct).filter(([k]) => !k.includes("raise_")).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                  </div>
                </div>
              )}
              <Link className="tiny" href="/spots">
                Open full study matrix
              </Link>
            </>
          ) : (
            <p className="tiny">Strategy stays hidden until you act or tap Hint / Reveal.</p>
          )}
          <h3>History</h3>
          {history.length === 0 && <p className="tiny">No hands yet this session.</p>}
          {history.map((line) => (
            <div key={line} className="tiny">
              {line}
            </div>
          ))}
        </aside>
      </div>
      {toast && <div className="check-toast">✓ {toast}</div>}
    </div>
  );
}
