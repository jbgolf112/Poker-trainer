"use client";

import { useState } from "react";
import type { AutoNewHand, GameMode } from "@/lib/drillSettings";

type Tab = "game" | "modes" | "display";

export function DrillSettingsModal({
  open,
  onClose,
  onStart,
  autoNewHand,
  onAutoNewHand,
  gameMode,
  onGameMode,
  rngOn,
  onRngOn,
  prune,
  onPrune,
}: {
  open: boolean;
  onClose: () => void;
  onStart?: () => void;
  autoNewHand: AutoNewHand;
  onAutoNewHand: (value: AutoNewHand) => void;
  gameMode: GameMode;
  onGameMode: (value: GameMode) => void;
  rngOn: boolean;
  onRngOn: (value: boolean) => void;
  prune: boolean;
  onPrune: (value: boolean) => void;
}) {
  const [tab, setTab] = useState<Tab>("modes");
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="All settings">
        <div className="settings-head">
          <strong>New drill</strong>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">
            ×
          </button>
        </div>
        <div className="settings-body">
          <nav className="settings-tabs">
            {(
              [
                ["game", "Game"],
                ["modes", "Modes"],
                ["display", "Display"],
              ] as Array<[Tab, string]>
            ).map(([id, label]) => (
              <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="settings-pane">
            {tab === "game" && (
              <>
                <p className="settings-label">Format</p>
                <div className="seg">
                  <button className="active">NLH MTT</button>
                </div>
                <p className="tiny">Cash games are out of scope. Stacks stay between 4bb and 100bb.</p>
                <p className="settings-label">Game mode</p>
                <div className="seg">
                  {(
                    [
                      ["full", "Full hand"],
                      ["street", "Street"],
                      ["spot", "Spot"],
                    ] as Array<[GameMode, string]>
                  ).map(([id, label]) => (
                    <button key={id} className={gameMode === id ? "active" : ""} onClick={() => onGameMode(id)}>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            {tab === "modes" && (
              <>
                <p className="settings-label">Game mode</p>
                <div className="seg">
                  {(
                    [
                      ["full", "Full hand"],
                      ["street", "Street"],
                      ["spot", "Spot"],
                    ] as Array<[GameMode, string]>
                  ).map(([id, label]) => (
                    <button key={id} className={gameMode === id ? "active" : ""} onClick={() => onGameMode(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="settings-label">RNG mode</p>
                <div className="seg">
                  <button className={!rngOn ? "active" : ""} onClick={() => onRngOn(false)}>
                    Off
                  </button>
                  <button className={rngOn ? "active" : ""} onClick={() => onRngOn(true)}>
                    On
                  </button>
                </div>
                <p className="settings-label">Auto new hand</p>
                <div className="seg" data-testid="auto-new-hand">
                  {(
                    [
                      ["off", "Off"],
                      ["3s", "3s"],
                      ["instant", "Instant"],
                    ] as Array<[AutoNewHand, string]>
                  ).map(([id, label]) => (
                    <button key={id} className={autoNewHand === id ? "active" : ""} onClick={() => onAutoNewHand(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="tiny">3s fills the Next Hand button, then deals. Instant deals as soon as the hand ends.</p>
              </>
            )}
            {tab === "display" && (
              <>
                <p className="settings-label">Jesse K &lt;3% prune</p>
                <div className="seg">
                  <button className={!prune ? "active" : ""} onClick={() => onPrune(false)}>
                    Off
                  </button>
                  <button className={prune ? "active" : ""} onClick={() => onPrune(true)}>
                    On
                  </button>
                </div>
                <p className="tiny">Frequencies under 3% stay pruned unless you turn this off. Strategy stays hidden until you act or tap Hint.</p>
              </>
            )}
          </div>
        </div>
        <div className="settings-foot">
          <button className="btn" onClick={onClose}>
            Close
          </button>
          {onStart && (
            <button
              className="btn start-btn"
              onClick={() => {
                onClose();
                onStart();
              }}
            >
              ▶ START TRAINING
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
