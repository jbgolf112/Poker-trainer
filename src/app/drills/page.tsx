"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { ExploitFeedback } from "@/components/ExploitFeedback";
import { FullHandTrainer } from "@/components/FullHandTrainer";
import { PokerTable } from "@/components/PokerTable";
import { api } from "@/lib/client";
import { availableActions } from "@/lib/poker/hands";
import { actionLabel, postflopNode } from "@/lib/poker/postflop";
import { multistreetNode } from "@/lib/poker/multistreet";
import { rollHundred } from "@/lib/poker/rng";
import type { StudyTexture } from "@/lib/poker/studyTree";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";
import { TABLE_KINDS, tableMeta, type TableKind } from "@/lib/poker/table";
import { actionHistory, committedBets, contextLabel, potForSpot, remainForSpot } from "@/lib/poker/tableView";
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
  mda: { pct: Record<string, number>; n?: number | null };
  texture?: string;
  bucket?: string;
  source?: string;
  poolNote?: string;
  rangeLevel?: boolean;
};

type SessionStats = { hands: number; moves: number; score: number; evLostBb: number; grades: Record<string, number> };

function actionClass(action: string) {
  if (action.startsWith("bet_") || action.startsWith("raise_")) return "act-raise";
  return `act-${action}`;
}

function dockRows(actions: string[]) {
  const passive = actions.filter((a) => a === "fold" || a === "check" || a === "call" || a === "limp");
  const aggressive = actions.filter((a) => a !== "fold" && a !== "check" && a !== "call" && a !== "limp");
  return { passive, aggressive };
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
  const [benchmark, setBenchmark] = useState<Benchmark | null>(null);
  const [stackBb, setStackBb] = useState(10);
  const [prune, setPrune] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [session, setSession] = useState<SessionStats | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [rngOn, setRngOn] = useState(false);
  const [rngRoll, setRngRoll] = useState<number | null>(null);
  const [playMode, setPlayMode] = useState<"spot" | "full">("spot");
  const [autoNext, setAutoNext] = useState(false);
  const [holdHand, setHoldHand] = useState(false);
  const [fullSection, setFullSection] = useState<string | null>(null);
  const [fullSpot, setFullSpot] = useState<string | null>(null);
  const [fromPreflop, setFromPreflop] = useState(false);
  const [replayRank, setReplayRank] = useState<number | null>(null);
  const drillSpot = useRef<SpotSpec | null>(null);
  const drillTexture = useRef<StudyTexture | "all">("all");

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
    const d = await api<{ queue: SpotSpec[] }>(`/api/drills?format=${meta.format}&icm=${icm}&stack=${nextStack}&table=${table}`);
    setQueue(d.queue);
    if (drillSpot.current) {
      await loadSpot(drillSpot.current);
      return;
    }
    const first = d.queue[0];
    if (first) await loadSpot(first);
  }

  async function loadSpot(next: SpotSpec, keepHand = false) {
    const node = postflopNode(next.nodeId);
    const multi = multistreetNode(next.nodeId);
    const dealtCards = await api<{
      heroCardsExact: string[];
      villainCardsExact: string[];
      heroHand: string;
      board?: string[];
      texture?: string;
    }>("/api/deal", {
      method: "POST",
      body: JSON.stringify({
        spot: { ...next, format: meta.format, icmStage: icm },
        prune,
        texture: drillTexture.current,
        keep: keepHand
          ? { board: next.board, heroCardsExact: next.heroCardsExact, villainCardsExact: next.villainCardsExact }
          : undefined,
      }),
    });
    const dealt = {
      ...next,
      format: meta.format,
      icmStage: icm,
      heroHand: dealtCards.heroHand,
      board: multi ? dealtCards.board ?? multi.board : node ? dealtCards.board : undefined,
      texture: multi || node ? dealtCards.texture : undefined,
      heroCardsExact: dealtCards.heroCardsExact,
      villainCardsExact: dealtCards.villainCardsExact,
      street: multi ? multi.street : node ? ("flop" as const) : ("preflop" as const),
      potBb: multi?.potBb ?? node?.potBb ?? next.potBb,
    };
    setSpot(dealt);
    setGrade(null);
    setRevealed(false);
    setShowRaw(false);
    setRngRoll(rngOn ? rollHundred() : null);
    const d = await api<{ matrix: MatrixCell[]; benchmark: Benchmark | null }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({ spot: dealt, view, pruneBelow3: prune }),
    });
    setMatrix(d.matrix);
    setBenchmark(d.benchmark);
    if (typeof window !== "undefined") window.scrollTo(0, 0);
  }

  useEffect(() => {
    const stored = window.localStorage.getItem("jesse-prune");
    if (stored === "0") setPrune(false);
    if (window.localStorage.getItem("drill-rng") === "1") setRngOn(true);
    const storedTable = window.localStorage.getItem("drill-table") as TableKind | null;
    if (storedTable === "online_pool" || storedTable === "live_rec" || storedTable === "gto") setTable(storedTable);
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "full") setPlayMode("full");
    if (params.get("section")) setFullSection(params.get("section"));
    if (params.get("spot")) setFullSpot(params.get("spot"));
    if (params.get("from") === "preflop") setFromPreflop(true);
    if (window.localStorage.getItem("drill-auto-next") === "1") setAutoNext(true);
    if (params.get("replay")) {
      setPlayMode("full");
      setReplayRank(Number(params.get("replay")));
    }
    if (params.get("drill") === "1") {
      setPlayMode("spot");
      setRevealed(false);
      const stack = Number(params.get("stack"));
      if (Number.isFinite(stack) && stack > 0) setStackBb(stack);
      const stage = params.get("icm");
      if (stage === "chip_ev" || stage === "final_table" || stage === "bubble") setIcm(stage);
      const nextTable = params.get("table") as TableKind | null;
      if (nextTable === "gto" || nextTable === "online_pool" || nextTable === "live_rec") {
        setTable(nextTable);
        window.localStorage.setItem("drill-table", nextTable);
      }
      const texture = params.get("texture") as StudyTexture | null;
      if (texture) drillTexture.current = texture;
      const hero = params.get("hero") || "BTN";
      const villain = params.get("villain") || "BB";
      const spotType = (params.get("type") || "rfi") as SpotSpec["spotType"];
      const nodeId = params.get("nodeId") || undefined;
      const opener = params.get("opener") || undefined;
      const line = params.get("line") === "3bp" || params.get("line") === "srp" || params.get("line") === "limp" ? params.get("line") : undefined;
      const heroPriorParam = params.get("heroPrior");
      const heroPrior =
        heroPriorParam === "none" ||
        heroPriorParam === "open" ||
        heroPriorParam === "call" ||
        heroPriorParam === "3bet" ||
        heroPriorParam === "4bet" ||
        heroPriorParam === "limp"
          ? heroPriorParam
          : undefined;
      drillSpot.current = {
        spotType: nodeId ? (spotType === "vs_cbet" ? "vs_cbet" : "cbet") : spotType,
        heroPos: hero,
        villainPos: villain,
        heroHand: "AJo",
        stackBb: Number.isFinite(stack) && stack > 0 ? stack : 10,
        format: nextTable === "live_rec" ? "live" : "online",
        icmStage: stage === "final_table" || stage === "bubble" ? stage : "chip_ev",
        nodeId,
        street: (params.get("street") as SpotSpec["street"]) || (nodeId ? "flop" : "preflop"),
        opener,
        line: line as "3bp" | "srp" | "limp" | undefined,
        heroPrior,
      };
    }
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
  }, [icm, snappedStack, table]);

  useEffect(() => {
    if (!spot) return;
    loadSpot(spot, true).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, prune, rngOn]);

  const actions = useMemo(() => (spot ? availableActions(spot.spotType, spot.nodeId) : []), [spot]);
  const rows = dockRows(actions);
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
    setHoldHand(false);
    setHistory((h) => [`${spot.heroHand} ${heroAction} · ${d.grade.evLossBb.toFixed(2)}bb`, ...h].slice(0, 8));
    loadSession().catch(() => undefined);
  }

  useEffect(() => {
    if (!autoNext || holdHand || !grade || playMode !== "spot") return;
    const timer = window.setTimeout(() => nextHand(), 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoNext, holdHand, grade, playMode]);

  function nextHand() {
    const next = queue[Math.floor(Math.random() * Math.max(queue.length, 1))];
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
  }, [queue, spot, benchIcm, showSpoilers]);

  function togglePrune(next: boolean) {
    setPrune(next);
    window.localStorage.setItem("jesse-prune", next ? "1" : "0");
    window.dispatchEvent(new Event("prune-changed"));
  }

  function chooseTable(next: TableKind) {
    setTable(next);
    window.localStorage.setItem("drill-table", next);
  }

  const grades = session?.grades ?? {};
  const gradeTotal = Object.values(grades).reduce((a, b) => a + Number(b), 0) || 1;

  return (
    <div className="stack drill-page">
      <div className="row mode-switch">
        <label className="row">
          <input
            type="checkbox"
            checked={autoNext}
            onChange={(e) => {
              setAutoNext(e.target.checked);
              setHoldHand(false);
              window.localStorage.setItem("drill-auto-next", e.target.checked ? "1" : "0");
            }}
          />
          Auto-Next Hand
        </label>
        <button
          className={`chip ${playMode === "spot" ? "active" : ""}`}
          onClick={() => {
            setPlayMode("spot");
            setReplayRank(null);
            window.localStorage.setItem("drill-mode", "spot");
          }}
        >
          Single Spot
        </button>
        <button
          className={`chip ${playMode === "full" ? "active" : ""}`}
          onClick={() => {
            setPlayMode("full");
            window.localStorage.setItem("drill-mode", "full");
          }}
        >
          Full Hand (Pre → River)
        </button>
      </div>
      {playMode === "full" ? (
        <FullHandTrainer
          replayRank={replayRank}
          prune={prune}
          rngOn={rngOn}
          autoNext={autoNext}
          section={fullSection}
          initialSpot={fullSpot}
          fromPreflop={fromPreflop}
        />
      ) : (
      <>
      <div className="action-strip history-strip">
        {spot && (
          <p className="history-line">
            {actionHistory(spot).map((line, i, all) => (
              <span key={`${line}-${i}`} className={line.endsWith("Take action") ? "take" : ""}>
                {line}
                {i < all.length - 1 ? " · " : ""}
              </span>
            ))}
          </p>
        )}
        {showSpoilers && !spot?.nodeId && (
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
        </aside>

        <section className="drill-table">
          {spot && (
            <>
              <div className={`table-badge table-${table}`}>{meta.label}</div>
              <PokerTable
                heroPos={spot.heroPos}
                villainPos={spot.villainPos}
                heroCards={spot.heroHand}
                heroCardsExact={spot.heroCardsExact}
                villainCardsExact={spot.villainCardsExact}
                stackBb={spot.stackBb}
                remainBb={remainForSpot(spot)}
                potBb={potForSpot(spot)}
                context={contextLabel(spot)}
                board={spot.board}
                bets={committedBets(spot)}
                rngRoll={rngOn ? rngRoll : null}
                showdown={Boolean(grade)}
                foldedPositions={actionHistory(spot)
                  .filter((line) => line.endsWith(" Fold"))
                  .map((line) => line.replace(/ Fold$/, ""))}
              />
              {!grade && (
                <div className="action-dock two-row">
                  <div className="dock-row">
                    {rows.passive.map((a) => (
                      <button key={a} className={actionClass(a)} onClick={() => act(a)}>
                        {actionLabel(a, remainForSpot(spot))}
                      </button>
                    ))}
                  </div>
                  <div className="dock-row">
                    {rows.aggressive.map((a) => (
                      <button key={a} className={actionClass(a)} onClick={() => act(a)}>
                        {actionLabel(a, remainForSpot(spot))}
                      </button>
                    ))}
                  </div>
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
                    GTO {Object.entries(benchmark.rawFreqs ?? benchmark.freqs).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                    {Object.keys(benchmark.mda?.pct ?? {}).length > 0 && (
                      <div className="tiny">
                        Human pool {Object.entries(benchmark.mda.pct).filter(([k]) => !k.includes("raise_")).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                        {benchmark.mda.n ? ` · n=${benchmark.mda.n.toLocaleString()}` : ""}
                      </div>
                    )}
                    {benchmark.poolNote ? <div className="tiny">{benchmark.poolNote}</div> : null}
                    {benchmark.rangeLevel ? <div className="tiny">Range-level baseline, not a per-hand solver mix.</div> : null}
                  </div>
                </div>
              )}
              {grade && (
                <div
                  className="card stack grade-card"
                  style={{ textAlign: "center" }}
                  onClick={() => {
                    if (autoNext && !holdHand) nextHand();
                  }}
                >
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
                  <ExploitFeedback
                    poolNote={benchmark?.poolNote}
                    poolPct={benchmark?.mda?.pct}
                    poolN={benchmark?.mda?.n}
                    gtoLine={Object.entries(benchmark?.rawFreqs ?? benchmark?.freqs ?? {})
                      .filter(([, v]) => Number(v) > 0)
                      .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                      .join(" · ")}
                  />
                  <button className="chip" onClick={(e) => { e.stopPropagation(); setShowRaw((v) => !v); }}>
                    {showRaw ? "Showing raw GTO" : "Peek raw GTO"}
                  </button>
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
                  <div className="why">{grade.why}</div>
                  {autoNext && !holdHand ? <p className="tiny">Next hand in a moment. Tap the card to continue now.</p> : null}
                  <div className="row grade-actions" style={{ justifyContent: "center" }}>
                    <button className="btn" onClick={(e) => { e.stopPropagation(); loadSpot(spot, true); }}>
                      Repeat Hand
                    </button>
                    <button className="btn primary" onClick={(e) => { e.stopPropagation(); nextHand(); }}>
                      Next Hand
                    </button>
                    <button className="btn" onClick={(e) => { e.stopPropagation(); setHoldHand(true); }}>
                      {holdHand ? "Paused on this hand" : "Pause on this hand"}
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
              {spot?.nodeId ? (
                <p className="tiny">
                  {benchmark?.source ?? "GTO Wizard 1,755-flop report"} · {spot.texture} · {benchmark?.bucket}
                  {benchmark?.rangeLevel ? " · range-level baseline, not a per-hand solver mix" : ""}
                </p>
              ) : (
                <HandMatrix cells={matrix} heroHand={spot?.heroHand} />
              )}
              {benchmark && (
                <div className="why">
                  GTO {Object.entries(benchmark.rawFreqs ?? benchmark.freqs).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                  {Object.keys(benchmark.mda.pct ?? {}).length > 0 && (
                    <div className="tiny">
                      Human pool {Object.entries(benchmark.mda.pct).filter(([k]) => !k.includes("raise_")).map(([k, v]) => `${k} ${Number(v).toFixed(1)}%`).join(" · ")}
                      {benchmark.mda.n ? ` · n=${benchmark.mda.n.toLocaleString()}` : ""}
                    </div>
                  )}
                  {benchmark.poolNote ? <div className="tiny">{benchmark.poolNote}</div> : null}
                </div>
              )}
              {!spot?.nodeId && (
                <Link className="tiny" href="/spots">
                  Open full study matrix
                </Link>
              )}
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
      </>
      )}
    </div>
  );
}
