"use client";

import { useState } from "react";
import { api } from "@/lib/client";

const SAMPLE = `PokerStars Hand #1001: Tournament #55, $10+$1 USD Hold'em No Limit - Level I (50/100) - 2026/12/01 12:00:00 ET
Table '55 1' 8-max Seat #1 is the button
Seat 1: VillainBtn (2800 in chips)
Seat 2: Hero (3000 in chips)
Seat 3: VillainBB (2500 in chips)
Seat 4: VillainUTG (3100 in chips)
Hero: posts small blind 50
VillainBB: posts big blind 100
*** HOLE CARDS ***
Dealt to Hero [Ah 5h]
VillainUTG: folds
VillainBtn: raises 150 to 250
Hero: folds
*** SUMMARY ***
Total pot 400`;

export default function UploadPage() {
  const [text, setText] = useState(SAMPLE);
  const [hero, setHero] = useState("Hero");
  const [msg, setMsg] = useState("");
  const [pools, setPools] = useState("");

  async function send(mode: "personal" | "population") {
    const d = await api<Record<string, unknown>>("/api/upload", {
      method: "POST",
      body: JSON.stringify({ text, mode, hero, format: "online" }),
    });
    setMsg(JSON.stringify(d, null, 2));
    const p = await api<{ builtin: { hands: number }; customPools: unknown[] }>("/api/upload");
    setPools(`MDA baseline locked at ${p.builtin.hands.toLocaleString()} hands. Custom pools: ${p.customPools.length}`);
  }

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>Hand History Upload</h1>
      <p className="muted">PokerStars, WPN, CoinPoker, and iPoker text. Population uploads never overwrite the 10,288,800-hand full-year 2026 MDA baseline.</p>
      {pools && <div className="banner">{pools}</div>}
      <div className="card stack">
        <label className="tiny">Hero name in the file</label>
        <input type="text" value={hero} onChange={(e) => setHero(e.target.value)} />
        <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row">
          <button className="btn primary" onClick={() => send("personal")}>
            Upload personal hands
          </button>
          <button className="btn" onClick={() => send("population")}>
            Bulk population merge
          </button>
        </div>
        {msg && <pre className="tiny" style={{ whiteSpace: "pre-wrap" }}>{msg}</pre>}
      </div>
    </div>
  );
}
