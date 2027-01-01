"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DrillSettingsModal } from "@/components/DrillSettingsModal";
import { ExploitFeedback } from "@/components/ExploitFeedback";
import { FullHandTrainer } from "@/components/FullHandTrainer";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { PokerTable } from "@/components/PokerTable";
import { api } from "@/lib/client";
import {
  autoDelayMs,
  readAutoNewHand,
  readGameMode,
  writeAutoNewHand,
  writeGameMode,
  type AutoNewHand,
  type GameMode,
} from "@/lib/drillSettings";
import { availableActions } from "@/lib/poker/hands";
import { actionLabel, postflopNode } from "@/lib/poker/postflop";
import { multistreetNode } from "@/lib/poker/multistreet";
import { rollHundred } from "@/lib/poker/rng";
import type { StudyTexture } from "@/lib/poker/studyTree";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";
import { isLiveTable, isTableKind, tableMeta, type TableKind } from "@/lib/poker/table";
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
  if (action.startsWith("bet_") || action.startsWith("raise_") || action === "raise" || action === "3bet" || action === "4bet" || action === "shove" || action === "cbet" || action === "iso") {
    return "act-raise";
  }
  if (action === "fold") return "act-fold";
  return "act-call";
}

function gradeLabel(grade: Grade) {
  if (grade.correct && grade.evLossBb <= 0) return "BEST MOVE";
  if (grade.correct) return "CORRECT";
  if (grade.evLossBb < 0.35) return "INACCURACY";
  return "BLUNDER";
}

function scorePct(grade: Grade) {
  return Math.max(0, Math.round(100 - grade.evLossBb * 40));
}

