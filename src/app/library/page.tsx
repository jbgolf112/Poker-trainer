"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Hand = {
  id: string;
  is_example: boolean;
  format: string;
  hero_cards: string;
  hero_seat: string;
  spot_type: string;
  hero_action: string;
  recommended_action: string;
  ev_loss_bb: number;
  street_log: string;
  mental_state: string;
  stack_bb: number;
};

export default function LibraryPage() {
  const [hands, setHands] = useState<Hand[]>([]);
  const [format, setFormat] = useState("");
  const [open, setOpen] = useState<Hand | null>(null);

  function load() {
    const q = format ? `?format=${format}` : "";
    api<{ hands: Hand[] }>(`/api/hands${q}`).then((d) => setHands(d.hands));
  }

  useEffect(() => {
    load();
    const fn = () => load();
    window.addEventListener("player-changed", fn);
    return () => window.removeEventListener("player-changed", fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format]);

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>Personal Hand Library</h1>
      <div className="row">
        <button className={`chip ${format === "" ? "active" : ""}`} onClick={() => setFormat("")}>
          All
        </button>
        <button className={`chip ${format === "online" ? "active" : ""}`} onClick={() => setFormat("online")}>
          Online
        </button>
        <button className={`chip ${format === "live" ? "active" : ""}`} onClick={() => setFormat("live")}>
          Live
        </button>
      </div>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Hand</th>
              <th>Spot</th>
              <th>EV loss</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {hands.map((h) => (
              <tr key={h.id}>
                <td>
                  {h.is_example ? "EXAMPLE · " : ""}
                  {h.hero_seat} {h.hero_cards} · {h.stack_bb}bb · {h.format}
                </td>
                <td>
                  {h.spot_type} · {h.hero_action} → {h.recommended_action}
                </td>
                <td>{Number(h.ev_loss_bb).toFixed(2)}</td>
                <td>
                  <button className="btn" onClick={() => setOpen(h)}>
                    Replay
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="card">
          <h3>Replay</h3>
          <p>
            {open.hero_seat} {open.hero_cards} · {open.mental_state}
          </p>
          <p className="muted">{open.street_log}</p>
        </div>
      )}
    </div>
  );
}
