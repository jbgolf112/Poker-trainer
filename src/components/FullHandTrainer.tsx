"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { autoDelayMs, type AutoNewHand } from "@/lib/drillSettings";
import { isLiveTable, type TableKind } from "@/lib/poker/table";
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

function gradeLabel(grade: Grade) {
  if (grade.correct && grade.evLossBb <= 0) return "BEST MOVE";
  if (grade.correct) return "CORRECT";
  if (grade.evLossBb < 0.35) return "INACCURACY";
  return "BLUNDER";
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
  autoNewHand = "off",
  section = null,
  initialSpot = null,
  fromPreflop = false,
  streetOnly = false,
  table = "online_pool",
}: {
  replayRank?: number | null;
  prune: boolean;
  rngOn: boolean;
  autoNewHand?: AutoNewHand;
  section?: string | null;
  initialSpot?: string | null;
  fromPreflop?: boolean;
  streetOnly?: boolean;
  table?: TableKind;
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
  const [preflopPending, setPreflopPending] = useState(false);
  const [heroSeat, setHeroSeat] = useState<string>("");
  const [dealError, setDealError] = useState("");
  const [handSeq, setHandSeq] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const advancing = useRef(false);
  const advanceRef = useRef<() => void>(() => undefined);

  async function deal(keepReplay = false) {
    if (advancing.current) return;
    advancing.current = true;
    setDealError("");
    setCountdown(0);
    try {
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
        setHandSeq((n) => n + 1);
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
    setHandSeq((n) => n + 1);
    } catch (error) {
      setDealError(error instanceof Error ? error.message : "Could not deal the next hand");
    } finally {
      advancing.current = false;
    }
  }

  useEffect(() => {
    void deal(Boolean(replayRank));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayRank, rngOn, scenario, heroSeat, prune]);

  const actions = useMemo(() => (hand && !grade ? fullHandActions(hand) : []), [hand, grade]);
  const showSpoilers = Boolean(grade) || revealed;

  function finishStreet(next: FullHandState) {
    if (!streetOnly || next.ended) return next;
    return { ...next, ended: true, endReason: next.endReason || "Street complete" };
  }

  async function act(heroAction: string) {
    if (!hand || grade) return;
    try {
    let nextGrade: Grade;
    if (preflopPending && hand.street === "preflop") {
      const d = await api<{ grade: Grade }>("/api/drills", {
        method: "POST",
        body: JSON.stringify({ spot: toSpot(hand), heroAction, view: "exploit", table: "online_pool", rngRoll: rngOn ? rngRoll : null }),
      });
      nextGrade = d.grade;
      const continues = heroAction === "call" || heroAction === "3bet";
      const spot = MULTISTREET_SPOTS.find((row) => row.id === hand.multistreetId);
      const advanced = finishStreet(
        continues && spot
          ? startMultistreetHand(spot.id, hand.heroPos, {
              heroCardsExact: hand.heroCardsExact ?? [],
              villainCardsExact: hand.villainCardsExact ?? [],
              heroHand: hand.heroHand,
            })
          : { ...hand, ended: true, history: [...hand.history, `${hand.heroPos} ${heroAction}`] },
      );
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
    const advanced = finishStreet(applyHeroAction(hand, heroAction));
    setGrade(nextGrade);
    setPendingNext(advanced);
    setStreetLog((log) => [`${hand.street} ${hand.heroHand} ${heroAction} · ${nextGrade.evLossBb.toFixed(2)}bb`, ...log].slice(0, 8));
    } catch (error) {
      setDealError(error instanceof Error ? error.message : "Could not grade this action");
    }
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

  function advanceAfterGrade() {
    if (!pendingNext) return;
    if (pendingNext.ended) void deal(false);
    else continueHand();
  }
  advanceRef.current = advanceAfterGrade;

  useEffect(() => {
    if (autoNewHand === "off" || !grade || !pendingNext) return;
    const delay = pendingNext.ended ? autoDelayMs(autoNewHand) : Math.min(900, autoDelayMs(autoNewHand) || 900);
    const started = Date.now();
    setCountdown(autoNewHand === "3s" && pendingNext.ended ? 3 : 0);
    const tick = window.setInterval(() => {
      if (autoNewHand !== "3s" || !pendingNext.ended) return;
      setCountdown(Math.max(0, 3 - (Date.now() - started) / 1000));
    }, 100);
    const timer = window.setTimeout(() => advanceRef.current(), delay);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
    };
  }, [autoNewHand, grade, pendingNext, handSeq]);

  if (!hand) {
    return (
      <div className="stack">
        {dealError ? <div className="banner">{dealError}</div> : <p className="tiny">Dealing…</p>}
        <button type="button" className="btn start-btn" onClick={() => void deal(false)}>
          Deal hand
        </button>
      </div>
    );
  }
  const shown =
    grade && pendingNext?.ended
      ? { ...pendingNext, heroCardsExact: hand.heroCardsExact, heroHand: hand.heroHand }
      : grade && pendingNext
        ? { ...hand, history: pendingNext.history, potBb: pendingNext.potBb }
        : hand;
  const handOver = Boolean(pendingNext?.ended);

  const ring = Math.max(0, Math.round(100 - gradeSafe(grade)));
  const verdict = grade ? gradeLabel(grade) : "";

  return (
    <div className="trainer-stage full-hand" data-hand-seq={handSeq} data-hole={hand.heroCardsExact?.join(" ") ?? ""} data-street={hand.street}>
      <div className="timeline">
        {shown.history.map((line, i) => (
          <span key={`${line}-${i}`} className={line.endsWith("Take action") ? "take" : ""}>
            {line}
          </span>
        ))}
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
                setRevealText("Turn and river reveals use the verified MDA line after you act.");
              }
            }}
          >
            Hint
          </button>
        )}
      </div>
      {dealError ? <div className="banner">{dealError}</div> : null}
      <div className="seg wrap">
        <button className={scenario === "classic" ? "active" : ""} onClick={() => setScenario("classic")}>
          30bb Full Hand
        </button>
        {visibleSpots.map((spot) => (
          <button
            key={spot.id}
            className={scenario === spot.id ? "active" : ""}
            onClick={() => {
              setScenario(spot.id);
              setHeroSeat(spot.seats[0]);
            }}
          >
            {spot.stackBb}bb {spot.potType}
          </button>
        ))}
      </div>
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
        toCallBb={shown.facingBetBb}
        rngRoll={rngOn ? rngRoll : null}
        showdown={Boolean(pendingNext?.showdown || (grade && handOver && pendingNext?.showdown))}
        foldedPositions={shown.foldedPositions}
      />
      {!grade && !hand.ended && (
        <div className="action-dock trainer-dock">
          {actions.map((a) => (
            <button key={a} type="button" className={actionClass(a)} onClick={() => void act(a)}>
              {fullHandActionLabel(a, hand.remainBb, hand.potBb)}
            </button>
          ))}
        </div>
      )}
      {revealed && !grade && <p className="tiny">{revealText || "Loading strategy…"}</p>}
      {grade && (
        <div className="feedback-card">
          <div className="score-ring" style={{ ["--score" as string]: `${Math.max(8, ring)}%` }}>
            <div className="score-ring-inner">
              <strong>{ring}%</strong>
            </div>
          </div>
          <div>
            <div className={`verdict ${grade.correct ? "good" : grade.evLossBb < 0.35 ? "mid" : "bad"}`}>{verdict}</div>
            <p className="tiny">EV loss {grade.evLossBb.toFixed(2)}bb</p>
            <ExploitFeedback
              poolNote={isLiveTable(table) ? "Live line uses the labeled live heuristic, not a separate MDA sample." : grade.why}
              liveHabit={table === "live_hl" ? "High-limit live heuristic: fewer thin continues. Not an MDA count." : undefined}
              gtoLine={`GTO baseline ${grade.gto ?? grade.recommended ?? ""}`}
            />
            <div className="street-tabs">
              {["PREFLOP", "FLOP", "TURN", "RIVER"].map((street) => (
                <span key={street} className={hand.street.toUpperCase() === street ? "active" : ""}>
                  {street}
                </span>
              ))}
            </div>
          </div>
          <div className="feedback-actions">
            {handOver ? (
              <>
                <button type="button" className="btn" onClick={() => void deal(true)}>
                  ↻ REPEAT HAND
                </button>
                <button
                  type="button"
                  className="btn start-btn next-hand"
                  data-testid="next-hand"
                  onClick={() => void deal(false)}
                  style={autoNewHand === "3s" ? { ["--fill" as string]: `${Math.min(100, ((3 - countdown) / 3) * 100)}%` } : undefined}
                >
                  ▶▶ NEXT HAND{autoNewHand === "3s" ? ` · ${countdown.toFixed(1)}s` : ""}
                </button>
              </>
            ) : (
              <button type="button" className="btn start-btn" data-testid="continue-street" onClick={continueHand}>
                CONTINUE
              </button>
            )}
          </div>
        </div>
      )}
      {!grade && hand.ended && (
        <div className="feedback-actions">
          <button type="button" className="btn start-btn next-hand" data-testid="next-hand" onClick={() => void deal(false)}>
            ▶▶ NEXT HAND
          </button>
        </div>
      )}
      {showSpoilers && streetLog.length > 0 && <div className="tiny">{streetLog.join(" · ")}</div>}
    </div>
  );
}

function gradeSafe(grade: Grade | null) {
  return grade ? grade.evLossBb * 40 : 0;
}
