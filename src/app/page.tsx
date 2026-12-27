"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { MULTISTREET_SPOTS } from "@/lib/poker/multistreet";
import { TOURNAMENT_MISTAKES } from "@/lib/poker/tournamentMistakes";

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

const THREE_BET = MULTISTREET_SPOTS.filter((spot) => spot.potType === "3-Bet Pot");
const POSTFLOP = MULTISTREET_SPOTS.filter((spot) => spot.potType !== "3-Bet Pot");

export default function HomePage() {
  const [dash, setDash] = useState<Dash | null>(null);
  const [err, setErr] = useState("");
  const [stack, setStack] = useState("30");
  const [position, setPosition] = useState("BTN");
  const [pot, setPot] = useState("3bp");
  const [leak, setLeak] = useState("cbet");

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
  const customHref = useMemo(() => {
    const type = leak === "preflop" ? "rfi" : leak === "3bet" ? "facing_3bet" : "cbet";
    return `/drills?drill=1&stack=${stack}&hero=${position}&type=${type}&line=${pot}&icm=chip_ev`;
  }, [stack, position, pot, leak]);

  return (
    <div className="hub">
      <div>
        <p className="tiny">Practice</p>
        <h1>Train the spots that actually show up.</h1>
        <p className="muted">MTT ChipEV and ICM, 4bb to 100bb. Online pool habit from 10,288,800 hands across 12 rooms.</p>
      </div>
      {err && <div className="banner">{err}</div>}

      <section className="drill-section">
        <h2>3-Bet Pots (Full Hand)</h2>
        <p className="tiny">Preflop into Flop → Turn → River. Range-consistent dealing on every street.</p>
        <div className="hub-grid">
          {THREE_BET.map((spot) => (
            <Link key={spot.id} href={`/drills?mode=full&section=3bp&spot=${spot.id}&from=preflop`} className="hub-card drill-card">
              <span>
                <strong>{spot.matchup}</strong>
                <span className="tiny">{spot.stackBb}bb · Flop → Turn → River</span>
                <span className="tiny">Online pool: 3-bet pots c-bet above a balanced flop. Live: tighter 3-bet continues.</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="drill-section">
        <h2>Postflop Multi-Street</h2>
        <p className="tiny">SRP and limped pots, Flop → Turn → River.</p>
        <div className="hub-grid">
          {POSTFLOP.map((spot) => (
            <Link key={spot.id} href={`/drills?mode=full&section=postflop&spot=${spot.id}`} className="hub-card drill-card">
              <span>
                <strong>{spot.matchup}</strong>
                <span className="tiny">{spot.stackBb}bb · {spot.potType} · Flop → Turn → River</span>
                <span className="tiny">
                  {spot.potType === "Limped Pot"
                    ? "No verified limped-pot pool cell. Live limped pots stay multi-way more often."
                    : "Online SRP IP flop c-bet 77.34% at 15–40bb. Live barrels less often."}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="drill-section">
        <h2>Preflop Fundamentals</h2>
        <div className="hub-grid">
          <Link href="/drills?drill=1&stack=40&hero=BTN&type=rfi" className="hub-card drill-card">
            <span>
              <strong>Opens 4bb–100bb</strong>
              <span className="tiny">4bb–100bb · Preflop</span>
              <span className="tiny">Online BTN RFI raise 32.71% at 15–40bb. Live opens larger and tighter.</span>
            </span>
          </Link>
          <Link href="/drills?drill=1&stack=30&hero=CO&type=facing_3bet" className="hub-card drill-card">
            <span>
              <strong>Vs 3-bets and squeezes</strong>
              <span className="tiny">4bb–100bb · Preflop</span>
              <span className="tiny">Online openers over-fold to 3-bets. Live 3-bets are tighter.</span>
            </span>
          </Link>
          <Link href="/drills?drill=1&stack=10&hero=BTN&type=rfi" className="hub-card drill-card">
            <span>
              <strong>Short-stack jams</strong>
              <span className="tiny">4bb–15bb · Preflop</span>
              <span className="tiny">Push/fold spots from the verified 4bb–100bb set.</span>
            </span>
          </Link>
        </div>
      </section>

      <section className="drill-section">
        <h2>My Tournament Mistakes</h2>
        <p className="tiny">{TOURNAMENT_MISTAKES.length} verified EV-loss spots from the CoinPoker win.</p>
        <div className="hub-grid">
          {TOURNAMENT_MISTAKES.map((spot) => (
            <Link key={spot.id} href={`/mistakes?spot=${spot.id}`} className="hub-card drill-card">
              <span>
                <strong>
                  #{spot.rank} {spot.heroPos} {spot.hand}
                </strong>
                <span className="tiny">
                  {spot.effectiveStackBb}bb · {spot.mistakeStreet}
                </span>
                <span className="tiny">EV loss {spot.evLossBb}bb · solver best {spot.gtoBestAction}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="drill-section">
        <h2>Custom Drill Builder</h2>
        <div className="card stack">
          <label className="row">
            Stack
            <select value={stack} onChange={(e) => setStack(e.target.value)}>
              {["4", "10", "20", "25", "30", "35", "40", "50", "100"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="row">
            Position
            <select value={position} onChange={(e) => setPosition(e.target.value)}>
              {["UTG", "HJ", "CO", "BTN", "SB", "BB"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="row">
            Pot type
            <select value={pot} onChange={(e) => setPot(e.target.value)}>
              <option value="3bp">3-bet pot</option>
              <option value="srp">SRP</option>
              <option value="limp">Limped</option>
            </select>
          </label>
          <label className="row">
            Leak area
            <select value={leak} onChange={(e) => setLeak(e.target.value)}>
              <option value="preflop">Preflop open</option>
              <option value="3bet">Facing 3-bet</option>
              <option value="cbet">Postflop</option>
            </select>
          </label>
          <Link className="btn primary" href={customHref}>
            Start custom drill
          </Link>
        </div>
      </section>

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
