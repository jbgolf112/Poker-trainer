"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DrillSettingsModal } from "@/components/DrillSettingsModal";
import { MULTISTREET_SPOTS } from "@/lib/poker/multistreet";
import { TOURNAMENT_MISTAKES } from "@/lib/poker/tournamentMistakes";
import { TABLE_KINDS, isTableKind, type TableKind } from "@/lib/poker/table";
import {
  readAutoNewHand,
  readGameMode,
  writeAutoNewHand,
  writeGameMode,
  type AutoNewHand,
  type GameMode,
} from "@/lib/drillSettings";

const SEATS = [
  { pos: "HJ", x: 22, y: 28 },
  { pos: "CO", x: 50, y: 16 },
  { pos: "BTN", x: 78, y: 28 },
  { pos: "SB", x: 78, y: 68 },
  { pos: "BB", x: 50, y: 82 },
  { pos: "UTG", x: 22, y: 68 },
  { pos: "UTG1", x: 10, y: 48 },
  { pos: "LJ", x: 90, y: 48 },
];

const ACTIONS = [
  ["any", "Any"],
  ["rfi", "RFI"],
  ["vs_open", "vs Open"],
  ["vs_3bet", "vs 3bet"],
  ["vs_4bet", "vs 4bet"],
  ["vs_5bet", "vs 5bet"],
  ["vs_raise_call", "vs Raise-Call"],
  ["vs_squeeze", "vs Squeeze"],
  ["vs_limp", "vs Limp"],
  ["vs_iso", "vs Iso"],
  ["from_start", "From start"],
] as const;

type StartSpot = "preflop" | "flop" | "custom";
type Side = "mine" | "live" | "crushers";

