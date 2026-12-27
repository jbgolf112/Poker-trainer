"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExploitBaseline } from "@/components/ExploitBaseline";
import { api } from "@/lib/client";

type Rank = { key: string; n: number; ev: number; bb100: number };
type Dash = {
  usingExamples: boolean;
  totals: { hands: number; realHands: number; exampleHands: number; evLostBb: number; bb100: number };
  bySpot: Rank[];
  byStack: Rank[];
  byFormat: Rank[];
  byMental: Rank[];
  byIcm: Rank[];
  leitner: Array<{ spot_key: string; box: number; mistakes: number }>;
};

function RankTable({ title, rows }: { title: string; rows: Rank[] }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <table>
        <thead>
          <tr>
            <th>Slice</th>
            <th>n</th>
            <th>bb lost</th>
            <th>bb/100</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.key}</td>
              <td>{r.n}</td>
              <td>{r.ev.toFixed(2)}</td>
              <td>{r.bb100.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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

  if (err) return <div className="banner">{err}</div>;
  if (!dash) return <p className="muted">Loading leak dashboard…</p>;

  return (
    <div className="stack">
      <div>
        <h1 style={{ margin: "0 0 6px", fontSize: 22 }}>Personal Leak Dashboard</h1>
        <p className="muted" style={{ margin: 0 }}>
          Ranked by EV lost. Exploit first, solver as the baseline.
        </p>
      </div>
      {dash.usingExamples && (
        <div className="banner">
          Showing a clearly labeled starter example set so the dashboard is usable on first load. Personal logs stay ready
          for real uploaded and live hands — example rows are marked EXAMPLE in Library.
        </div>
      )}
      <div className="grid-4">
        <div className="card">
          <div className="tiny">Hands</div>
          <div className="kpi">{dash.totals.hands}</div>
        </div>
        <div className="card">
          <div className="tiny">EV lost (bb)</div>
          <div className="kpi">{dash.totals.evLostBb}</div>
        </div>
        <div className="card">
          <div className="tiny">bb/100 leak</div>
          <div className="kpi">{dash.totals.bb100}</div>
        </div>
        <div className="card">
          <div className="tiny">Leitner due</div>
          <div className="kpi">{dash.leitner.filter((c) => c.box <= 2).length}</div>
        </div>
      </div>
      <ExploitBaseline />
      <div className="row">
        <Link className="btn primary" href="/drills">
          Open Drill Arena
        </Link>
        <Link className="btn" href="/spots">
          Spot Browser
        </Link>
        <Link className="btn" href="/live">
          10s Live Logger
        </Link>
        <Link className="btn" href="/library">
          Hand Library
        </Link>
        <Link className="btn" href="/upload">
          Upload HH
        </Link>
      </div>
      <div className="grid-2">
        <RankTable title="By spot type" rows={dash.bySpot} />
        <RankTable title="By stack depth" rows={dash.byStack} />
        <RankTable title="Live vs Online" rows={dash.byFormat} />
        <RankTable title="Mental state" rows={dash.byMental} />
        <RankTable title="ICM stage" rows={dash.byIcm} />
        <div className="card">
          <h3>Leitner queue</h3>
          <table>
            <thead>
              <tr>
                <th>Spot</th>
                <th>Box</th>
                <th>Misses</th>
              </tr>
            </thead>
            <tbody>
              {dash.leitner.slice(0, 8).map((c) => (
                <tr key={c.spot_key}>
                  <td>{c.spot_key}</td>
                  <td>{c.box}</td>
                  <td>{c.mistakes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
