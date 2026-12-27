"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Dash = {
  totals: { hands: number };
  session?: {
    hands: number;
    moves: number;
    mistakes: number;
    score: number;
    grades: { best: number; correct: number; inaccuracy: number; wrong: number; blunder: number };
  };
};

const CARDS = [
  { href: "/drills", title: "Drill Trainer", desc: "Play 8-max MTT spots on the table.", color: "#2563eb", icon: "▶" },
  { href: "/exploits", title: "Top 5 Exploits", desc: "Human-pool leaks from 6.8M hands.", color: "#f59e0b", icon: "★" },
  { href: "/spots", title: "Study 4bb–100bb", desc: "Open the 13×13 range matrix.", color: "#22c55e", icon: "▦" },
  { href: "/workshop", title: "Node-Lock Lab", desc: "Lock pool frequencies and prune.", color: "#a855f7", icon: "⚙" },
  { href: "/live", title: "Log Live Hand", desc: "Score a live hand in seconds.", color: "#14b8a6", icon: "✎" },
  { href: "/upload", title: "Upload HH", desc: "Import online hand histories.", color: "#ef4444", icon: "↑" },
];

export default function HomePage() {
  const [dash, setDash] = useState<Dash | null>(null);
  const [err, setErr] = useState("");

  function load() {
    api<Dash>("/api/dashboard")
      .then(setDash)
      .catch((e) => setErr(String(e.message || e)));
  }

  useEffect(() => {
    load();
    const fn = () => load();
    window.addEventListener("player-changed", fn);
    return () => window.removeEventListener("player-changed", fn);
  }, []);

  const session = dash?.session;
  const grades = session?.grades ?? { best: 0, correct: 0, inaccuracy: 0, wrong: 0, blunder: 0 };
  const total = Object.values(grades).reduce((a, b) => a + b, 0) || 1;

  return (
    <div className="hub">
      <div>
        <p className="tiny">Practice</p>
        <h1>Train the spots that actually show up.</h1>
        <p className="muted">MTT ChipEV and ICM, 4bb to 100bb, with Jesse Kertland’s &lt;3% prune on by default.</p>
      </div>
      {err && <div className="banner">{err}</div>}
      <div className="row mode-switch">
        <Link className="chip active" href="/drills">
          Single Spot
        </Link>
        <Link className="chip" href="/drills?mode=full">
          Full Hand (Pre → River)
        </Link>
      </div>
      <div className="hub-grid">
        {CARDS.map((card) => (
          <Link key={card.href} href={card.href} className="hub-card">
            <span className="hub-icon" style={{ background: card.color }}>
              {card.icon}
            </span>
            <span>
              <strong>{card.title}</strong>
              <span className="tiny">{card.desc}</span>
            </span>
          </Link>
        ))}
      </div>
      <div className="stats-strip">
        <div>
          <div className="tiny">Hands</div>
          <div className="kpi">{session?.hands ?? dash?.totals.hands ?? 0}</div>
        </div>
        <div>
          <div className="tiny">Moves</div>
          <div className="kpi">{session?.moves ?? 0}</div>
        </div>
        <div>
          <div className="tiny">Mistakes</div>
          <div className="kpi">{session?.mistakes ?? 0}</div>
        </div>
        <div>
          <div className="tiny">Score</div>
          <div className="kpi">{session?.score ?? 0}%</div>
        </div>
        <div className="grade-bar" title="Best / Correct / Inaccuracy / Wrong / Blunder">
          <span className="grade-best" style={{ width: `${(grades.best / total) * 100}%` }} />
          <span className="grade-correct" style={{ width: `${(grades.correct / total) * 100}%` }} />
          <span className="grade-inaccuracy" style={{ width: `${(grades.inaccuracy / total) * 100}%` }} />
          <span className="grade-wrong" style={{ width: `${(grades.wrong / total) * 100}%` }} />
          <span className="grade-blunder" style={{ width: `${(grades.blunder / total) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