function matchesAction(spot: SpotSpec, action: string) {
  if (!action || action === "any" || action === "from_start") return true;
  if (action === "rfi") return spot.spotType === "rfi" || spot.spotType === "sb_bb";
  if (action === "vs_open") return spot.spotType === "facing_rfi";
  if (action === "vs_3bet") return spot.spotType === "facing_3bet";
  if (action === "vs_4bet") return spot.heroPrior === "3bet" || spot.spotType === "facing_3bet";
  if (action === "vs_5bet") return spot.heroPrior === "4bet" || spot.spotType === "facing_3bet";
  if (action === "vs_raise_call" || action === "vs_squeeze") return spot.spotType === "facing_3bet" || spot.heroPrior === "call";
  if (action === "vs_limp") return spot.heroPrior === "limp" || spot.spotType === "bb_iso" || spot.line === "limp";
  if (action === "vs_iso") return spot.spotType === "bb_iso";
  return true;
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
  const [stackBb, setStackBb] = useState(30);
  const [prune, setPrune] = useState(true);
  const [session, setSession] = useState<SessionStats | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [rngOn, setRngOn] = useState(false);
  const [rngRoll, setRngRoll] = useState<number | null>(null);
  const [gameMode, setGameMode] = useState<GameMode>("spot");
  const [autoNewHand, setAutoNewHand] = useState<AutoNewHand>("off");
  const [fullSection, setFullSection] = useState<string | null>(null);
  const [fullSpot, setFullSpot] = useState<string | null>(null);
  const [fromPreflop, setFromPreflop] = useState(false);
  const [replayRank, setReplayRank] = useState<number | null>(null);
  const [actionFilter, setActionFilter] = useState("any");
  const [handSeq, setHandSeq] = useState(0);
  const [dealError, setDealError] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobilePane, setMobilePane] = useState<"table" | "stats" | "range" | "history">("table");
  const [ready, setReady] = useState(false);
  const drillSpot = useRef<SpotSpec | null>(null);
  const drillTexture = useRef<StudyTexture | "all">("all");
  const queueRef = useRef<SpotSpec[]>([]);
  const spotRef = useRef<SpotSpec | null>(null);
  const advancing = useRef(false);
  const nextHandRef = useRef<() => void>(() => undefined);
  const handSeqRef = useRef(0);

  const meta = tableMeta(table);
  const view = meta.view;
  const benchIcm = icm === "final_table" || icm === "uneven_ft" ? "final_table" : icm === "bubble" ? "bubble" : "chip_ev";
  const availableStacks = stacksForIcm(benchIcm).length ? stacksForIcm(benchIcm) : [...VERIFIED_STACKS];
  const snappedStack = nearestVerifiedStack(stackBb, availableStacks);
  const playFull = gameMode === "full" || gameMode === "street";

  queueRef.current = queue;
  spotRef.current = spot;

  async function loadSession() {
    const d = await api<{ session: SessionStats }>("/api/dashboard");
    setSession(d.session);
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
    setRngRoll(rngOn ? rollHundred() : null);
    setDealError("");
    handSeqRef.current += 1;
    setHandSeq(handSeqRef.current);
    const d = await api<{ matrix: MatrixCell[]; benchmark: Benchmark | null }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({ spot: dealt, view, pruneBelow3: prune }),
    });
    setMatrix(d.matrix);
    setBenchmark(d.benchmark);
  }

  async function loadQueue(nextStack = snappedStack) {
    const d = await api<{ queue: SpotSpec[] }>(`/api/drills?format=${meta.format}&icm=${icm}&stack=${nextStack}&table=${table}`);
    const filtered = d.queue.filter((row) => matchesAction(row, actionFilter));
    const nextQueue = filtered.length ? filtered : d.queue;
    setQueue(nextQueue);
    queueRef.current = nextQueue;
    if (drillSpot.current) {
      await loadSpot(drillSpot.current);
      drillSpot.current = null;
      return;
    }
    const first = nextQueue[0];
    if (first) await loadSpot(first);
    else setDealError("No drill spots are available for this stack.");
  }

  useEffect(() => {
    const stored = window.localStorage.getItem("jesse-prune");
    if (stored === "0") setPrune(false);
    if (window.localStorage.getItem("drill-rng") === "1") setRngOn(true);
    const storedTable = window.localStorage.getItem("drill-table");
    if (isTableKind(storedTable)) setTable(storedTable);
    setAutoNewHand(readAutoNewHand());
    setGameMode(readGameMode());
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "full") setGameMode("full");
    if (params.get("mode") === "street") setGameMode("street");
    if (params.get("mode") === "spot") setGameMode("spot");
    if (params.get("section")) setFullSection(params.get("section"));
    if (params.get("spot")) setFullSpot(params.get("spot"));
    if (params.get("from") === "preflop") setFromPreflop(true);
    if (params.get("action")) setActionFilter(params.get("action") || "any");
    if (params.get("replay")) {
      setGameMode("full");
      setReplayRank(Number(params.get("replay")));
    }
    if (params.get("drill") === "1" || params.get("hero") || params.get("type")) {
      if (params.get("mode") !== "full" && params.get("mode") !== "street") setGameMode("spot");
      const stack = Number(params.get("stack"));
      if (Number.isFinite(stack) && stack > 0) setStackBb(stack);
      const stage = params.get("icm");
      if (stage === "chip_ev" || stage === "final_table" || stage === "bubble") setIcm(stage);
      const nextTable = params.get("table");
      if (isTableKind(nextTable)) {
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
      if (params.get("drill") === "1" || params.get("type") || params.get("nodeId")) {
        drillSpot.current = {
          spotType: nodeId ? (spotType === "vs_cbet" ? "vs_cbet" : "cbet") : spotType,
          heroPos: hero,
          villainPos: villain,
          heroHand: "AJo",
          stackBb: Number.isFinite(stack) && stack > 0 ? stack : 30,
          format: isLiveTable((nextTable as TableKind) || "online_pool") ? "live" : "online",
          icmStage: stage === "final_table" || stage === "bubble" ? stage : "chip_ev",
          nodeId,
          street: (params.get("street") as SpotSpec["street"]) || (nodeId ? "flop" : "preflop"),
          opener,
          line: line as "3bp" | "srp" | "limp" | undefined,
          heroPrior,
        };
      }
    }
    const onSettings = () => {
      setAutoNewHand(readAutoNewHand());
      setGameMode(readGameMode());
    };
    window.addEventListener("drill-settings", onSettings);
    setReady(true);
    return () => window.removeEventListener("drill-settings", onSettings);
  }, []);

  useEffect(() => {
    if (!ready || playFull) return;
    loadQueue().catch((error) => setDealError(error instanceof Error ? error.message : "Could not load the drill"));
    loadSession().catch(() => undefined);
    const fn = () => {
      loadQueue().catch((error) => setDealError(error instanceof Error ? error.message : "Could not load the drill"));
      loadSession().catch(() => undefined);
    };
    window.addEventListener("player-changed", fn);
    return () => window.removeEventListener("player-changed", fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, icm, snappedStack, table, playFull, actionFilter]);

  useEffect(() => {
    if (!ready || !spot || playFull || grade) return;
    loadSpot(spot, true).catch((error) => setDealError(error instanceof Error ? error.message : "Could not refresh this hand"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, prune, rngOn]);

  const actions = useMemo(() => (spot ? availableActions(spot.spotType, spot.nodeId) : []), [spot]);
  const showSpoilers = Boolean(grade) || revealed;
  const freqs = benchmark ? (prune ? benchmark.prunedFreqs ?? benchmark.freqs : benchmark.rawFreqs ?? benchmark.freqs) : {};

  async function act(heroAction: string) {
    if (!spot || grade) return;
    try {
      const d = await api<{ grade: Grade }>("/api/drills", {
        method: "POST",
        body: JSON.stringify({ spot, heroAction, view, table, rngRoll: rngOn ? rngRoll : null }),
      });
      setGrade(d.grade);
      setHistory((h) => [`${spot.heroHand} ${heroAction} · ${d.grade.evLossBb.toFixed(2)}bb`, ...h].slice(0, 8));
      loadSession().catch(() => undefined);
    } catch (error) {
      setDealError(error instanceof Error ? error.message : "Could not grade this action");
    }
  }

  async function nextHand() {
    if (advancing.current) return;
    advancing.current = true;
    setCountdown(0);
    try {
      let pool = queueRef.current;
      if (!pool.length) {
        const d = await api<{ queue: SpotSpec[] }>(`/api/drills?format=${meta.format}&icm=${icm}&stack=${snappedStack}&table=${table}`);
        pool = d.queue;
        setQueue(pool);
        queueRef.current = pool;
      }
      const current = spotRef.current;
      const ordered = [...pool].sort(() => Math.random() - 0.5);
      let lastError = "";
      for (const candidate of ordered) {
        try {
          await loadSpot({ ...candidate, format: meta.format, icmStage: icm });
          return;
        } catch (error) {
          lastError = error instanceof Error ? error.message : "deal failed";
        }
      }
      if (current) {
        await loadSpot({ ...current, heroCardsExact: undefined, villainCardsExact: undefined, board: current.nodeId ? current.board : undefined });
        return;
      }
      setDealError(lastError || "Could not deal the next hand");
    } catch (error) {
      setDealError(error instanceof Error ? error.message : "Could not deal the next hand");
    } finally {
      advancing.current = false;
    }
  }
  nextHandRef.current = () => {
    void nextHand();
  };

  useEffect(() => {
    if (autoNewHand === "off" || !grade || playFull) return;
    const delay = autoDelayMs(autoNewHand);
    const started = Date.now();
    setCountdown(autoNewHand === "3s" ? 3 : 0);
    const tick = window.setInterval(() => {
      if (autoNewHand !== "3s") return;
      setCountdown(Math.max(0, 3 - (Date.now() - started) / 1000));
    }, 100);
    const timer = window.setTimeout(() => nextHandRef.current(), delay);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
    };
  }, [autoNewHand, grade, playFull, handSeq]);

  function repeatHand() {
    if (!spot || advancing.current) return;
    advancing.current = true;
    loadSpot(spot, true)
      .catch((error) => setDealError(error instanceof Error ? error.message : "Could not repeat this hand"))
      .finally(() => {
        advancing.current = false;
      });
  }

  function setAuto(next: AutoNewHand) {
    setAutoNewHand(next);
    writeAutoNewHand(next);
  }

  function setMode(next: GameMode) {
    setGameMode(next);
    writeGameMode(next);
    setReplayRank(null);
  }

  const bets = spot ? committedBets(spot) : [];
  const heroBet = spot ? bets.find((b) => b.pos === spot.heroPos)?.amount ?? 0 : 0;
  const villainBet = spot ? bets.find((b) => b.pos === spot.villainPos)?.amount ?? 0 : 0;
  const facingBet = Boolean(
    spot &&
      (spot.spotType === "facing_rfi" ||
        spot.spotType === "facing_3bet" ||
        spot.spotType === "vs_cbet" ||
        spot.nodeId),
  );
  const toCall = facingBet ? Math.max(0, villainBet - heroBet) : 0;
  const verdict = grade ? gradeLabel(grade) : "";
  const ring = grade ? scorePct(grade) : 0;
  const ringColor = !grade ? "#86efac" : grade.correct ? "#86efac" : grade.evLossBb < 0.35 ? "#f5c542" : "#ef4444";

  return (
    <div className="trainer" data-hand-seq={handSeq} data-hole={spot?.heroCardsExact?.join(" ") ?? ""}>
      <div className="trainer-bar">
        <button className="btn" onClick={() => router.push("/")}>
          Practice
        </button>
        <div className="seg compact" data-testid="auto-new-hand">
          {(
            [
              ["off", "Off"],
              ["3s", "3s"],
              ["instant", "Instant"],
            ] as Array<[AutoNewHand, string]>
          ).map(([id, label]) => (
            <button key={id} className={autoNewHand === id ? "active" : ""} onClick={() => setAuto(id)}>
              {label}
            </button>
          ))}
        </div>
        <button className="btn" onClick={() => setSettingsOpen(true)}>
          All Settings
        </button>
        {!grade && !revealed && !playFull && (
          <button className="btn" onClick={() => setRevealed(true)}>
            Hint
          </button>
        )}
      </div>

      {playFull ? (
        <FullHandTrainer
          replayRank={replayRank}
          prune={prune}
          rngOn={rngOn}
          autoNewHand={autoNewHand}
          section={fullSection}
          initialSpot={fullSpot}
          fromPreflop={fromPreflop}
          streetOnly={gameMode === "street"}
          table={table}
        />
      ) : (
        <>
          <div className="timeline">
            {spot &&
              actionHistory(spot).map((line, i) => (
                <span key={`${line}-${i}`} className={line.endsWith("Take action") ? "take" : ""}>
                  {line}
                </span>
              ))}
          </div>
          {dealError ? <div className="banner">{dealError}</div> : null}

          <div className={`trainer-grid ${leftOpen ? "" : "left-closed"} ${rightOpen ? "" : "right-closed"}`}>
            <aside className={`trainer-left ${mobilePane === "stats" ? "mobile-show" : ""}`}>
              <button className="pane-toggle" onClick={() => setLeftOpen((v) => !v)}>
                Controls
              </button>
              <div className="stat-row">
                <div>
                  <div className="tiny">Hands</div>
                  <strong>{session?.hands ?? 0}</strong>
                </div>
                <div>
                  <div className="tiny">Score</div>
                  <strong>{session?.score ?? 0}%</strong>
                </div>
              </div>
              <p className="tiny">Hand {handSeq}</p>
              <div className="seg wrap">
                {(["chip_ev", "bubble", "final_table"] as IcmStage[]).map((stage) => (
                  <button key={stage} className={icm === stage ? "active" : ""} onClick={() => setIcm(stage)}>
                    {stage === "chip_ev" ? "ChipEV" : stage === "bubble" ? "Bubble" : "FT"}
                  </button>
                ))}
              </div>
              <div className="seg wrap">
                {availableStacks.map((depth) => (
                  <button key={depth} className={snappedStack === depth ? "active" : ""} onClick={() => setStackBb(depth)}>
                    {depth}
                  </button>
                ))}
              </div>
              <div className="seg wrap">
                <button className="active" onClick={() => setMode("spot")}>
                  Spot
                </button>
                <button onClick={() => setMode("street")}>
                  Street
                </button>
                <button onClick={() => setMode("full")}>
                  Full hand
                </button>
              </div>
            </aside>

            <section className="trainer-stage">
              {spot && (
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
                  bets={bets}
                  toCallBb={toCall}
                  rngRoll={rngOn ? rngRoll : null}
                  showdown={Boolean(grade)}
                  foldedPositions={actionHistory(spot)
                    .filter((line) => line.endsWith(" Fold"))
                    .map((line) => line.replace(/ Fold$/, ""))}
                />
              )}

              {!grade && spot && (
                <div className="action-dock trainer-dock">
                  {actions.map((a) => (
                    <button key={a} type="button" className={actionClass(a)} onClick={() => void act(a)}>
                      {actionLabel(a, remainForSpot(spot))}
                    </button>
                  ))}
                </div>
              )}

              {revealed && !grade && benchmark && (
                <p className="tiny reveal-line">
                  {Object.entries(freqs)
                    .filter(([, v]) => Number(v) > 0)
                    .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                    .join(" · ")}
                </p>
              )}

              {grade && spot && (
                <div className="feedback-card">
                  <div className="score-ring" style={{ ["--score" as string]: `${Math.max(8, ring)}%`, ["--ring" as string]: ringColor }}>
                    <div className="score-ring-inner">
                      <strong>{ring}%</strong>
                    </div>
                  </div>
                  <div>
                    <div className={`verdict ${grade.correct ? "good" : grade.evLossBb < 0.35 ? "mid" : "bad"}`}>{verdict}</div>
                    <p className="tiny">EV loss {grade.evLossBb.toFixed(2)}bb</p>
                    {rngOn && rngRoll != null ? (
                      <p className="tiny">
                        RNG {rngRoll}
                        {grade.rngAction ? ` → ${grade.rngAction}` : ""}
                      </p>
                    ) : null}
                    <ExploitFeedback
                      poolNote={
                        table === "live_hl"
                          ? "Live High-Limit Crushers: labeled heuristic, no separate MDA sample. Continues are tighter than Live Low-Mid."
                          : benchmark?.poolNote
                      }
                      poolPct={isLiveTable(table) ? undefined : benchmark?.mda?.pct}
                      poolN={isLiveTable(table) ? null : benchmark?.mda?.n}
                      liveHabit={
                        table === "live_hl"
                          ? "High-limit live heuristic: fewer thin continues, more selective 3-bets. Not an MDA count."
                          : undefined
                      }
                      gtoLine={Object.entries(benchmark?.rawFreqs ?? benchmark?.freqs ?? {})
                        .filter(([, v]) => Number(v) > 0)
                        .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                        .join(" · ")}
                    />
                    <div className="street-tabs">
                      {["PREFLOP", "FLOP", "TURN", "RIVER"].map((street) => (
                        <span key={street} className={(spot.street ?? "preflop").toUpperCase() === street ? "active" : ""}>
                          {street}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="feedback-actions">
                    <button type="button" className="btn" onClick={repeatHand}>
                      ↻ REPEAT HAND
                    </button>
                    <button
                      type="button"
                      className="btn start-btn next-hand"
                      data-testid="next-hand"
                      onClick={() => void nextHand()}
                      style={autoNewHand === "3s" ? { ["--fill" as string]: `${Math.min(100, ((3 - countdown) / 3) * 100)}%` } : undefined}
                    >
                      ▶▶ NEXT HAND{autoNewHand === "3s" ? ` · ${countdown.toFixed(1)}s` : ""}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <aside className={`trainer-right ${mobilePane === "range" || mobilePane === "history" ? "mobile-show" : ""}`}>
              <button className="pane-toggle" onClick={() => setRightOpen((v) => !v)}>
                Info
              </button>
              {mobilePane !== "history" && (
                <>
                  <div className="seg">
                    <button className="active">Strategy</button>
                    <button>Range</button>
                  </div>
                  {showSpoilers ? (
                    spot?.nodeId ? (
                      <p className="tiny">
                        {benchmark?.source ?? "Verified range"} · {spot.texture}
                        {benchmark?.rangeLevel ? " · range-level baseline" : ""}
                      </p>
                    ) : (
                      <HandMatrix cells={matrix} heroHand={spot?.heroHand} />
                    )
                  ) : (
                    <p className="tiny">Strategy stays hidden until you act or tap Hint.</p>
                  )}
                </>
              )}
              {(mobilePane === "history" || mobilePane === "table" || mobilePane === "range") && (
                <>
                  <h3>History</h3>
                  {history.length === 0 && <p className="tiny">No hands yet.</p>}
                  {history.map((line) => (
                    <div key={line} className="tiny">
                      {line}
                    </div>
                  ))}
                </>
              )}
            </aside>
          </div>

          <div className="mobile-tabs">
            {(
              [
                ["table", "Table"],
                ["stats", "Stats"],
                ["range", "Range"],
                ["history", "History"],
              ] as Array<[typeof mobilePane, string]>
            ).map(([id, label]) => (
              <button key={id} className={mobilePane === id ? "active" : ""} onClick={() => setMobilePane(id)}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      <DrillSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        autoNewHand={autoNewHand}
        onAutoNewHand={setAuto}
        gameMode={gameMode}
        onGameMode={setMode}
        rngOn={rngOn}
        onRngOn={(value) => {
          setRngOn(value);
          window.localStorage.setItem("drill-rng", value ? "1" : "0");
        }}
        prune={prune}
        onPrune={(value) => {
          setPrune(value);
          window.localStorage.setItem("jesse-prune", value ? "1" : "0");
          window.dispatchEvent(new Event("prune-changed"));
        }}
      />
    </div>
  );
}
