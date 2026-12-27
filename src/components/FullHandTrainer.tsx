"use client";

import { useEffect, useMemo, useState } from "react";
import { PokerTable } from "@/components/PokerTable";
import { api } from "@/lib/client";
import {
  applyHeroAction,
  fullHandActionLabel,
  fullHandActions,
  gradeTurnRiver,
  replayBlunderHand,
  startFullHand,
  type FullHandState,
  type StreetGrade,
} from "@/lib/poker/fullHand";
import { cardsForHand, JESSE_TOP_BLUNDERS, parseRecordedBoard } from "@/lib/poker/jesseLeaks";
import { rollHundred } from "@/lib/poker/rng";
import type { SpotSpec } from "@/lib/poker/engine";

type Grade = StreetGrade & { rngAction?: string | null };

function actionClass(action: string) {
  if (action.startsWith("bet") || action.startsWith("raise") || action === "3bet" || action === "4bet" || action === "shove") return "act-raise";
  if (action === "fold") return "act-fold";
  return "act-call";
}

function dockRows(actions: string[]) {
  const passive = actions.filter((a) => a === "fold" || a === "check" || a === "call" || a === "limp");
  const aggressive = actions.filter((a) => a !== "fold" && a !== "check" && a !== "call" && a !== "limp");
  return { passive, aggressive };
}

function gradeLabel(grade: Grade) {
  if (grade.correct && grade.evLossBb <= 0) return "Best";
  if (grade.correct) return "Correct";
  if (grade.evLossBb < 0.35) return "Inaccuracy";
  if (grade.evLossBb < 1.2) return "Wrong";
  return "Blunder";
}

function toSpot(hand: FullHandState): SpotSpec {
  return {
    spotType: hand.spotType as SpotSpec["spotType"],
    heroPos: hand.heroPos,
    villainPos: hand.villainPos,
    heroHand: hand.heroHand,
    stackBb: hand.stackBb,
    format: "online",
    icmStage: "chip_ev",
    nodeId: hand.street === "flop" ? hand.nodeId : undefined,
    street: hand.street === "preflop" ? "preflop" : "flop",
    board: hand.board.slice(0, 3),
    heroCardsExact: hand.heroCardsExact,
    villainCardsExact: hand.villainCardsExact,
    potBb: hand.potBb,
  };
}

