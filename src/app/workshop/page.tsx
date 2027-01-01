"use client";

import { useEffect, useState } from "react";
import { HandMatrix, type MatrixCell } from "@/components/HandMatrix";
import { PruneToggle, StackDepthBar } from "@/components/StackDepthBar";
import { api } from "@/lib/client";
import { nearestVerifiedStack, VERIFIED_STACKS } from "@/lib/poker/stacks";
import type { Archetype, KillList, NodeLockConfig } from "@/lib/poker/engine";

const ARCH: Archetype[] = ["gto", "online_mda", "live_rec", "nit", "station", "icm_blind", "over_3bettor", "fit_or_fold"];
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
let lockTimer: ReturnType<typeof setTimeout> | undefined;

export default function WorkshopPage() {
  const [config, setConfig] = useState<NodeLockConfig | null>(null);
  const [matrix, setMatrix] = useState<MatrixCell[]>([]);
  const [presets, setPresets] = useState<Array<{ id: string; name: string; config: NodeLockConfig }>>([]);
  const [name, setName] = useState("Kertland Live Final Table");
  const [msg, setMsg] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [spotFreqs, setSpotFreqs] = useState<{ raw: Record<string, number>; pruned: Record<string, number>; label: string } | null>(null);

  async function boot() {
    const p = await api<{ presets: Array<{ id: string; name: string; config: NodeLockConfig }> }>("/api/presets");
    setPresets(p.presets);
    let cfg = p.presets.find((x) => x.name.includes("Online $11"))?.config ?? p.presets[0]?.config;
    const raw = sessionStorage.getItem("nodelock");
    if (raw && cfg) {
      sessionStorage.removeItem("nodelock");
      try {
        const send = JSON.parse(raw) as Record<string, number | string>;
        cfg = {
          ...cfg,
          format: "online",
          locks: {
            ...cfg.locks,
            source: "mda",
            foldTo3bet: Number(send.foldTo3bet ?? cfg.locks.foldTo3bet),
            fourBetNonAi: Number(send.fourBet ?? cfg.locks.fourBetNonAi),
            sbLimp: Number(send.sbLimp ?? cfg.locks.sbLimp),
            bbIso: Number(send.bbIso ?? cfg.locks.bbIso),
            ipCbet: Number(send.ipCbet ?? cfg.locks.ipCbet),
            foldToCbet: Number(send.foldToCbet ?? cfg.locks.foldToCbet),
          },
        };
        setMsg(`Applied MDA spot to the locks: fold to 3-bet ${cfg.locks.foldTo3bet.toFixed(1)}%.`);
      } catch {
        setMsg("Could not load MDA spot into lab");
      }
    }
    if (cfg) {
      const next = { ...cfg, pruneBelow3: cfg.pruneBelow3 !== false };
      setConfig(next);
      await recalc(next);
    }
  }

  async function recalc(cfg: NodeLockConfig) {
    const snapped = nearestVerifiedStack(cfg.stackBb, [...VERIFIED_STACKS]);
    const d = await api<{
      matrix: MatrixCell[];
      benchmark: { label: string; rawFreqs: Record<string, number>; prunedFreqs: Record<string, number> } | null;
    }>("/api/strategy", {
      method: "POST",
      body: JSON.stringify({
        spot: {
          spotType: "facing_rfi",
          heroPos: "BB",
          villainPos: "BTN",
          stackBb: snapped,
          format: cfg.format,
          icmStage: cfg.icmStage,
        },
        config: { ...cfg, stackBb: snapped, pruneBelow3: cfg.pruneBelow3 !== false },
        view: "diff",
        pruneBelow3: cfg.pruneBelow3 !== false,
      }),
    });
    setMatrix(d.matrix);
    setSpotFreqs(
      d.benchmark
        ? { label: d.benchmark.label, raw: d.benchmark.rawFreqs, pruned: d.benchmark.prunedFreqs }
        : null,
    );
  }

  useEffect(() => {
    boot().catch((e) => setMsg(String(e.message || e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateLocks(key: string, value: number) {
    if (!config) return;
    const next = { ...config, locks: { ...config.locks, [key]: value } };
    setConfig(next);
    if (lockTimer) clearTimeout(lockTimer);
    lockTimer = setTimeout(() => {
      recalc(next).catch(() => undefined);
    }, 200);
  }

  function updateKill(key: keyof KillList, value: boolean) {
    if (!config) return;
    const next = { ...config, killList: { ...config.killList, [key]: value } };
    setConfig(next);
    recalc(next).catch(() => undefined);
  }

  if (!config) return <p className="muted">Loading node-lock lab… {msg}</p>;

  const L = config.locks;
  const sliders: Array<[string, number, number, number]> = [
    ["foldTo3bet", L.foldTo3bet, 20, 80],
    ["fourBetNonAi", L.fourBetNonAi, 0, 12],
    ["sbLimp", L.sbLimp, 5, 70],
    ["bbIso", L.bbIso, 5, 60],
    ["openSize", L.openSize, 2, 4],
    ["ipCbet", L.ipCbet, 30, 95],
    ["foldToCbet", L.foldToCbet, 20, 70],
    ["icmPressure", L.icmPressure, 0.5, 1.8],
  ];

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>Node-Lock & Spot-Pruner Workshop</h1>
      <p className="muted">Lock pool frequencies, prune unrealistic solver lines, and save named presets. Jesse Kertland’s live final table is one of the built-in presets.</p>
      {msg && <div className="banner">{msg}</div>}
      <StackDepthBar
        stackBb={config.stackBb}
        available={[...VERIFIED_STACKS]}
        onChange={(stackBb) => {
          const next = { ...config, stackBb };
          setConfig(next);
          recalc(next).catch(() => undefined);
        }}
      />
      <PruneToggle
        prune={config.pruneBelow3 !== false}
        onChange={(pruneBelow3) => {
          const next = { ...config, pruneBelow3 };
          setConfig(next);
          recalc(next).catch(() => undefined);
        }}
        showRaw={showRaw}
        onShowRaw={setShowRaw}
      />
      {spotFreqs && (
        <div className="card">
          <h3>{spotFreqs.label}</h3>
          <p>
            {Object.entries(showRaw || config.pruneBelow3 === false ? spotFreqs.raw : spotFreqs.pruned)
              .filter(([, pct]) => Number(pct) > 0)
              .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
              .join(" · ")}
          </p>
          <p className="tiny">
            Raw GTO:{" "}
            {Object.entries(spotFreqs.raw)
              .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
              .join(" · ")}
          </p>
        </div>
      )}
      <div className="row">
        {presets.map((p) => (
          <button
            key={p.id}
            className="chip"
            onClick={() => {
              setConfig(p.config);
              recalc(p.config);
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="grid-2">
        <div className="card stack">
          <h3>Frequency locks</h3>
          <p className="tiny">
            Source: {L.source === "mda" ? `Online MDA fold-to-3bet n=${L.nFoldTo3bet.toLocaleString()}` : "Live heuristic profile (no MDA n)"}
          </p>
          {sliders.map(([key, val, min, max]) => (
            <label key={key} className="stack">
              <span className="tiny">
                {key}: {Number(val).toFixed(2)}
              </span>
              <input
                type="range"
                min={min}
                max={max}
                step={key === "openSize" || key === "icmPressure" ? 0.05 : 0.1}
                value={val}
                onChange={(e) => updateLocks(key, Number(e.target.value))}
              />
            </label>
          ))}
          <h3>Seat archetypes</h3>
          {SEATS.map((seat) => (
            <label key={seat} className="row">
              <span style={{ width: 48 }}>{seat}</span>
              <select
                value={config.archetypes[seat] || "online_mda"}
                onChange={(e) => {
                  const next = { ...config, archetypes: { ...config.archetypes, [seat]: e.target.value as Archetype } };
                  setConfig(next);
                  recalc(next);
                }}
              >
                {ARCH.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <h3>GTO Wizard Kill List</h3>
          {(
            [
              ["removeNonAi4betBluffs", "Remove 30–40bb non-all-in 4-bet bluffs"],
              ["removeLowLimpReraise", "Remove low-frequency (<8%) limp-reraises"],
              ["removeThinOopRiverXr", "Remove thin OOP river check-raise bluffs"],
              ["simplifyMixed", "Simplify mixed spots <15% to pure actions"],
              ["includeLiveTrees", "Include Live 3x–4x open & multi-limp trees"],
            ] as Array<[keyof KillList, string]>
          ).map(([k, label]) => (
            <label key={k} className="row">
              <input type="checkbox" checked={config.killList[k]} onChange={(e) => updateKill(k, e.target.checked)} />
              {label}
            </label>
          ))}
          <div className="row">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
            <button
              className="btn primary"
              onClick={async () => {
                await api("/api/presets", { method: "POST", body: JSON.stringify({ name, config }) });
                setMsg(`Saved preset ${name}`);
                boot();
              }}
            >
              Save preset
            </button>
          </div>
        </div>
        <div className="card">
          <h3>Diff matrix · BB vs BTN</h3>
          <p className="tiny">Purple outline = exploit shift vs GTO baseline. Recalc is reach-aware and ICM-parameterized.</p>
          <HandMatrix cells={matrix} />
        </div>
      </div>
    </div>
  );
}
