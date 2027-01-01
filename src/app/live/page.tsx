"use client";

import { useMemo, useState } from "react";
import { CardPicker, cardsToHand, type PickedCard } from "@/components/CardPicker";
import { api } from "@/lib/client";
import { availableActions } from "@/lib/poker/hands";
import { VERIFIED_STACKS } from "@/lib/poker/stacks";

const STAGES = [
  { id: "chip_ev", label: "ChipEV" },
  { id: "bubble", label: "Bubble" },
  { id: "final_table", label: "FT" },
] as const;
const SEATS = ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"];
const SPOTS = [
  { id: "rfi", label: "Open / RFI" },
  { id: "facing_rfi", label: "Facing open" },
  { id: "facing_3bet", label: "Facing 3-bet" },
  { id: "sb_bb", label: "SB vs BB" },
  { id: "bb_iso", label: "BB vs limp" },
] as const;

function mapAction(spot: string, tap: "fold" | "call" | "raise" | "allin") {
  if (tap === "allin") return "shove";
  if (tap === "fold") return spot === "bb_iso" || spot === "cbet" ? "check" : "fold";
  if (tap === "call") {
    if (spot === "rfi" || spot === "sb_bb") return "limp";
    if (spot === "bb_iso") return "check";
    return "call";
  }
  if (spot === "facing_rfi") return "3bet";
  if (spot === "facing_3bet") return "4bet";
  if (spot === "bb_iso") return "iso";
  return "raise";
}

export default function LivePage() {
  const [step, setStep] = useState(1);
  const [stage, setStage] = useState<(typeof STAGES)[number]["id"]>("chip_ev");
  const [stack, setStack] = useState(25);
  const [heroSeat, setHeroSeat] = useState("BTN");
  const [villainSeat, setVillainSeat] = useState("HJ");
  const [spot, setSpot] = useState<(typeof SPOTS)[number]["id"]>("facing_rfi");
  const [cards, setCards] = useState<PickedCard[]>([]);
  const [actionTap, setActionTap] = useState<"fold" | "call" | "raise" | "allin" | "">("");
  const [result, setResult] = useState("");
  const [why, setWhy] = useState("");
  const [saving, setSaving] = useState(false);

  const hand = cardsToHand(cards);
  const heroAction = actionTap ? mapAction(spot, actionTap) : "";
  const legal = useMemo(() => availableActions(spot), [spot]);

  async function save() {
    if (!hand || !heroAction) return;
    setSaving(true);
    try {
      const d = await api<{ live: { why: string; recommended: string; evLossBb: number }; gtoComparison: { gto: string; exploit: string } }>(
        "/api/live",
        {
          method: "POST",
          body: JSON.stringify({
            icmStage: stage,
            stackBb: stack,
            heroSeat,
            heroCards: hand,
            villainSeat,
            villainArch: "Live Rec",
            openSize: "2.2x",
            heroAction,
            spotType: spot,
            format: "live",
            streetLog: `${stack}bb ${stage} ${heroSeat} ${spot} vs ${villainSeat} ${hand} ${heroAction}`,
          }),
        },
      );
      setWhy(d.live.why);
      setResult(
        `Saved. Pool ${d.gtoComparison.exploit} · GTO ${d.gtoComparison.gto} · EV loss ${Number(d.live.evLossBb).toFixed(2)}bb`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack live-logger">
      <div>
        <p className="tiny">Hands · 5 taps</p>
        <h1 style={{ margin: "4px 0 0", fontSize: 26 }}>Live Hand Logger</h1>
        <p className="muted">Stack, seat, cards, action, save. No typing between deals.</p>
      </div>
      <div className="step-pills">
        {["Stack", "Seat", "Cards", "Action", "Save"].map((label, i) => (
          <button key={label} className={`chip ${step === i + 1 ? "active" : ""}`} onClick={() => setStep(i + 1)}>
            {i + 1}. {label}
          </button>
        ))}
      </div>

      {step === 1 && (
        <div className="card stack">
          <div className="tiny">1. Stack depth + format</div>
          <div className="row">
            {STAGES.map((s) => (
              <button key={s.id} className={`chip ${stage === s.id ? "active" : ""}`} onClick={() => setStage(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="row">
            {VERIFIED_STACKS.map((depth) => (
              <button key={depth} className={`chip ${stack === depth ? "active" : ""}`} onClick={() => setStack(depth)}>
                {depth}bb
              </button>
            ))}
          </div>
          <button className="btn primary" onClick={() => setStep(2)}>
            Next: seat & spot
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="card stack">
          <div className="tiny">2. Hero position & spot</div>
          <div className="row">
            {SEATS.map((s) => (
              <button key={s} className={`chip ${heroSeat === s ? "active" : ""}`} onClick={() => setHeroSeat(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="row">
            {SPOTS.map((s) => (
              <button key={s.id} className={`chip ${spot === s.id ? "active" : ""}`} onClick={() => setSpot(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="tiny">Villain</div>
          <div className="row">
            {SEATS.map((s) => (
              <button key={s} className={`chip ${villainSeat === s ? "active" : ""}`} onClick={() => setVillainSeat(s)}>
                {s}
              </button>
            ))}
          </div>
          <button className="btn primary" onClick={() => setStep(3)}>
            Next: hole cards
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="card stack">
          <div className="tiny">3. Tap 2 hole cards</div>
          <CardPicker selected={cards} onChange={setCards} />
          <p className="tiny">{hand ? `Hero ${hand}` : "Pick two cards"}</p>
          <button className="btn primary" disabled={cards.length < 2} onClick={() => setStep(4)}>
            Next: action
          </button>
        </div>
      )}

      {step === 4 && (
        <div className="card stack">
          <div className="tiny">4. Action taken · {hand}</div>
          <div className="action-dock">
            {(
              [
                ["fold", "FOLD"],
                ["call", "CALL"],
                ["raise", "RAISE"],
                ["allin", "ALL-IN"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className={id === "fold" ? "act-fold" : id === "call" ? "act-call" : id === "raise" ? "act-raise" : "act-shove"}
                onClick={() => {
                  setActionTap(id);
                  setStep(5);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="tiny">Maps to {legal.join(" / ")} for this spot.</p>
        </div>
      )}

      {step === 5 && (
        <div className="card stack">
          <div className="tiny">5. Save & grade</div>
          <p>
            {stack}bb {stage.replace("_", " ")} · {heroSeat} {spot.replace("_", " ")} vs {villainSeat} · {hand} · {actionTap || "—"}
          </p>
          <button className="btn primary" disabled={!hand || !heroAction || saving} onClick={save}>
            {saving ? "Saving…" : "Save & Grade"}
          </button>
          {result && <div className="banner">{result}</div>}
          {why && <div className="why">{why}</div>}
          {result && (
            <button
              className="btn"
              onClick={() => {
                setCards([]);
                setActionTap("");
                setResult("");
                setWhy("");
                setStep(3);
              }}
            >
              Log next hand
            </button>
          )}
        </div>
      )}
    </div>
  );
}