export function FullHandTrainer({
  replayRank,
  prune,
  rngOn,
}: {
  replayRank?: number | null;
  prune: boolean;
  rngOn: boolean;
}) {
  const [hand, setHand] = useState<FullHandState | null>(null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [pendingNext, setPendingNext] = useState<FullHandState | null>(null);
  const [rngRoll, setRngRoll] = useState<number | null>(null);
  const [streetLog, setStreetLog] = useState<string[]>([]);
  const [revealText, setRevealText] = useState("");

  function deal(keepReplay = false) {
    const replay = keepReplay && replayRank ? JESSE_TOP_BLUNDERS.find((b) => b.rank === replayRank) : null;
    const next = replay
      ? replayBlunderHand({
          heroPos: replay.heroPos,
          heroHand: replay.heroHand,
          heroCardsExact: cardsForHand(replay.heroHand),
          board: parseRecordedBoard(replay.board).slice(0, replay.street === "flop" ? 3 : replay.street === "turn" ? 4 : replay.street === "river" ? 5 : 0),
          potType: replay.potType,
          street: replay.street ?? (replay.board ? "river" : "preflop"),
        })
      : startFullHand();
    setHand(next);
    setGrade(null);
    setPendingNext(null);
    setRevealed(false);
    setStreetLog([]);
    setRngRoll(rngOn ? rollHundred() : null);
  }

  useEffect(() => {
    deal(Boolean(replayRank));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayRank, rngOn]);

  const actions = useMemo(() => (hand && !grade ? fullHandActions(hand) : []), [hand, grade]);
  const rows = dockRows(actions);
  const showSpoilers = Boolean(grade) || revealed;

  async function act(heroAction: string) {
    if (!hand) return;
    let nextGrade: Grade;
    if (hand.street === "preflop" || (hand.street === "flop" && hand.nodeId && hand.board.length >= 3)) {
      const d = await api<{ grade: Grade }>("/api/drills", {
        method: "POST",
        body: JSON.stringify({ spot: toSpot(hand), heroAction: heroAction === "raise" && hand.spotType === "rfi" ? "raise" : heroAction, view: "exploit", table: "online_pool", rngRoll: rngOn ? rngRoll : null }),
      });
      nextGrade = d.grade;
    } else {
      nextGrade = gradeTurnRiver(hand, heroAction);
    }
    const advanced = applyHeroAction(hand, heroAction);
    setGrade(nextGrade);
    setPendingNext(advanced);
    setStreetLog((log) => [`${hand.street} ${hand.heroHand} ${heroAction} · ${nextGrade.evLossBb.toFixed(2)}bb`, ...log].slice(0, 8));
  }

  function continueHand() {
    if (!pendingNext) return;
    setHand(pendingNext);
    setGrade(null);
    setPendingNext(null);
    setRevealed(false);
    setRngRoll(rngOn ? rollHundred() : null);
  }

  if (!hand) return null;
  const shown =
    grade && pendingNext?.ended
      ? { ...pendingNext, heroCardsExact: hand.heroCardsExact, heroHand: hand.heroHand }
      : grade && pendingNext
        ? { ...hand, history: pendingNext.history, potBb: pendingNext.potBb }
        : hand;
  const handOver = Boolean(pendingNext?.ended);

  return (
    <div className="stack">
      <div className="action-strip history-strip">
        <p className="history-line">
          {shown.history.map((line, i, all) => (
            <span key={`${line}-${i}`} className={line.endsWith("Take action") ? "take" : ""}>
              {line}
              {i < all.length - 1 ? " · " : ""}
            </span>
          ))}
        </p>
        {!grade && !revealed && (
          <button
            className="btn"
            onClick={() => {
              setRevealed(true);
              if (hand.street === "preflop" || (hand.street === "flop" && hand.nodeId)) {
                api<{ benchmark: { rawFreqs?: Record<string, number>; freqs?: Record<string, number> } | null }>("/api/strategy", {
                  method: "POST",
                  body: JSON.stringify({ spot: toSpot(hand), view: "gto", pruneBelow3: prune }),
                })
                  .then((d) => {
                    const freqs = d.benchmark?.rawFreqs ?? d.benchmark?.freqs ?? {};
                    setRevealText(
                      Object.entries(freqs)
                        .filter(([, v]) => Number(v) > 0)
                        .map(([action, pct]) => `${action} ${Number(pct).toFixed(1)}%`)
                        .join(" · "),
                    );
                  })
                  .catch(() => undefined);
              } else {
                setRevealText("Turn and river reveals use the verified 25-35bb MDA line after you act.");
              }
            }}
          >
            Hint / Reveal
          </button>
        )}
      </div>
      <div className="table-badge table-online_pool">Full Hand · Pre → River</div>
      <PokerTable
        heroPos={shown.heroPos}
        villainPos={shown.villainPos}
        heroCards={shown.heroHand}
        heroCardsExact={shown.heroCardsExact}
        villainCardsExact={shown.villainCardsExact}
        stackBb={shown.stackBb}
        remainBb={shown.remainBb}
        potBb={shown.potBb}
        context={shown.context}
        board={shown.board}
        bets={shown.facingBetBb ? [{ pos: shown.villainPos, amount: shown.facingBetBb }] : []}
        rngRoll={rngOn ? rngRoll : null}
        showdown={Boolean(pendingNext?.showdown || (grade && handOver && pendingNext?.showdown))}
        foldedPositions={shown.foldedPositions}
      />
      {!grade && !hand.ended && (
        <div className="action-dock two-row">
          <div className="dock-row">
            {rows.passive.map((a) => (
              <button key={a} className={actionClass(a)} onClick={() => act(a)}>
                {fullHandActionLabel(a, hand.remainBb, hand.potBb)}
              </button>
            ))}
          </div>
          <div className="dock-row">
            {rows.aggressive.map((a) => (
              <button key={a} className={actionClass(a)} onClick={() => act(a)}>
                {fullHandActionLabel(a, hand.remainBb, hand.potBb)}
              </button>
            ))}
          </div>
        </div>
      )}
      {revealed && !grade && (
        <div className="card stack">
          <p className="tiny">{revealText || "Loading strategy…"}</p>
        </div>
      )}
      {grade && (
        <div className="card stack grade-card" style={{ textAlign: "center" }}>
          <div className={`grade-badge grade-${gradeLabel(grade).toLowerCase()}`}>{gradeLabel(grade)}</div>
          <p className="tiny">EV loss {grade.evLossBb.toFixed(2)}bb</p>
          <div className="why">{grade.why}</div>
          {handOver ? (
            <div className="row grade-actions" style={{ justifyContent: "center" }}>
              <button className="btn" onClick={() => deal(true)}>
                Repeat Hand
              </button>
              <button className="btn primary" onClick={() => deal(false)}>
                Next Hand
              </button>
            </div>
          ) : (
            <div className="row grade-actions" style={{ justifyContent: "center" }}>
              <button className="btn primary" onClick={continueHand}>
                Continue
              </button>
            </div>
          )}
        </div>
      )}
      {showSpoilers && streetLog.length > 0 && (
        <div className="tiny">{streetLog.join(" · ")}</div>
      )}
      {prune ? null : null}
    </div>
  );
}
