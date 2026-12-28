"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { NodeLockPanel, type StudyLocks } from "@/components/NodeLockPanel";
import { api } from "@/lib/client";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";
import {
  STUDY_TEXTURES,
  actionTitle,
  fastFoldHistory,
  laterFoldTargets,
  truncateHistory,
  type StudyTexture,
  type TreeStep,
} from "@/lib/poker/studyTree";
import { TABLE_KINDS, type TableKind } from "@/lib/poker/table";

type StudyAction = {
  id: string;
  label: string;
  freq: number | null;
  rawFreq: number | null;
  color: string;
};

type StudyColumn = {
  key: string;
  seat: string;
  street: "preflop" | "flop" | "turn" | "river";
  label: string;
  lockedAction: string | null;
  current: boolean;
  actions: StudyAction[];
  source: string;
  n: number | null;
  note: string;
};

type StudyPayload = {
  columns: StudyColumn[];
  current: { seat: string; label: string; street: string } | null;
  closed: boolean;
  flopLine: "3bp" | "srp" | null;
  multiStreetId: string | null;
  nodePool: { missing: boolean; note: string; n: number | null; delta: number | null } | null;
  source: string;
  note: string;
  freqs: Record<string, number>;
  matrix: MatrixCell[];
  baselines: {
    pool: StudyLocks & { nBbFold: number; nFoldTo3bet: number; nIpCbet: number; nTurnBarrel: number; checkRaise: number | null };
    gto: { bbFoldVsBtn: number | null; foldTo3bet: number | null; ipCbet: number | null; ipCbet3bp: number | null; foldToTurnBarrel: number | null };
  };
  adjusted: boolean;
  adjustmentLabel: string;
  rangeDelta: string;
  flips: string[];
  drillHref: string | null;
  playable: boolean;
};

const TABLE_LABEL: Record<TableKind, string> = {
  gto: "MTT • ChipEV",
  online_pool: "Online 2026 Pool",
  live_rec: "Live Low-Mid",
  live_hl: "Live High-Limit Crushers",
};

