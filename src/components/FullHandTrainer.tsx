"use client";

import { useEffect, useMemo, useState } from "react";
import { ExploitFeedback } from "@/components/ExploitFeedback";
import { PokerTable } from "@/components/PokerTable";
import { api } from "@/lib/client";
import {
  applyHeroAction,
  fullHandActionLabel,
  fullHandActions,
  gradeTurnRiver,
  replayBlunderHand,
  startFullHand,
  startMultistreetHand,
  type FullHandState,
  type StreetGrade,
} from "@/lib/poker/fullHand";
import { MULTISTREET_SPOTS } from "@/lib/poker/multistreet";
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
    nodeId: hand.nodeId,
    street: hand.street === "preflop" || hand.street === "showdown" ? "preflop" : hand.street,
    board: hand.board,
    heroCardsExact: hand.heroCardsExact,
    villainCardsExact: hand.villainCardsExact,
    potBb: hand.potBb,
  };
}

export function FullHandTrainer({
  replayRank,
  prune,
  rngOn,
  autoNext = false,
  section = null,
  initialSpot = null,
  fromPreflop = false,
}: {
  replayRank?: number | null;
  prune: boolean;
  rngOn: boolean;
  autoNext?: boolean;
  section?: string | null;
  initialSpot?: string | null;
  fromPreflop?: boolean;
}) {
  const visibleSpots = MULTISTREET_SPOTS.filter((spot) => {
    if (section === "3bp") return spot.potType === "3-Bet Pot";
    if (section === "postflop") return spot.potType !== "3-Bet Pot";
    return true;
  });
  const [hand, setHand] = useState<FullHandState | null>(null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [pendingNext, setPendingNext] = useState<FullHandState | null>(null);
  const [rngRoll, setRngRoll] = useState<number | null>(null);
  const [streetLog, setStreetLog] = useState<string[]>([]);
  const [revealText, setRevealText] = useState("");
  const [scenario, setScenario] = useState<string>(initialSpot || (section === "3bp" || section === "postflop" ? MULTISTREET_SPOTS.find((spot) => (section === "3bp" ? spot.potType === "3-Bet Pot" : spot.potType !== "3-Bet Pot"))?.id ?? "classic" : "classic"));
  const [holdHand, setHoldHand] = useState(false);
  const [preflopPending, setPreflopPending] = useState(false);
  const [heroSeat, setHeroSeat] = useState<string>("");

  async function deal(keepReplay = false) {
    const replay = keepReplay && replayRank ? JESSE_TOP_BLUNDERS.find((b) => b.rank === replayRank) : null;
    if (replay) {
      const next = replayBlunderHand({
        heroPos: replay.heroPos,
        heroHand: replay.heroHand,
        heroCardsExact: cardsForHand(replay.heroHand),
        board: parseRecordedBoard(replay.board).slice(0, replay.street === "flop" ? 3 : replay.street === "turn" ? 4 : replay.street === "river" ? 5 : 0),
        potType: replay.potType,
        street: replay.street ?? (replay.board ? "river" : "preflop"),
      });
      setHand(next);
    } else if (scenario !== "classic") {
      const spot = MULTISTREET_SPOTS.find((row) => row.id === scenario) ?? MULTISTREET_SPOTS[0];
      if (fromPreflop && spot.potType === "3-Bet Pot" && !keepReplay) {
        const opener = spot.preflop.find(([, action]) => action === "raise")?.[0] ?? spot.seats[1];
        const threeBettor = spot.preflop.find(([, action]) => action === "3bet")?.[0] ?? spot.seats[0];
        const seat = heroSeat && spot.seats.includes(heroSeat as "SB") ? heroSeat : spot.seats[0];
        const heroIsOpener = seat === opener;
        const heroNode = spot.nodes.find((node) => node.actor === seat) ?? spot.nodes[0];
        const safe = await api<{ heroCardsExact: string[]; villainCardsExact: string[]; heroHand: string }>("/api/deal", {
          method: "POST",
          body: JSON.stringify({
            spot: {
              spotType: heroNode.spotType,
              heroPos: seat,
              villainPos: heroIsOpener ? threeBettor : opener,
              stackBb: spot.stackBb,
              format: "online",
              icmStage: "chip_ev",
              nodeId: heroNode.id,
              opener: heroNode.opener,
              heroPrior: heroNode.heroPrior === "check" ? "none" : heroNode.heroPrior,
            },
            prune,
          }),
        });
        setPreflopPending(true);
        setHand({
          scenario: "3bp",
          potType: "3BP",
          heroPos: seat,
          villainPos: heroIsOpener ? threeBettor : opener,
          stackBb: spot.stackBb,
          remainBb: spot.stackBb,
          potBb: heroIsOpener ? 8.5 : 3,
          street: "preflop",
          board: [],
          heroCardsExact: safe.heroCardsExact,
          villainCardsExact: safe.villainCardsExact,
          heroHand: safe.heroHand,
          history: [`${seat} Take action`],
          foldedPositions: [],
          facingBetBb: heroIsOpener ? 6.5 : 2,
          heroIsAggressor: false,
          heroIp: seat === spot.seats[1],
          flopCbet: false,
          flopCheckedThrough: false,
          turnBet: false,
          ended: false,
          showdown: false,
          endReason: "",
          spotType: heroIsOpener ? "facing_3bet" : "facing_rfi",
          context: `${spot.matchup} · 3-Bet Pot · ${spot.stackBb}bb · preflop`,
          multistreetId: spot.id,
        });
        setGrade(null);
        setPendingNext(null);
        setRevealed(false);
        setStreetLog([]);
        setRngRoll(rngOn ? rollHundred() : null);
        return;
      }
      setPreflopPending(false);
      const seat = heroSeat && spot.seats.includes(heroSeat as "SB") ? heroSeat : spot.seats[0];
      const first = spot.nodes.find((node) => node.actor === seat) ?? spot.nodes[0];
      const dealt = await api<{ heroCardsExact: string[]; villainCardsExact: string[]; heroHand: string }>("/api/deal", {
        method: "POST",
        body: JSON.stringify({
          spot: {
            spotType: first.spotType,
            heroPos: seat,
            villainPos: first.villainPos,
            stackBb: first.stackBb,
            format: "online",
            icmStage: "chip_ev",
            nodeId: first.id,
            opener: first.opener,
            heroPrior: first.heroPrior === "check" ? "none" : first.heroPrior,
          },
          prune,
        }),
      });
      setHand(startMultistreetHand(spot.id, seat, dealt));
    } else {
      setHand(startFullHand());
    }
    setGrade(null);
    setPendingNext(null);
    setRevealed(false);
    setStreetLog([]);
    setRngRoll(rngOn ? rollHundred() : null);
  }

  useEffect(() => {
    deal(Boolean(replayRank)).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayRank, rngOn, scenario, heroSeat, prune]);

  const actions = useMemo(() => (hand && !grade ? fullHandActions(hand) : []), [hand, grade]);
  const rows = dockRows(actions);
  const showSpoilers = Boolean(grade) || revealed;

  async function act(heroAction: string) {
    if (!hand) return;
    let nextGrade: Grade;
    if (preflopPending && hand.street === "preflop") {
      const d = await api<{ grade: Grade }>("/api/drills", {
        method: "POST",
        body: JSON.stringify({ spot: toSpot(hand), heroAction, view: "exploit", table: "online_pool", rngRoll: rngOn ? rngRoll : null }),
      });
      nextGrade = d.grade;
      const continues = heroAction === "call" || heroAction === "3bet";
      const spot = MULTISTREET_SPOTS.find((row) => row.id === hand.multistreetId);
      const advanced = continues && spot
        ? startMultistreetHand(spot.id, hand.heroPos, {
            heroCardsExact: hand.heroCardsExact ?? [],
            villainCardsExact: hand.villainCardsExact ?? [],
            heroHand: hand.heroHand,
          })
        : { ...hand, ended: true, history: [...hand.history, `${hand.heroPos} ${heroAction}`] };
      setGrade(nextGrade);
      setPendingNext(advanced);
      setStreetLog((log) => [`preflop ${hand.heroHand} ${heroAction} · ${nextGrade.evLossBb.toFixed(2)}bb`, ...log].slice(0, 8));
      return;
    }
    if (hand.multistreetId || hand.street === "preflop" || (hand.street === "flop" && hand.nodeId && hand.board.length >= 3)) {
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
    if (pendingNext.street !== "preflop") setPreflopPending(false);
    setHand(pendingNext);
    setGrade(null);
    setPendingNext(null);
    setRevealed(false);
    setRngRoll(rngOn ? rollHundred() : null);
  }

  useEffect(() => {
    if (!autoNext || holdHand || !grade || !pendingNext) return;
    const timer = window.setTimeout(() => {
      if (pendingNext.ended) deal(false).catch(() => undefined);
      else continueHand();
    }, 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoNext, holdHand, grade, pendingNext]);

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
              if (hand.multistreetId || hand.street === "preflop" || (hand.street === "flop" && hand.nodeId)) {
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
                setRevealText(hand.multistreetId ? "This node uses the verified GTO Wizard Study range-level baseline." : "Turn and river reveals use the verified 25-35bb MDA line after you act.");
              }
            }}
          >
            Hint / Reveal
          </button>
        )}
      </div>
      <div className="row">
        <button className={`chip ${scenario === "classic" ? "active" : ""}`} onClick={() => setScenario("classic")}>
          30bb Full Hand
        </button>
        {visibleSpots.map((spot) => (
          <button key={spot.id} className={`chip ${scenario === spot.id ? "active" : ""}`} onClick={() => { setScenario(spot.id); setHeroSeat(spot.seats[0]); }}>
            {spot.stackBb}bb {spot.potType}
          </button>
        ))}
      </div>
      {scenario !== "classic" && (
        <div className="row">
          {(MULTISTREET_SPOTS.find((spot) => spot.id === scenario)?.seats ?? []).map((seat) => (
            <button key={seat} className={`chip ${heroSeat === seat ? "active" : ""}`} onClick={() => setHeroSeat(seat)}>
              Hero {seat}
            </button>
          ))}
        </div>
      )}
      <div className="table-badge table-online_pool">{hand.multistreetId ? "Full Hand · Flop → River" : "Full Hand · Pre → River"}</div>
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
      {!grade && !revealed && <p className="tiny">Strategy stays hidden until you act or tap Hint / Reveal.</p>}
      {revealed && !grade && (
        <div className="card stack">
          <p className="tiny">{revealText || "Loading strategy…"}</p>
        </div>
      )}
      {grade && (
        <div
          className="card stack grade-card"
          style={{ textAlign: "center" }}
          onClick={() => {
            if (!autoNext) return;
            if (pendingNext?.ended) deal(false).catch(() => undefined);
            else continueHand();
          }}
        >
          <div className={`grade-badge grade-${gradeLabel(grade).toLowerCase()}`}>{gradeLabel(grade)}</div>
          <p className="tiny">EV loss {grade.evLossBb.toFixed(2)}bb</p>
          <ExploitFeedback
            poolNote={grade.why}
            gtoLine={`GTO baseline ${grade.gto ?? grade.recommended ?? ""}`}
          />
          <div className="why">{grade.why}</div>
          {autoNext && !holdHand ? <p className="tiny">Next hand in a moment. Tap to continue now.</p> : null}
          {handOver ? (
            <div className="row grade-actions" style={{ justifyContent: "center" }}>
              <button className="btn" onClick={(e) => { e.stopPropagation(); deal(true); }}>
                Repeat Hand
              </button>
              <button className="btn primary" onClick={(e) => { e.stopPropagation(); deal(false); }}>
                Next Hand
              </button>
              <button className="btn" onClick={(e) => { e.stopPropagation(); setHoldHand(true); }}>
                {holdHand ? "Paused on this hand" : "Pause on this hand"}
              </button>
            </div>
          ) : (
            <div className="row grade-actions" style={{ justifyContent: "center" }}>
              <button className="btn primary" onClick={(e) => { e.stopPropagation(); continueHand(); }}>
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