export default function HomePage() {
  const router = useRouter();
  const [table, setTable] = useState<TableKind>("gto");
  const [start, setStart] = useState<StartSpot>("preflop");
  const [action, setAction] = useState<(typeof ACTIONS)[number][0]>("any");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [side, setSide] = useState<Side>("mine");
  const [drawer, setDrawer] = useState(false);
  const [autoNewHand, setAutoNewHand] = useState<AutoNewHand>("off");
  const [gameMode, setGameMode] = useState<GameMode>("spot");
  const [rngOn, setRngOn] = useState(false);
  const [prune, setPrune] = useState(true);
  const [stack, setStack] = useState("30");
  const [position, setPosition] = useState("BTN");

  useEffect(() => {
    setAutoNewHand(readAutoNewHand());
    setGameMode(readGameMode());
    setRngOn(window.localStorage.getItem("drill-rng") === "1");
    setPrune(window.localStorage.getItem("jesse-prune") !== "0");
    const stored = window.localStorage.getItem("drill-table");
    if (isTableKind(stored)) setTable(stored);
  }, []);

  const trainHref = useMemo(() => {
    const params = new URLSearchParams({
      drill: "1",
      table,
      icm: "chip_ev",
      stack: start === "custom" ? stack : start === "flop" ? "35" : "30",
      start,
      action,
      mode: start === "flop" || action === "from_start" || gameMode === "full" ? "full" : gameMode === "street" ? "street" : "spot",
    });
    if (start === "flop") {
      params.set("spot", "sb_vs_btn_35bb_3bp");
      params.set("from", "flop");
      params.set("section", "3bp");
    }
    if (action === "from_start") {
      params.set("spot", "sb_vs_btn_35bb_3bp");
      params.set("from", "preflop");
      params.set("section", "3bp");
    }
    if (start === "custom") {
      params.set("hero", position);
      params.set("type", action === "vs_3bet" ? "facing_3bet" : action === "vs_open" ? "facing_rfi" : "rfi");
    }
    if (action === "rfi") params.set("type", "rfi");
    if (action === "vs_open") params.set("type", "facing_rfi");
    if (action === "vs_3bet" || action === "vs_4bet" || action === "vs_squeeze" || action === "vs_raise_call") params.set("type", "facing_3bet");
    if (action === "vs_limp") params.set("type", "facing_rfi");
    if (action === "vs_iso") params.set("type", "bb_iso");
    return `/drills?${params.toString()}`;
  }, [table, start, action, gameMode, stack, position]);

  function chooseTable(next: TableKind) {
    setTable(next);
    window.localStorage.setItem("drill-table", next);
  }

  function startTraining() {
    router.push(trainHref);
  }

  return (
    <div className="practice-hub">
      <button className="drawer-toggle" onClick={() => setDrawer((v) => !v)}>
        Drills
      </button>
      <aside className={`practice-side ${drawer ? "open" : ""}`}>
        <button className={side === "mine" ? "active" : ""} onClick={() => setSide("mine")}>
          My Drills
        </button>
        <button className={side === "live" ? "active" : ""} onClick={() => setSide("live")}>
          Online vs Live
        </button>
        <button className={side === "crushers" ? "active" : ""} onClick={() => setSide("crushers")}>
          High-Limit Crushers
        </button>
        {side === "mine" && (
          <div className="side-list">
            <Link href="/drills?drill=1&stack=30&type=rfi&hero=BTN">BTN open · 30bb</Link>
            <Link href="/drills?mode=full&section=3bp&spot=sb_vs_btn_35bb_3bp&from=preflop">SB vs BTN 3-bet pot</Link>
            <Link href="/drills?mode=full&section=postflop&spot=btn_vs_bb_50bb_srp">BTN vs BB SRP</Link>
            {TOURNAMENT_MISTAKES.slice(0, 4).map((spot) => (
              <Link key={spot.id} href={`/mistakes?spot=${spot.id}`}>
                Mistake #{spot.rank} {spot.heroPos} {spot.hand}
              </Link>
            ))}
          </div>
        )}
        {side === "live" && (
          <div className="side-list">
            <p>Online pool: 10,288,800 hands, 12 rooms. Live Low-Mid is a labeled heuristic, not a separate MDA sample.</p>
            <Link href="/exploits">Open Live vs Online habits</Link>
            <Link href="/drills?drill=1&table=online_pool&stack=30">Train Online 2026 Pool</Link>
            <Link href="/drills?drill=1&table=live_rec&stack=30">Train Live Low-Mid</Link>
          </div>
        )}
        {side === "crushers" && (
          <div className="side-list">
            <p>Live High-Limit Crushers uses the live heuristic with tighter continues. No separate high-limit hand sample is loaded.</p>
            <button
              className="btn start-btn"
              onClick={() => {
                chooseTable("live_hl");
                router.push("/drills?drill=1&table=live_hl&stack=30&icm=chip_ev");
              }}
            >
              Train Crushers
            </button>
          </div>
        )}
      </aside>

      <section className="practice-stage">
        <div className="setup-table" aria-hidden="true">
          <div className="setup-oval" />
          {SEATS.map((seat) => (
            <div key={seat.pos} className="setup-seat" style={{ left: `${seat.x}%`, top: `${seat.y}%` }}>
              {seat.pos}
              {seat.pos === "BTN" ? <span className="setup-dealer">D</span> : null}
            </div>
          ))}
          <div className="setup-backs">
            {Array.from({ length: 5 }).map((_, i) => (
              <span key={i} />
            ))}
          </div>
        </div>

        <div className="setup-controls">
          <p className="setup-kicker">Solutions</p>
          <div className="pill-row">
            {TABLE_KINDS.map((kind) => (
              <button key={kind.id} className={`pill ${table === kind.id ? "active" : ""}`} onClick={() => chooseTable(kind.id)}>
                {kind.label}
              </button>
            ))}
          </div>

          <p className="setup-kicker">Starting spot</p>
          <div className="seg">
            {(
              [
                ["preflop", "Preflop"],
                ["flop", "Flop"],
                ["custom", "Custom"],
              ] as Array<[StartSpot, string]>
            ).map(([id, label]) => (
              <button key={id} className={start === id ? "active" : ""} onClick={() => setStart(id)}>
                {label}
              </button>
            ))}
          </div>

          {start === "custom" && (
            <div className="pill-row">
              <select value={stack} onChange={(e) => setStack(e.target.value)}>
                {["4", "10", "20", "25", "30", "35", "40", "50", "100"].map((value) => (
                  <option key={value}>{value}bb</option>
                ))}
              </select>
              <select value={position} onChange={(e) => setPosition(e.target.value)}>
                {["UTG", "HJ", "CO", "BTN", "SB", "BB"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </div>
          )}

          <p className="setup-kicker">Preflop action</p>
          <div className="action-grid">
            {ACTIONS.map(([id, label]) => (
              <button key={id} className={`pill ${action === id ? "active" : ""}`} onClick={() => setAction(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className="setup-cta">
            <button className="btn" onClick={() => setSettingsOpen(true)}>
              ⚙ ALL SETTINGS
            </button>
            <button className="btn start-btn" onClick={startTraining}>
              ▶ START TRAINING
            </button>
          </div>
          <p className="tiny setup-note">
            {MULTISTREET_SPOTS.length} verified multi-street spots · NLH MTT 4bb–100bb · strategy stays hidden until you act
          </p>
        </div>
      </section>

      <DrillSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onStart={startTraining}
        autoNewHand={autoNewHand}
        onAutoNewHand={(value) => {
          setAutoNewHand(value);
          writeAutoNewHand(value);
        }}
        gameMode={gameMode}
        onGameMode={(value) => {
          setGameMode(value);
          writeGameMode(value);
        }}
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