export default function SpotsPage() {
  const router = useRouter();
  const [icm, setIcm] = useState<"chip_ev" | "final_table" | "bubble">("chip_ev");
  const [stackBb, setStackBb] = useState(10);
  const [table, setTable] = useState<TableKind>("gto");
  const [prune, setPrune] = useState(true);
  const [history, setHistory] = useState<TreeStep[]>([]);
  const [texture, setTexture] = useState<StudyTexture>("all");
  const [data, setData] = useState<StudyPayload | null>(null);
  const [picked, setPicked] = useState<MatrixCell | null>(null);
  const [locks, setLocks] = useState<StudyLocks | null>(null);
  const [baselineLocks, setBaselineLocks] = useState<StudyLocks | null>(null);
  const [locksReady, setLocksReady] = useState(false);

  const available = useMemo(() => {
    const stacks = stacksForIcm(icm);
    return stacks.length ? stacks : [...VERIFIED_STACKS];
  }, [icm]);
  const snapped = nearestVerifiedStack(stackBb, available);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("icm") === "final_table" || params.get("icm") === "bubble" || params.get("icm") === "chip_ev") {
      setIcm(params.get("icm") as typeof icm);
    }
    if (params.get("stack")) setStackBb(Number(params.get("stack")));
    if (window.localStorage.getItem("jesse-prune") === "0") setPrune(false);
  }, []);

  useEffect(() => {
    setHistory([]);
    setTexture("all");
    setLocksReady(false);
  }, [icm, snapped, table]);

  useEffect(() => {
    api<StudyPayload>("/api/study", {
      method: "POST",
      body: JSON.stringify({
        stackBb: snapped,
        icm,
        table,
        prune,
        history,
        texture,
        locks: locksReady ? locks : null,
        baselineLocks: locksReady ? baselineLocks : null,
      }),
    })
      .then((payload) => {
        setData(payload);
        setPicked((cur) => (cur ? payload.matrix.find((c) => c.hand === cur.hand) ?? cur : null));
        if (!locksReady) {
          const pool = {
            bbFoldVsBtn: payload.baselines.pool.bbFoldVsBtn,
            foldTo3bet: payload.baselines.pool.foldTo3bet,
            ipCbet: payload.baselines.pool.ipCbet,
            foldToTurnBarrel: payload.baselines.pool.foldToTurnBarrel,
          };
          setLocks(pool);
          setBaselineLocks(pool);
          setLocksReady(true);
        }
      })
      .catch(() => undefined);
  }, [snapped, icm, table, prune, history, texture, locks, baselineLocks, locksReady]);

  function togglePrune(next: boolean) {
    setPrune(next);
    window.localStorage.setItem("jesse-prune", next ? "1" : "0");
    window.dispatchEvent(new Event("prune-changed"));
  }

  function chooseAction(columnIndex: number, action: string) {
    const column = data?.columns[columnIndex];
    if (!column) return;
    const kept = truncateHistory(history, columnIndex);
    setHistory([...kept, { seat: column.seat, action, street: column.street }]);
  }

  function resetGto() {
    if (!data) return;
    const next: StudyLocks = {
      bbFoldVsBtn: data.baselines.gto.bbFoldVsBtn ?? data.baselines.pool.bbFoldVsBtn,
      foldTo3bet: data.baselines.gto.foldTo3bet ?? data.baselines.pool.foldTo3bet,
      ipCbet: data.baselines.gto.ipCbet ?? data.baselines.pool.ipCbet,
      foldToTurnBarrel: data.baselines.pool.foldToTurnBarrel,
    };
    setLocks(next);
    setBaselineLocks(next);
  }

  function resetPool() {
    if (!data) return;
    const next: StudyLocks = {
      bbFoldVsBtn: data.baselines.pool.bbFoldVsBtn,
      foldTo3bet: data.baselines.pool.foldTo3bet,
      ipCbet: data.baselines.pool.ipCbet,
      foldToTurnBarrel: data.baselines.pool.foldToTurnBarrel,
    };
    setLocks(next);
    setBaselineLocks(next);
  }

  const foldTargets = laterFoldTargets(history, snapped, icm);
  const current = data?.columns.find((c) => c.current) ?? data?.columns[data.columns.length - 1];

  return (
    <div className="stack study-tree-page">
      <div>
        <p className="tiny">Study · Solution Browser</p>
        <h1 style={{ margin: "4px 0 0", fontSize: 28 }}>Study Tree</h1>
      </div>

      <div className="study-strip">
        <div className="row">
          {available.map((depth) => (
            <button key={depth} className={`chip ${snapped === depth ? "active" : ""}`} onClick={() => setStackBb(depth)}>
              {depth}bb
            </button>
          ))}
        </div>
        <div className="row">
          {(["chip_ev", "final_table", "bubble"] as const).map((stage) => (
            <button key={stage} className={`chip ${icm === stage ? "active" : ""}`} onClick={() => setIcm(stage)}>
              {stage === "chip_ev" ? "ChipEV" : stage === "final_table" ? "FT ICM" : "Bubble ICM"}
            </button>
          ))}
        </div>
        <div className="row">
          {TABLE_KINDS.map((kind) => (
            <button key={kind.id} className={`chip ${table === kind.id ? "active" : ""}`} onClick={() => setTable(kind.id)}>
              {TABLE_LABEL[kind.id]}
            </button>
          ))}
          <label className="row">
            <input type="checkbox" checked={prune} onChange={(e) => togglePrune(e.target.checked)} />
            Prune &lt;3% — Jesse K Rule
          </label>
        </div>
      </div>

      <div className="row study-actions">
        <button className="btn" onClick={() => setHistory(fastFoldHistory(history, snapped, icm))}>
          Fast-Fold
        </button>
        {foldTargets.slice(0, 4).map((seat) => (
          <button key={seat} className="chip" onClick={() => setHistory(fastFoldHistory(history, snapped, icm, seat))}>
            Fast-Fold to {seat}
          </button>
        ))}
        {data?.drillHref && data.playable && (
          <button className="btn drill-cta" onClick={() => router.push(data.drillHref!)}>
            Drill this spot
          </button>
        )}
      </div>

      <div className="tree-scroll" role="list">
        {(data?.columns ?? []).map((column, index) => (
          <div key={column.key} className={`tree-col ${column.current ? "current" : ""} ${column.lockedAction ? "locked" : ""}`} role="listitem">
            <button className="tree-seat" onClick={() => setHistory(truncateHistory(history, index))}>
              <strong>{column.seat}</strong>
              <span className="tiny">{column.street === "preflop" ? column.label : column.street === "flop" ? "Flop" : column.street === "turn" ? "Turn" : "River"}</span>
            </button>
            {column.actions.map((action) => (
              <button
                key={action.id}
                className={`tree-action ${column.lockedAction === action.id ? "picked" : ""}`}
                style={{ borderColor: action.color }}
                onClick={() => chooseAction(index, action.id)}
              >
                <span>{action.label}</span>
                <strong>{action.freq == null ? "—" : `${action.freq.toFixed(1)}%`}</strong>
              </button>
            ))}
            <p className="tiny">
              {column.source}
              {column.n ? ` · n=${column.n.toLocaleString()}` : ""}
            </p>
          </div>
        ))}
      </div>

      {data?.flopLine && !data.multiStreetId && (
        <div className="row">
          {STUDY_TEXTURES.map((item) => (
            <button key={item.id} className={`chip ${texture === item.id ? "active" : ""}`} onClick={() => setTexture(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      )}

      {locks && (
        <NodeLockPanel
          locks={locks}
          baselines={data?.baselines ?? null}
          adjusted={Boolean(data?.adjusted)}
          rangeDelta={data?.rangeDelta ?? ""}
          flips={data?.flips ?? []}
          nodePoolNote={data?.nodePool?.note}
          onChange={(next) => {
            setLocks(next);
          }}
          onResetGto={resetGto}
          onResetPool={resetPool}
        />
      )}

      {data?.adjusted && <p className="adjust-banner">{data.adjustmentLabel}. {data.rangeDelta}</p>}

      <div className="study-layout">
        <div className="card">
          <HandMatrix
            cells={data?.matrix ?? []}
            heroHand={picked?.hand}
            onPick={(hand) => {
              const cell = data?.matrix.find((c) => c.hand === hand) ?? { hand, primary: "fold" };
              setPicked(cell);
            }}
            onHover={(hand) => {
              const cell = data?.matrix.find((c) => c.hand === hand);
              if (cell) setPicked(cell);
            }}
          />
        </div>
        <div className="stack">
          <div className="action-tiles">
            {tileFreqs(data, current)
              .filter(([, v]) => Number(v) > 0)
              .map(([action, pct]) => (
                <div
                  key={action}
                  className="action-tile"
                  style={{
                    background:
                      action === "fold" ? "#2563eb" : action === "shove" || action === "4bet" ? "#7f1d1d" : action === "call" || action === "check" || action === "limp" ? "#16a34a" : "#dc2626",
                  }}
                >
                  <span>{actionTitle(action)}</span>
                  <strong>{Number(pct).toFixed(1)}%</strong>
                </div>
              ))}
          </div>
          <div className="card">
            <h3>{current?.label ?? "Select a node"}</h3>
            <p className="tiny">{data?.source}</p>
            <p className="tiny">{data?.note}</p>
            {data?.nodePool?.delta != null ? <p className="tiny">Pool vs GTO delta {data.nodePool.delta > 0 ? "+" : ""}{data.nodePool.delta.toFixed(1)}</p> : null}
            {data?.closed && <p className="tiny">This line is closed. Tap an earlier column to branch.</p>}
          </div>
        </div>
      </div>

      <div className="study-readout">
        {picked ? (
          <>
            <strong>{picked.hand}</strong>
            <span>Pruned {fmtMix(picked.prunedMix ?? picked.mix) || picked.primary}</span>
            <span>Raw {fmtMix(picked.rawMix ?? picked.mix) || picked.primary}</span>
            <span>
              GTO vs 2026 Pool{" "}
              {picked.gto && picked.exploit && picked.gto !== picked.exploit ? `${picked.gto} → ${picked.exploit}` : "same primary"}
            </span>
            <span>Jesse K &lt;3% {fmtMix(picked.prunedMix ?? picked.mix) || picked.primary}</span>
            {picked.outOfRange ? <span>Out of range · 0% reach</span> : null}
          </>
        ) : (
          <span>Tap or hover a hand for exact frequencies, GTO vs pool delta, and Jesse K pruned mixes.</span>
        )}
      </div>
    </div>
  );
}

function tileFreqs(data: StudyPayload | null, current?: StudyColumn) {
  if (data?.adjusted && data.matrix.length) {
    const totals: Record<string, number> = {};
    let combos = 0;
    for (const cell of data.matrix) {
      const n = cell.hand.length === 2 ? 6 : cell.hand.endsWith("s") ? 4 : 12;
      combos += n;
      for (const [action, freq] of Object.entries(cell.mix ?? {})) totals[action] = (totals[action] ?? 0) + freq * n;
    }
    return Object.entries(totals).map(([action, value]) => [action, (value / (combos || 1)) * 100] as const);
  }
  if (current?.street === "flop" || current?.street === "turn" || current?.street === "river") {
    return current.actions.map((action) => [action.id, action.freq ?? 0] as const);
  }
  return Object.entries(data?.freqs ?? {});
}

function fmtMix(mix?: Record<string, number>) {
  if (!mix) return "";
  return Object.entries(mix)
    .filter(([, v]) => Number(v) > 0)
    .map(([k, v]) => `${k} ${Math.round((Number(v) > 1 ? Number(v) : Number(v) * 100))}%`)
    .join(" · ");
}
