"use client";

import { useEffect, useMemo, useState } from "react";
import { PokerTable } from "@/components/PokerTable";
import { ExploitFeedback } from "@/components/ExploitFeedback";
import { gradeMistake, TOURNAMENT_MISTAKE_EVENT, TOURNAMENT_MISTAKE_SUMMARY, TOURNAMENT_MISTAKES } from "@/lib/poker/tournamentMistakes";

export default function MistakesPage() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("spot");
    const found = TOURNAMENT_MISTAKES.findIndex((spot) => spot.id === id);
    if (found >= 0) setIndex(found);
  }, []);
  const [revealed, setRevealed] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const spot = TOURNAMENT_MISTAKES[index];
  const grade = useMemo(() => (spot && choice ? gradeMistake(spot, choice) : null), [spot, choice]);
  const show = Boolean(grade) || revealed;

  if (!spot) return null;

  return (
    <div className="stack drill-page">
      <div>
        <p className="tiny">My Tournament Mistakes</p>
        <h1 style={{ margin: "4px 0 0", fontSize: 28 }}>{TOURNAMENT_MISTAKE_EVENT}</h1>
        <p className="muted">
          {TOURNAMENT_MISTAKE_SUMMARY.hands} hands · GTO score {TOURNAMENT_MISTAKE_SUMMARY.gto_score_pct}% · {TOURNAMENT_MISTAKE_SUMMARY.avg_ev_loss_bb_per_100} bb/100
        </p>
      </div>
      <div className="row">
        {TOURNAMENT_MISTAKES.map((row, i) => (
          <button
            key={row.id}
            className={`chip ${i === index ? "active" : ""}`}
            onClick={() => {
              setIndex(i);
              setChoice(null);
              setRevealed(false);
            }}
          >
            #{row.rank} {row.heroPos} {row.hand}
          </button>
        ))}
      </div>
      <p className="history-line">{spot.priorLine}</p>
      <PokerTable
        heroPos={spot.heroPos}
        villainPos={spot.villainPos}
        heroCards={spot.hand}
        stackBb={spot.effectiveStackBb}
        remainBb={spot.effectiveStackBb}
        potBb={spot.potBeforeDecisionBb}
        context={`${spot.potType} · ${spot.mistakeStreet} · ${spot.effectiveStackBb}bb`}
        board={spot.board}
        showdown={Boolean(grade)}
      />
      {!choice && (
        <div className="action-dock">
          <div className="dock-row">
            {spot.gtoActions.map((row) => (
              <button key={row.action} className="btn" onClick={() => setChoice(row.action)}>
                {row.action}
              </button>
            ))}
          </div>
        </div>
      )}
      {!choice && !revealed && (
        <button className="btn" onClick={() => setRevealed(true)}>
          Hint / Reveal
        </button>
      )}
      {show && (
        <ExploitFeedback
          poolNote="This replay uses Jesse’s recorded CoinPoker hand and the saved GTO Wizard line. No separate pool cell is attached to this exact board."
          gtoLine={spot.gtoActions.map((row) => `${row.action} ${row.freqPct}% · EV ${row.evBb}`).join(" · ")}
        />
      )}
      {grade && (
        <div className="card stack grade-card">
          <p>
            You chose {choice}. Best action {grade.best}. EV loss {grade.evLossBb.toFixed(2)}bb.
          </p>
          <p className="why">{spot.takeaway}</p>
          <p className="tiny">Recorded line: {spot.heroAction} at {spot.heroActionFreqPct}% · EV loss {spot.evLossBb}bb</p>
          <button
            className="btn primary"
            onClick={() => {
              setIndex((index + 1) % TOURNAMENT_MISTAKES.length);
              setChoice(null);
              setRevealed(false);
            }}
          >
            Next mistake
          </button>
        </div>
      )}
    </div>
  );
}
