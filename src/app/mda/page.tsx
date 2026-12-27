"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

type Row = {
  id: string;
  group: string;
  label: string;
  cell: { n: number; pct: Record<string, number> };
  send: Record<string, number | string>;
};

export default function MdaPage() {
  const router = useRouter();
  const [room, setRoom] = useState("all");
  const [stakes, setStakes] = useState("all");
  const [stack, setStack] = useState("15-40bb");
  const [street, setStreet] = useState("all");
  const [rows, setRows] = useState<Row[]>([]);
  const [hands, setHands] = useState(10288800);

  function load() {
    api<{ rows: Row[]; meta: { counts: { hands_parsed_total: number } } }>(
      `/api/mda?room=${room}&stakes=${stakes}&stack=${stack}&street=${street}`,
    ).then((d) => {
      setRows(d.rows);
      setHands(d.meta.counts.hands_parsed_total);
    });
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, stakes, stack, street]);

  return (
    <div className="stack">
      <h1 style={{ margin: 0, fontSize: 22 }}>MDA Population Explorer</h1>
      <p className="muted">Real full-year 2026 Poker Hands MDA · {hands.toLocaleString()} parsed hands · 10,309,952 seen · 6,874 tournaments · 12 rooms · n shown on every cell.</p>
      <div className="row">
        {["all", "PokerStars", "WPN", "iPoker", "CoinPoker", "PokerStars ES/FR/PT", "PokerStars IT", "888poker", "Pokerdom", "WPT Global", "Winamax", "Chico", "iPoker FR/ES"].map((r) => (
          <button key={r} className={`chip ${room === r ? "active" : ""}`} onClick={() => setRoom(r)}>
            {r}
          </button>
        ))}
      </div>
      <div className="row">
        {[
          ["all", "All stakes"],
          ["micro_low", "≤$11"],
          ["mid", "$12–$44"],
        ].map(([id, label]) => (
          <button key={id} className={`chip ${stakes === id ? "active" : ""}`} onClick={() => setStakes(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="row">
        {["<12bb", "12-18bb", "18-25bb", "25-35bb", "35-50bb", "50bb+", "15-40bb"].map((s) => (
          <button key={s} className={`chip ${stack === s ? "active" : ""}`} onClick={() => setStack(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="row">
        {["all", "preflop", "flop", "turn", "river"].map((s) => (
          <button key={s} className={`chip ${street === s ? "active" : ""}`} onClick={() => setStreet(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="card scroll-x">
        <table>
          <thead>
            <tr>
              <th>Spot</th>
              <th>Frequencies</th>
              <th>n</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <div>{r.label}</div>
                  <div className="tiny">{r.group}</div>
                </td>
                <td>
                  {Object.entries(r.cell.pct)
                    .filter(([k]) => !k.includes("raise_min") && !k.includes("raise_large"))
                    .map(([k, v]) => `${k} ${v.toFixed(1)}%`)
                    .join(" · ")}
                </td>
                <td className="nowrap">{r.cell.n.toLocaleString()}</td>
                <td>
                  <button
                    className="btn"
                    onClick={() => {
                      sessionStorage.setItem("nodelock", JSON.stringify(r.send));
                      router.push("/workshop");
                    }}
                  >
                    Lab
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
