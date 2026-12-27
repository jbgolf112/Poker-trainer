"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { blunderTitle, JESSE_POT_TYPES, JESSE_ROADMAP, JESSE_TOP_BLUNDERS, JESSE_TOTALS } from "@/lib/poker/jesseLeaks";

export function JesseLeakRoadmap() {
  const [burrell, setBurrell] = useState(false);

  useEffect(() => {
    function load() {
      api<{ players: Array<{ id: string; name: string }>; activePlayerId: string }>("/api/session")
        .then((d) => {
          const active = d.players.find((p) => p.id === d.activePlayerId);
          setBurrell(Boolean(active?.name.includes("Burrell") || d.activePlayerId.endsWith("jesse-burrell")));
        })
        .catch(() => undefined);
    }
    load();
    window.addEventListener("player-changed", load);
    return () => window.removeEventListener("player-changed", load);
  }, []);

  if (!burrell) return null;

  return (
    <section className="card stack jesse-roadmap">
      <div>
        <p className="tiny">Burrell profile</p>
        <h2 style={{ margin: "4px 0 0", fontSize: 24 }}>Jesse&apos;s GTO Wizard Audit &amp; Study Plan</h2>
      </div>
      <div className="stats-strip">
        <div>
          <div className="tiny">Hands</div>
          <div className="kpi">{JESSE_TOTALS.handsLabel}</div>
        </div>
        <div>
          <div className="tiny">GTOW Score</div>
          <div className="kpi">{JESSE_TOTALS.scorePct}%</div>
        </div>
        <div>
          <div className="tiny">Mistakes</div>
          <div className="kpi">{JESSE_TOTALS.mistakesLabel}</div>
        </div>
        <div>
          <div className="tiny">EV loss</div>
          <div className="kpi">{JESSE_TOTALS.evLossBb} bb</div>
        </div>
      </div>
      <div className="leak-table-wrap">
        <table className="leak-table">
          <thead>
            <tr>
              <th>Pot type</th>
              <th>Score</th>
              <th>EV / mistake</th>
              <th>Hands</th>
            </tr>
          </thead>
          <tbody>
            {JESSE_POT_TYPES.map((row) => (
              <tr key={row.potType}>
                <td>{row.potType}</td>
                <td>{row.scorePct}%</td>
                <td>{row.evLossPerMistakeBb.toFixed(2)}bb</td>
                <td>{row.hands.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3>5-step study roadmap</h3>
        <ol className="roadmap-list">
          {JESSE_ROADMAP.map((step) => (
            <li key={step.step}>
              <strong>{step.label}</strong>
              <span className="tiny"> {step.detail}</span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h3>Top 10 real MTT blunder hands</h3>
        <div className="stack">
          {JESSE_TOP_BLUNDERS.map((hand) => (
            <div key={hand.rank} className="blunder-row">
              <div>
                <strong>
                  #{hand.rank} {blunderTitle(hand)}
                </strong>
                <div className="tiny">
                  {hand.date} · {hand.potType}
                  {hand.street ? ` · ${hand.street}` : ""}
                  {hand.note ? ` · ${hand.note}` : ""}
                </div>
              </div>
              <Link className="btn" href={`/drills?replay=${hand.rank}`}>
                Load Spot on Table
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
