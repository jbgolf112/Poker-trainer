"use client";

import { useState } from "react";
import { api } from "@/lib/client";

const STAGES = ["chip_ev", "bubble", "final_table"];
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
const ARCH = ["Live Rec", "Old Tight Reg", "LAG", "Station"];
const OPENS = ["Limp", "2.5x", "3x", "4x", "Shove"];
const MENTAL = ["A-Game", "Tired", "Bored", "Tilted"];
const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"];

export default function LivePage() {
  const [stage, setStage] = useState("chip_ev");
  const [stack, setStack] = useState(25);
  const [heroSeat, setHeroSeat] = useState("BTN");
  const [villainSeat, setVillainSeat] = useState("HJ");
  const [arch, setArch] = useState("Live Rec");
  const [open, setOpen] = useState("3x");
  const [mental, setMental] = useState("A-Game");
  const [c1, setC1] = useState("A");
  const [c2, setC2] = useState("J");
  const [suited, setSuited] = useState(false);
  const [text, setText] = useState("25bb, tight HJ opens 3x, I'm BTN with AJo, called flop K72r");
  const [heroAction, setHeroAction] = useState("call");
  const [result, setResult] = useState<string>("");
  const [why, setWhy] = useState("");

  const cards = c1 === c2 ? `${c1}${c2}` : `${[c1, c2].sort((a, b) => RANKS.indexOf(a) - RANKS.indexOf(b)).join("")}${c1 === c2 ? "" : suited ? "s" : "o"}`;

  async function parseText() {
    const d = await api<{ parsed: Record<string, string | number> }>("/api/live", {
      method: "POST",
      body: JSON.stringify({ parseOnly: true, text }),
    });
    const p = d.parsed;
    if (p.stackBb) setStack(Number(p.stackBb));
    if (p.heroSeat) setHeroSeat(String(p.heroSeat));
    if (p.villainSeat) setVillainSeat(String(p.villainSeat));
    if (p.villainArch) setVillainArchSafe(String(p.villainArch));
    if (p.openSize) setOpen(String(p.openSize));
    if (p.icmStage) setStage(String(p.icmStage));
    if (p.mentalState) setMental(String(p.mentalState));
    if (p.heroCards) {
      const h = String(p.heroCards);
      setC1(h[0]);
      setC2(h[1]);
      setSuited(h.endsWith("s"));
    }
  }

  function setVillainArchSafe(v: string) {
    setArch(v);
  }

  async function save() {
    const d = await api<{ live: { why: string }; gtoComparison: { gto: string; exploit: string } }>("/api/live", {
      method: "POST",
      body: JSON.stringify({
        text,
        icmStage: stage,
        stackBb: stack,
        heroSeat,
        heroCards: cards,
        villainSeat,
        villainArch: arch,
        openSize: open,
        mentalState: mental,
        heroAction,
        streetLog: text,
      }),
    });
    setWhy(d.live.why);
    setResult(`Live exploit ${d.gtoComparison.exploit} vs GTO ${d.gtoComparison.gto}. Saved to leak library.`);
  }

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>10-Second Live Hand Logger</h1>
      <p className="muted">Built for iPhone between live MTT hands. Tap chips or dictate one sentence.</p>
      <div className="card stack">
        <div className="tiny">Quick text / dictation</div>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" onClick={parseText}>
          Parse text
        </button>
      </div>
      <div className="card stack">
        <div className="tiny">Stage</div>
        <div className="row">
          {STAGES.map((s) => (
            <button key={s} className={`chip ${stage === s ? "active" : ""}`} onClick={() => setStage(s)}>
              {s.replace("_", " ")}
            </button>
          ))}
        </div>
        <label className="tiny">Effective stack {stack}bb</label>
        <input type="range" min={8} max={80} value={stack} onChange={(e) => setStack(Number(e.target.value))} />
        <div className="tiny">Hero seat</div>
        <div className="row">
          {SEATS.map((s) => (
            <button key={s} className={`chip ${heroSeat === s ? "active" : ""}`} onClick={() => setHeroSeat(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="tiny">Hero cards · tap two ranks</div>
        <div className="row">
          {RANKS.map((r) => (
            <button key={`a${r}`} className={`chip ${c1 === r ? "active" : ""}`} onClick={() => setC1(r)}>
              {r}
            </button>
          ))}
        </div>
        <div className="row">
          {RANKS.map((r) => (
            <button key={`b${r}`} className={`chip ${c2 === r ? "active" : ""}`} onClick={() => setC2(r)}>
              {r}
            </button>
          ))}
          <button className={`chip ${suited ? "active" : ""}`} onClick={() => setSuited((s) => !s)}>
            {suited ? "suited" : "offsuit"}
          </button>
        </div>
        <div className="tiny">Now: {cards}</div>
        <div className="tiny">Villain seat</div>
        <div className="row">
          {SEATS.map((s) => (
            <button key={s} className={`chip ${villainSeat === s ? "active" : ""}`} onClick={() => setVillainSeat(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="row">
          {ARCH.map((s) => (
            <button key={s} className={`chip ${arch === s ? "active" : ""}`} onClick={() => setArch(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="row">
          {OPENS.map((s) => (
            <button key={s} className={`chip ${open === s ? "active" : ""}`} onClick={() => setOpen(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="row">
          {["fold", "call", "3bet", "raise"].map((s) => (
            <button key={s} className={`chip ${heroAction === s ? "active" : ""}`} onClick={() => setHeroAction(s)}>
              Hero {s}
            </button>
          ))}
        </div>
        <div className="row">
          {MENTAL.map((s) => (
            <button key={s} className={`chip ${mental === s ? "active" : ""}`} onClick={() => setMental(s)}>
              {s}
            </button>
          ))}
        </div>
        <button className="btn primary" onClick={save}>
          Score & save
        </button>
        {result && <div className="banner">{result}</div>}
        {why && <div className="why">{why}</div>}
      </div>
    </div>
  );
}
