"use client";

import { useEffect, useState } from "react";

export type StudyLocks = {
  bbFoldVsBtn: number;
  foldTo3bet: number;
  ipCbet: number;
  foldToTurnBarrel: number;
};

type Baselines = {
  pool: StudyLocks & {
    nBbFold: number;
    nFoldTo3bet: number;
    nIpCbet: number;
    nTurnBarrel: number;
    checkRaise: number | null;
  };
  gto: {
    bbFoldVsBtn: number | null;
    foldTo3bet: number | null;
    ipCbet: number | null;
    ipCbet3bp: number | null;
    foldToTurnBarrel: number | null;
  };
};

type Preset = { name: string; locks: StudyLocks };

const STORAGE = "study-node-presets";

function loadPresets(): Preset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE);
    const parsed = raw ? (JSON.parse(raw) as Preset[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function NodeLockPanel({
  locks,
  baselines,
  adjusted,
  rangeDelta,
  flips,
  nodePoolNote,
  onChange,
  onResetGto,
  onResetPool,
}: {
  locks: StudyLocks;
  baselines: Baselines | null;
  adjusted: boolean;
  rangeDelta: string;
  flips: string[];
  nodePoolNote?: string;
  onChange: (next: StudyLocks) => void;
  onResetGto: () => void;
  onResetPool: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [presets, setPresets] = useState<Preset[]>([]);

  useEffect(() => {
    setPresets(loadPresets());
  }, []);

  function savePreset() {
    const label = name.trim();
    if (!label) return;
    const next = [...presets.filter((p) => p.name !== label), { name: label, locks }];
    setPresets(next);
    window.localStorage.setItem(STORAGE, JSON.stringify(next));
    setName("");
  }

  const rows: Array<{ key: keyof StudyLocks; label: string; pool: string; gto: string }> = [
    {
      key: "bbFoldVsBtn",
      label: "Villain Fold to Open / Steal %",
      pool: baselines ? `2026 pool BB fold vs BTN ${baselines.pool.bbFoldVsBtn.toFixed(1)}% · n=${baselines.pool.nBbFold.toLocaleString()}` : "",
      gto: baselines?.gto.bbFoldVsBtn != null ? `GTO ${baselines.gto.bbFoldVsBtn.toFixed(1)}%` : "No verified GTO at this depth",
    },
    {
      key: "foldTo3bet",
      label: "Villain Fold to 3-Bet %",
      pool: baselines ? `2026 pool CO fold vs BTN 3-bet ${baselines.pool.foldTo3bet.toFixed(1)}% · n=${baselines.pool.nFoldTo3bet.toLocaleString()}` : "",
      gto: baselines?.gto.foldTo3bet != null ? `GTO ${baselines.gto.foldTo3bet.toFixed(1)}%` : "No verified GTO at this depth",
    },
    {
      key: "ipCbet",
      label: "Villain Flop C-Bet %",
      pool: baselines ? `2026 pool SRP IP c-bet ${baselines.pool.ipCbet.toFixed(1)}% · n=${baselines.pool.nIpCbet.toLocaleString()}` : "",
      gto:
        baselines?.gto.ipCbet != null
          ? `GTO SRP ${baselines.gto.ipCbet.toFixed(1)}% · 3-bet pot ${baselines.gto.ipCbet3bp?.toFixed(1)}%`
          : "No verified GTO flop c-bet outside 30bb ChipEV",
    },
    {
      key: "foldToTurnBarrel",
      label: "Villain Fold to Check-Raise / Turn Barrel %",
      pool: baselines
        ? `2026 pool fold to turn barrel ${baselines.pool.foldToTurnBarrel.toFixed(1)}% · n=${baselines.pool.nTurnBarrel.toLocaleString()}${
            baselines.pool.checkRaise != null ? ` · OOP check-raise ${baselines.pool.checkRaise.toFixed(1)}%` : ""
          }`
        : "",
      gto: "No verified GTO turn-barrel fold saved",
    },
  ];

  return (
    <div className="card node-lock">
      <button className="node-lock-toggle" onClick={() => setOpen((v) => !v)}>
        Node-Lock / Villain Tendency
        <span className="tiny">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="stack">
          <p className="tiny">
            Sliders start on the verified 2026 10.3M-hand Online Pool. Moving a slider is an Interactive Exploit Adjustment, not a fresh CFR solve.
          </p>
          {nodePoolNote ? <p className="tiny">{nodePoolNote}</p> : null}
          {adjusted && <p className="adjust-banner">Interactive Exploit Adjustment{rangeDelta ? ` · ${rangeDelta}` : ""}</p>}
          {rows.map((row) => (
            <label key={row.key} className="slider-row">
              <span>
                {row.label} <strong>{locks[row.key].toFixed(1)}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={0.1}
                value={locks[row.key]}
                onChange={(e) => onChange({ ...locks, [row.key]: Number(e.target.value) })}
              />
              <span className="tiny">{row.pool}</span>
              <span className="tiny">{row.gto}</span>
            </label>
          ))}
          <div className="row">
            <button className="btn" onClick={onResetGto}>
              Reset to GTO
            </button>
            <button className="btn" onClick={onResetPool}>
              Reset to 2026 Pool
            </button>
          </div>
          {flips.length > 0 && (
            <div>
              <p className="tiny">Hands that flip</p>
              {flips.map((line) => (
                <p key={line} className="flip-list">
                  {line}
                </p>
              ))}
            </div>
          )}
          <div className="row">
            <input type="text" value={name} placeholder="Preset name" onChange={(e) => setName(e.target.value)} />
            <button className="btn" onClick={savePreset}>
              Save preset
            </button>
          </div>
          <div className="row">
            {presets.map((preset) => (
              <button key={preset.name} className="chip" onClick={() => onChange(preset.locks)}>
                {preset.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
