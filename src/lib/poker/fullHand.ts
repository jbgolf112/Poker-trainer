import { availableActions } from "./hands";
import { evaluateHand, pickWeighted, type HandStrength } from "./handStrength";
import { citeMda, mdaStreet, PREFLOP_25_35, type StreetPot } from "./mdaStreets";
import { cardKey, freqsForBoard, fullDeck, handFromExact, parseCard, postflopNode, textureLabel, type Card } from "./postflop";
import { MULTISTREET_SPOTS, multistreetNode, multistreetSpot, pickWeightedAction, type MultiStreetNode } from "./multistreet";

export type FullStreet = "preflop" | "flop" | "turn" | "river" | "showdown";
export type FullScenario = "3bp" | "srp";

export type FullHandState = {
  scenario: FullScenario;
  potType: StreetPot;
  heroPos: string;
  villainPos: string;
  stackBb: number;
  multistreetId?: string;
  nodeIndex?: number;
  remainBb: number;
  potBb: number;
  street: FullStreet;
  board: string[];
  heroCardsExact: string[];
  villainCardsExact: string[];
  heroHand: string;
  history: string[];
  foldedPositions: string[];
  facingBetBb: number;
  heroIsAggressor: boolean;
  heroIp: boolean;
  flopCbet: boolean;
  flopCheckedThrough: boolean;
  turnBet: boolean;
  ended: boolean;
  showdown: boolean;
  endReason: string;
  spotType: string;
  nodeId?: string;
  context: string;
};

export type StreetGrade = {
  correct: boolean;
  recommended: string;
  gto: string;
  exploit: string;
  evLossBb: number;
  why: string;
};

const ORDER = ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"];

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function remainingDeck(used: string[]): Card[] {
  const blocked = new Set(used);
  return shuffle(fullDeck().filter((card) => !blocked.has(cardKey(card))));
}

function dealTwo(blocked: Card[] = []): Card[] {
  const deck = remainingDeck(blocked.map(cardKey));
  return [deck[0], deck[1]];
}

export function startFullHand(scenario: FullScenario = Math.random() < 0.5 ? "3bp" : "srp", heroSeat?: string): FullHandState {
  if (scenario === "3bp") {
    const heroPos = heroSeat === "CO" || heroSeat === "BTN" ? heroSeat : Math.random() < 0.5 ? "BTN" : "CO";
    const villainPos = heroPos === "BTN" ? "CO" : "BTN";
    const heroCards = dealTwo();
    const villainCards = dealTwo(heroCards);
    const hero = { cards: heroCards };
    const villain = { cards: villainCards };
    const history =
      heroPos === "BTN"
        ? ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Raise 2", "BTN Take action"]
        : ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Take action"];
    return {
      scenario,
      potType: "3BP",
      heroPos,
      villainPos,
      stackBb: 30,
      remainBb: 30,
      potBb: heroPos === "BTN" ? 4.5 : 1.5,
      street: "preflop",
      board: [],
      heroCardsExact: hero.cards.map(cardKey),
      villainCardsExact: villain.cards.map(cardKey),
      heroHand: handFromExact(hero.cards.map(cardKey)),
      history,
      foldedPositions: heroPos === "BTN" ? ["UTG", "UTG+1", "LJ", "HJ"] : ["UTG", "UTG+1", "LJ", "HJ"],
      facingBetBb: heroPos === "BTN" ? 2 : 0,
      heroIsAggressor: false,
      heroIp: heroPos === "BTN",
      flopCbet: false,
      flopCheckedThrough: false,
      turnBet: false,
      ended: false,
      showdown: false,
      endReason: "",
      spotType: heroPos === "BTN" ? "facing_rfi" : "rfi",
      context: `CO vs BTN · 3-Bet Pot · 30bb`,
    };
  }
  const heroPos = heroSeat === "BB" || heroSeat === "BTN" ? heroSeat : Math.random() < 0.5 ? "BTN" : "BB";
  const villainPos = heroPos === "BTN" ? "BB" : "BTN";
  const heroCards = dealTwo();
  const villainCards = dealTwo(heroCards);
  const hero = { cards: heroCards };
  const villain = { cards: villainCards };
  return {
    scenario: "srp",
    potType: "SRP",
    heroPos,
    villainPos,
    stackBb: 30,
    remainBb: 30,
    potBb: heroPos === "BB" ? 4.5 : 1.5,
    street: "preflop",
    board: [],
    heroCardsExact: hero.cards.map(cardKey),
    villainCardsExact: villain.cards.map(cardKey),
    heroHand: handFromExact(hero.cards.map(cardKey)),
    history:
      heroPos === "BTN"
        ? ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Take action"]
        : ["UTG Fold", "UTG+1 Fold", "LJ Fold", "HJ Fold", "CO Fold", "BTN Raise 2", "SB Fold", "BB Take action"],
    foldedPositions: heroPos === "BB" ? ["UTG", "UTG+1", "LJ", "HJ", "CO", "SB"] : ["UTG", "UTG+1", "LJ", "HJ", "CO"],
    facingBetBb: heroPos === "BB" ? 2 : 0,
    heroIsAggressor: false,
    heroIp: heroPos === "BTN",
    flopCbet: false,
    flopCheckedThrough: false,
    turnBet: false,
    ended: false,
    showdown: false,
    endReason: "",
    spotType: heroPos === "BB" ? "facing_rfi" : "rfi",
    context: "BB vs BTN · SRP · 30bb",
  };
}

export function fullHandActions(hand: FullHandState): string[] {
  if (hand.ended || hand.street === "showdown") return [];
  if (hand.nodeId && multistreetNode(hand.nodeId)) return availableActions(hand.spotType as "cbet" | "vs_cbet", hand.nodeId);
  if (hand.street === "preflop") return availableActions(hand.spotType as "rfi" | "facing_rfi" | "facing_3bet");
  if (hand.street === "flop" && hand.nodeId) return availableActions(hand.spotType as "cbet" | "vs_cbet", hand.nodeId);
  if (hand.street === "flop" && !hand.heroIp && hand.facingBetBb <= 0) return ["check"];
  if (hand.facingBetBb > 0) return ["fold", "call", "raise", "shove"];
  return ["check", "bet_half", "bet_pot", "shove"];
}

export function fullHandActionLabel(action: string, remainBb: number, potBb: number): string {
  if (action === "bet_half") return `BET ${(potBb * 0.5).toFixed(1)}`;
  if (action === "bet_pot") return `BET ${potBb.toFixed(1)}`;
  if (action === "raise") return "RAISE";
  if (action === "shove") return `ALL-IN ${remainBb}`;
  if (action.startsWith("bet_")) return `BET ${action.slice(4)}`;
  if (action.startsWith("raise_")) return `RAISE ${action.slice(6)}`;
  if (action === "3bet") return "RAISE 5.5";
  if (action === "4bet") return "4-BET";
  if (action === "raise") return "RAISE";
  return action.toUpperCase();
}

function dealStreet(hand: FullHandState, count: number): string[] {
  const used = [...hand.heroCardsExact, ...hand.villainCardsExact, ...hand.board];
  return remainingDeck(used)
    .slice(0, count)
    .map(cardKey);
}

function withBoard(hand: FullHandState, extra: string[]): FullHandState {
  const board = [...hand.board, ...extra];
  const cards = board.map(parseCard).filter((c): c is Card => Boolean(c));
  return { ...hand, board, context: `${hand.context.split(" · ")[0]} · ${hand.potType === "3BP" ? "3-Bet Pot" : "SRP"} · 30bb · ${textureLabel(cards.slice(0, 3))}` };
}

function endHand(hand: FullHandState, reason: string, showdown: boolean): FullHandState {
  return {
    ...hand,
    ended: true,
    showdown,
    street: showdown ? "showdown" : hand.street,
    endReason: reason,
    history: [...hand.history.filter((line) => !line.endsWith("Take action")), reason],
  };
}

function studyFlopLine(hand: FullHandState): "3bp" | "srp" | null {
  const pair = [hand.heroPos, hand.villainPos].sort().join("-");
  if (hand.potType === "3BP" && pair === "BTN-CO") return "3bp";
  if (hand.potType === "SRP" && pair === "BB-BTN") return "srp";
  return null;
}

function ipCbetNodeId(hand: FullHandState) {
  return studyFlopLine(hand) === "3bp" ? "3bp_btn_cbet" : "srp_btn_cbet";
}

function oopVsCbetNodeId(hand: FullHandState) {
  return studyFlopLine(hand) === "3bp" ? "3bp_co_vs_cbet" : "srp_bb_vs_cbet";
}

function goFlop(hand: FullHandState): FullHandState {
  const flop = dealStreet(hand, 3);
  const next = withBoard(
    {
      ...hand,
      street: "flop",
      potBb: studyFlopLine(hand) === "3bp" ? 13.5 : studyFlopLine(hand) === "srp" ? 5.5 : hand.potBb + hand.facingBetBb,
      remainBb: hand.potType === "3BP" ? 24.5 : 28,
      facingBetBb: 0,
      history: [...hand.history.filter((line) => !line.endsWith("Take action"))],
    },
    flop,
  );
  if (!hand.heroIp) {
    return {
      ...next,
      history: [...next.history, `${hand.heroPos} Take action`],
      spotType: "cbet",
      nodeId: undefined,
    };
  }
  return {
    ...next,
    history: [...next.history, `${hand.villainPos} Check`, `${hand.heroPos} Take action`],
    spotType: "cbet",
    nodeId: studyFlopLine(hand) ? ipCbetNodeId(hand) : undefined,
  };
}

function villainCbetAfterCheck(hand: FullHandState): FullHandState {
  const line = studyFlopLine(hand);
  const node = line ? postflopNode(ipCbetNodeId(hand)) : null;
  const board = hand.board.map(parseCard).filter((c): c is Card => Boolean(c));
  const freqs = node ? freqsForBoard(node, board, false).raw : null;
  const checkPct = freqs ? Number(freqs.check ?? 12) : 100 - mdaStreet(hand.potType === "3BP" ? "3BP" : "SRP", "flop_cbet", "IP").pct.cbet;
  const bet = line === "3bp" ? 3.4 : line === "srp" ? 1.4 : Number((hand.potBb * 0.5).toFixed(1));
  if (Math.random() * 100 < checkPct) {
    return continueAfterCall({
      ...hand,
      flopCheckedThrough: true,
      history: [...hand.history, `${hand.villainPos} Check`],
    });
  }
  return {
    ...hand,
    facingBetBb: bet,
    flopCbet: true,
    potBb: hand.potBb + bet,
    history: [...hand.history, `${hand.villainPos} Bet ${bet}`, `${hand.heroPos} Take action`],
    spotType: "vs_cbet",
    nodeId: line ? oopVsCbetNodeId(hand) : undefined,
  };
}

function strengthOf(hand: FullHandState, who: "hero" | "villain"): HandStrength {
  return evaluateHand(who === "hero" ? hand.heroCardsExact : hand.villainCardsExact, hand.board);
}

function afterVillainCheck(hand: FullHandState, heroAlreadyChecked: boolean): FullHandState {
  const checked = { ...hand, history: [...hand.history, `${hand.villainPos} Check`] };
  if (heroAlreadyChecked) return continueAfterCall(checked);
  return { ...checked, history: [...checked.history, `${hand.heroPos} Take action`] };
}

function villainTurnRiver(hand: FullHandState, street: "turn" | "river", heroAlreadyChecked = false): FullHandState {
  const pos = hand.heroIp ? "OOP" : "IP";
  const villain = strengthOf(hand, "villain");
  if (street === "turn") {
    if (hand.flopCheckedThrough) {
      const cell = mdaStreet(hand.potType, "turn_delayed_cbet", pos);
      const bet = villain.score >= 0.55 || Math.random() * 100 < cell.pct.bet;
      if (bet && (villain.score >= 0.4 || Math.random() * 100 < cell.pct.bet)) {
        const size = Number((hand.potBb * 0.55).toFixed(1));
        return {
          ...hand,
          facingBetBb: size,
          turnBet: true,
          potBb: hand.potBb + size,
          history: [...hand.history, `${hand.villainPos} Bet ${size}`, `${hand.heroPos} Take action`],
        };
      }
      return afterVillainCheck(hand, heroAlreadyChecked);
    }
    const cell = mdaStreet(hand.potType, "turn_barrel", pos);
    const barrel = villain.score >= 0.58 || (villain.score >= 0.38 && Math.random() * 100 < cell.pct.barrel);
    if (barrel) {
      const size = Number((hand.potBb * 0.6).toFixed(1));
      return {
        ...hand,
        facingBetBb: size,
        turnBet: true,
        potBb: hand.potBb + size,
        history: [...hand.history, `${hand.villainPos} Bet ${size}`, `${hand.heroPos} Take action`],
      };
    }
    return afterVillainCheck(hand, heroAlreadyChecked);
  }
  if (hand.turnBet || hand.flopCbet) {
    const cell = mdaStreet(hand.potType, "river_triple_barrel", pos);
    const barrel = villain.score >= 0.62 || (villain.score >= 0.4 && Math.random() * 100 < cell.pct.bet);
    if (barrel) {
      const size = Number((hand.potBb * 0.65).toFixed(1));
      return {
        ...hand,
        facingBetBb: size,
        potBb: hand.potBb + size,
        history: [...hand.history, `${hand.villainPos} Bet ${size}`, `${hand.heroPos} Take action`],
      };
    }
  }
  return afterVillainCheck(hand, heroAlreadyChecked);
}

function respondToHeroBet(hand: FullHandState, street: "flop" | "turn" | "river", size: number): FullHandState {
  const villain = strengthOf(hand, "villain");
  const pos = hand.heroIp ? "OOP" : "IP";
  let foldPct = 45;
  if (street === "flop") {
    foldPct = mdaStreet(hand.potType, "fold_to_flop_cbet", pos).pct.fold;
  } else if (street === "turn") {
    const stat = hand.flopCheckedThrough ? "fold_to_turn_delayed_cbet" : "fold_to_turn_barrel";
    foldPct = mdaStreet(hand.potType, stat, pos).pct.fold;
  } else {
    foldPct = mdaStreet(hand.potType, "fold_to_river_triple_barrel", pos).pct.fold;
  }
  const fold = villain.score < 0.42 && Math.random() * 100 < foldPct + (0.42 - villain.score) * 40;
  if (fold) {
    return endHand(
      { ...hand, potBb: hand.potBb + size, history: [...hand.history, `${hand.heroPos} Bet ${size}`, `${hand.villainPos} Fold`] },
      `${hand.villainPos} folds`,
      false,
    );
  }
  return {
    ...hand,
    potBb: hand.potBb + size * 2,
    facingBetBb: 0,
    history: [...hand.history, `${hand.heroPos} Bet ${size}`, `${hand.villainPos} Call`],
  };
}

export function gradeTurnRiver(hand: FullHandState, action: string): StreetGrade {
  const hero = strengthOf(hand, "hero");
  const pos = hand.heroIp ? "IP" : "OOP";
  const facing = hand.facingBetBb > 0;
  let recommended = "check";
  let why = "";
  if (hand.street === "flop") {
    if (!hand.heroIp && !facing) {
      recommended = "check";
      why = "GTO Wizard 30bb flop reports have the out-of-position player check first.";
    } else if (facing) {
      const cell = mdaStreet(hand.potType, "fold_to_flop_cbet", pos);
      recommended = hero.score >= 0.7 ? "raise" : hero.score >= 0.42 ? "call" : "fold";
      why = `${citeMda(hand.potType, "fold_to_flop_cbet", pos)} Hero has ${hero.label}. Pool folds ${cell.pct.fold}% here.`;
    } else {
      const cell = mdaStreet(hand.potType, "flop_cbet", pos);
      recommended = hero.score >= 0.5 ? (action.startsWith("bet") || action === "shove" ? action : "bet_half") : "check";
      why = `${citeMda(hand.potType, "flop_cbet", pos)} Hero has ${hero.label}. Pool c-bets ${cell.pct.cbet}% here.`;
    }
  } else if (hand.street === "turn") {
    if (facing) {
      const stat = hand.flopCheckedThrough ? "fold_to_turn_delayed_cbet" : "fold_to_turn_barrel";
      const cell = mdaStreet(hand.potType, stat, pos);
      recommended = hero.score >= 0.7 ? "raise" : hero.score >= 0.42 ? "call" : "fold";
      why = `${citeMda(hand.potType, stat, pos)} Hero has ${hero.label}. Pool folds ${cell.pct.fold}% here, so ${hero.score >= 0.42 ? "continue with made hands and strong draws" : "air and weak pairs fold"}.`;
    } else {
      const stat = hand.flopCheckedThrough ? "turn_delayed_cbet" : "turn_barrel";
      const cell = mdaStreet(hand.potType, stat, pos);
      const betFreq = cell.pct.barrel ?? cell.pct.bet ?? 50;
      recommended = hero.score >= 0.55 || (hero.score >= 0.4 && betFreq >= 50) ? (action.startsWith("bet") || action === "shove" ? action : "bet_half") : "check";
      if (hero.score < 0.38) recommended = "check";
      why = `${citeMda(hand.potType, stat, pos)} Hero has ${hero.label}. Value and strong draws barrel; missed air checks more often than this pool's ${betFreq}% stab frequency.`;
    }
  } else if (facing) {
    const cell = mdaStreet(hand.potType, "fold_to_river_triple_barrel", pos);
    recommended = hero.score >= 0.78 ? "raise" : hero.score >= 0.48 ? "call" : "fold";
    why = `${citeMda(hand.potType, "fold_to_river_triple_barrel", pos)} Hero has ${hero.label}. Pool folds ${cell.pct.fold}% to river barrels, so bluff-catchers continue and air folds.`;
  } else {
    const cell = mdaStreet(hand.potType, "river_triple_barrel", pos);
    const betFreq = cell.pct.barrel ?? cell.pct.bet ?? 50;
    recommended = hero.score >= 0.6 ? (action.startsWith("bet") || action === "shove" ? action : "bet_half") : "check";
    why = `${citeMda(hand.potType, "river_triple_barrel", pos)} Hero has ${hero.label}. Pool barrels ${betFreq}% here. Thin value bets print because this pool still calls ${100 - (mdaStreet(hand.potType, "fold_to_river_triple_barrel", hand.heroIp ? "OOP" : "IP").pct.fold)}% ; missed draws give up.`;
  }
  const aggressive = action.startsWith("bet") || action === "raise" || action === "shove";
  const recAgg = recommended.startsWith("bet") || recommended === "raise" || recommended === "shove";
  const correct = action === recommended || (aggressive && recAgg) || (action === "call" && recommended === "call") || (action === "check" && recommended === "check") || (action === "fold" && recommended === "fold");
  return {
    correct,
    recommended,
    gto: recommended,
    exploit: recommended,
    evLossBb: correct ? 0 : hero.score >= 0.7 || hero.score <= 0.28 ? 1.1 : 0.45,
    why,
  };
}

function continueAfterCall(hand: FullHandState): FullHandState {
  if (hand.street === "flop") {
    const turn = dealStreet(hand, 1);
    const next = withBoard({ ...hand, street: "turn", facingBetBb: 0, history: hand.history.filter((l) => !l.endsWith("Take action")) }, turn);
    return hand.heroIp ? villainTurnRiver(next, "turn") : { ...next, history: [...next.history, `${hand.heroPos} Take action`] };
  }
  if (hand.street === "turn") {
    const river = dealStreet(hand, 1);
    const next = withBoard({ ...hand, street: "river", facingBetBb: 0, history: hand.history.filter((l) => !l.endsWith("Take action")) }, river);
    return hand.heroIp ? villainTurnRiver(next, "river") : { ...next, history: [...next.history, `${hand.heroPos} Take action`] };
  }
  return endHand(hand, "Showdown", true);
}

function boardForStreet(spotId: string, street: "flop" | "turn" | "river"): string[] {
  const spot = multistreetSpot(spotId);
  if (!spot) return [];
  const flop = spot.board.flop.match(/.{2}/g) ?? [];
  if (street === "flop") return flop;
  if (street === "turn") return [...flop, spot.board.turn];
  return [...flop, spot.board.turn, spot.board.river];
}

function actionText(seat: string, action: string, node: MultiStreetNode) {
  if (action === "fold") return `${seat} Fold`;
  if (action === "call") return `${seat} Call`;
  if (action === "check") return `${seat} Check`;
  if (action === "shove") return `${seat} All-in ${node.remainBb}`;
  if (action.startsWith("bet_")) return `${seat} Bet ${action.slice(4)}`;
  if (action.startsWith("raise_")) return `${seat} Raise ${action.slice(6)}`;
  return `${seat} ${action}`;
}

function heroToAct(hand: FullHandState, node: MultiStreetNode, index: number): FullHandState {
  return {
    ...hand,
    street: node.street,
    board: boardForStreet(node.spotId, node.street),
    potBb: node.potBb,
    remainBb: node.remainBb,
    facingBetBb: node.facingBetBb ?? 0,
    spotType: node.spotType,
    nodeId: node.id,
    nodeIndex: index,
    history: [...hand.history.filter((line) => !line.endsWith("Take action")), `${hand.heroPos} Take action`],
    context: node.context,
  };
}

function advanceMultistreet(hand: FullHandState, fromIndex: number): FullHandState {
  const spot = multistreetSpot(hand.multistreetId);
  if (!spot) return endHand(hand, "Verified line complete", true);
  for (let i = fromIndex; i < spot.nodes.length; i++) {
    const node = spot.nodes[i];
    if (node.actor === hand.heroPos) return heroToAct(hand, node, i);
    const villainAction = pickWeightedAction(node.freqs);
    const nextHistory = [...hand.history.filter((line) => !line.endsWith("Take action")), actionText(node.actor, villainAction, node)];
    if (villainAction === "fold") {
      return endHand({ ...hand, history: nextHistory, street: node.street, board: boardForStreet(node.spotId, node.street) }, `${node.actor} folds`, false);
    }
    if (!node.continueActions.includes(villainAction)) {
      return endHand(
        { ...hand, history: nextHistory, street: node.street, board: boardForStreet(node.spotId, node.street), potBb: node.potBb },
        "Line leaves the verified tree",
        villainAction === "shove" || villainAction === "call",
      );
    }
    hand = { ...hand, history: nextHistory, street: node.street, board: boardForStreet(node.spotId, node.street), potBb: node.potBb };
  }
  return endHand(hand, "Showdown", true);
}

export function startMultistreetHand(
  spotId: string,
  heroPos: string,
  cards: { heroCardsExact: string[]; villainCardsExact: string[]; heroHand: string },
): FullHandState {
  const spot = multistreetSpot(spotId) ?? MULTISTREET_SPOTS[0];
  const heroIp = heroPos === "BTN" || heroPos === "CO" || (spot.id === "sb_vs_bb_30bb_limp" && heroPos === "BB");
  const villainPos = spot.seats[0] === heroPos ? spot.seats[1] : spot.seats[0];
  const started: FullHandState = {
    scenario: spot.potType === "3-Bet Pot" ? "3bp" : "srp",
    potType: spot.potType === "3-Bet Pot" ? "3BP" : "SRP",
    heroPos,
    villainPos,
    stackBb: spot.stackBb,
    remainBb: spot.nodes[0].remainBb,
    potBb: spot.nodes[0].potBb,
    street: "flop",
    board: boardForStreet(spot.id, "flop"),
    heroCardsExact: cards.heroCardsExact,
    villainCardsExact: cards.villainCardsExact,
    heroHand: cards.heroHand,
    history: spot.nodes[0].history.filter((line) => !line.endsWith("Take action")),
    foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"].filter((pos) => pos !== heroPos && pos !== villainPos),
    facingBetBb: 0,
    heroIsAggressor: heroPos !== "BB" && heroPos !== "SB" ? true : spot.potType === "3-Bet Pot" && heroPos === "SB",
    heroIp,
    flopCbet: false,
    flopCheckedThrough: false,
    turnBet: false,
    ended: false,
    showdown: false,
    endReason: "",
    spotType: "cbet",
    context: `${spot.matchup} · ${spot.potType} · ${spot.stackBb}bb`,
    multistreetId: spot.id,
    nodeIndex: 0,
  };
  return advanceMultistreet(started, 0);
}

function applyMultistreetAction(hand: FullHandState, action: string): FullHandState {
  const spot = multistreetSpot(hand.multistreetId);
  const index = hand.nodeIndex ?? 0;
  const node = spot?.nodes[index];
  if (!spot || !node) return endHand(hand, "Verified line complete", true);
  const cleaned = {
    ...hand,
    history: [...hand.history.filter((line) => !line.endsWith("Take action")), actionText(hand.heroPos, action, node)],
    street: node.street,
    board: boardForStreet(spot.id, node.street),
    potBb: node.potBb,
  };
  if (action === "fold") return endHand(cleaned, "Hero folds", false);
  if (!node.continueActions.includes(action)) {
    return endHand(cleaned, action === "shove" || action === "call" ? "Showdown" : "Line leaves the verified tree", action === "shove" || action === "call");
  }
  return advanceMultistreet(cleaned, index + 1);
}

export function applyHeroAction(hand: FullHandState, action: string): FullHandState {
  if (hand.multistreetId) return applyMultistreetAction(hand, action);
  const cleaned = { ...hand, history: hand.history.filter((line) => !line.endsWith("Take action")) };
  if (hand.street === "preflop") {
    if (action === "fold") return endHand({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} Fold`] }, "Hero folds", false);
    if (hand.scenario === "3bp" && hand.heroPos === "CO" && (action === "raise" || action === "shove")) {
      const pool = PREFLOP_25_35.btnVsCo;
      const roll = Math.random() * 100;
      const foldPct = pool.pct.fold;
      const callPct = pool.pct.call;
      if (roll < foldPct) {
        return endHand({ ...cleaned, history: [...cleaned.history, "CO Raise 2", "BTN Fold", "SB Fold", "BB Fold"] }, "BTN folds", false);
      }
      if (roll < foldPct + callPct) {
        return goFlop({
          ...cleaned,
          scenario: "srp",
          potType: "SRP",
          heroIsAggressor: true,
          history: [...cleaned.history, "CO Raise 2", "BTN Call", "SB Fold", "BB Fold"],
          foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "SB", "BB"],
        });
      }
      return {
        ...cleaned,
        spotType: "facing_3bet",
        potBb: 8.5,
        facingBetBb: 5.5,
        remainBb: 28,
        history: [...cleaned.history, "CO Raise 2", "BTN Raise 5.5", "SB Fold", "BB Fold", "CO Take action"],
        foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "SB", "BB"],
      };
    }
    if (hand.scenario === "3bp" && hand.heroPos === "BTN" && (action === "3bet" || action === "raise" || action === "shove")) {
      const foldPct = PREFLOP_25_35.coVsBtn3bet.pct.fold;
      if (Math.random() * 100 < foldPct) {
        return endHand({ ...cleaned, history: [...cleaned.history, "BTN Raise 5.5", "CO Fold"] }, "CO folds to the 3-bet", false);
      }
      return goFlop({
        ...cleaned,
        heroIsAggressor: true,
        history: [...cleaned.history, "BTN Raise 5.5", "SB Fold", "BB Fold", "CO Call"],
        foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "SB", "BB"],
      });
    }
    if (hand.spotType === "facing_3bet" && action === "call") {
      const study = (hand.heroPos === "CO" && hand.villainPos === "BTN") || (hand.heroPos === "BTN" && hand.villainPos === "CO");
      return goFlop({
        ...cleaned,
        heroIsAggressor: false,
        potType: "3BP",
        scenario: study ? "3bp" : hand.scenario,
        potBb: study ? 13.5 : hand.potBb + hand.facingBetBb,
        facingBetBb: 0,
        history: [...cleaned.history, `${hand.heroPos} Call`],
        foldedPositions: hand.foldedPositions,
      });
    }
    if (hand.scenario === "srp" && hand.heroPos === "BTN" && (action === "raise" || action === "shove")) {
      const pool = PREFLOP_25_35.bbVsBtn;
      const roll = Math.random() * 100;
      const foldPct = pool.pct.fold;
      const callPct = pool.pct.call;
      if (roll < foldPct) {
        return endHand({ ...cleaned, history: [...cleaned.history, "BTN Raise 2", "SB Fold", "BB Fold"] }, "Blinds fold", false);
      }
      if (roll >= foldPct + callPct) {
        return {
          ...cleaned,
          scenario: "3bp",
          potType: "3BP",
          spotType: "facing_3bet",
          villainPos: "BB",
          potBb: 8.5,
          facingBetBb: 5.5,
          remainBb: 28,
          history: [...cleaned.history, "BTN Raise 2", "SB Fold", "BB Raise 5.5", "BTN Take action"],
          foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "CO", "SB"],
        };
      }
      return goFlop({
        ...cleaned,
        heroIsAggressor: true,
        history: [...cleaned.history, "BTN Raise 2", "SB Fold", "BB Call"],
        foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "CO", "SB"],
      });
    }
    if (hand.scenario === "srp" && hand.heroPos === "BB" && action === "call") {
      return goFlop({
        ...cleaned,
        heroIsAggressor: false,
        history: [...cleaned.history, "BB Call"],
        foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "CO", "SB"],
      });
    }
    if (hand.scenario === "3bp" && hand.heroPos === "BTN" && action === "call") {
      return goFlop({
        ...cleaned,
        scenario: "srp",
        potType: "SRP",
        heroIsAggressor: false,
        history: [...cleaned.history, "BTN Call", "SB Fold", "BB Fold"],
        foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "SB", "BB"],
      });
    }
    if (hand.heroPos === "BB" && (action === "3bet" || action === "raise" || action === "shove")) {
      const foldPct = PREFLOP_25_35.btnVsBb3bet.pct.fold;
      if (Math.random() * 100 < foldPct) {
        return endHand({ ...cleaned, history: [...cleaned.history, "BB Raise 5.5", "BTN Fold"] }, "BTN folds to the 3-bet", false);
      }
      return goFlop({
        ...cleaned,
        scenario: "3bp",
        potType: "3BP",
        heroIsAggressor: true,
        heroIp: false,
        potBb: 11.5,
        facingBetBb: 0,
        history: [...cleaned.history, "BB Raise 5.5", "BTN Call"],
        foldedPositions: ["UTG", "UTG+1", "LJ", "HJ", "CO", "SB"],
      });
    }
    if (action === "call" || action === "limp" || action === "check") {
      return endHand({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} ${action}`] }, "Hand ends preflop", false);
    }
    return endHand({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} ${action}`] }, "Hand ends preflop", false);
  }

  if (action === "fold") return endHand({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} Fold`] }, "Hero folds", false);

  if (hand.street === "flop" && !hand.heroIp && action === "check" && !hand.nodeId?.includes("vs_cbet")) {
    return villainCbetAfterCheck({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} Check`] });
  }

  if (action === "check") {
    if (!hand.heroIp) {
      const street = hand.street === "turn" || hand.street === "river" ? hand.street : "turn";
      return villainTurnRiver({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} Check`] }, street, true);
    }
    return continueAfterCall({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} Check`] });
  }

  if (action === "call") {
    const next = {
      ...cleaned,
      potBb: hand.potBb + hand.facingBetBb,
      facingBetBb: 0,
      history: [...cleaned.history, `${hand.heroPos} Call`],
    };
    return continueAfterCall(next);
  }

  const size = action === "shove" ? hand.remainBb : action === "bet_pot" ? hand.potBb : action === "bet_half" || action === "raise" ? Number((hand.potBb * 0.55).toFixed(1)) : Number(action.split("_")[1] || hand.potBb * 0.5);
  if (action === "shove") {
    const villain = strengthOf(hand, "villain");
    if (villain.score < 0.7) return endHand({ ...cleaned, history: [...cleaned.history, `${hand.heroPos} All-in`, `${hand.villainPos} Fold`] }, `${hand.villainPos} folds`, false);
    return endHand({ ...cleaned, potBb: hand.potBb + hand.remainBb * 2, history: [...cleaned.history, `${hand.heroPos} All-in`, `${hand.villainPos} Call`] }, "Showdown", true);
  }
  const street = hand.street === "flop" || hand.street === "turn" || hand.street === "river" ? hand.street : "flop";
  const afterBet = respondToHeroBet({ ...cleaned, history: [...cleaned.history] }, street, size);
  if (afterBet.ended) return afterBet;
  return continueAfterCall(afterBet);
}

export function replayBlunderHand(input: {
  heroPos: string;
  heroHand: string;
  heroCardsExact: string[];
  board: string[];
  potType: string;
  street: FullStreet;
}): FullHandState {
  const villainPos = input.heroPos === "BB" ? "BTN" : input.heroPos === "BTN" ? "BB" : "BTN";
  const used = [...input.heroCardsExact, ...input.board];
  const villain = remainingDeck(used).slice(0, 2).map(cardKey);
  return {
    scenario: input.potType.includes("3") ? "3bp" : "srp",
    potType: input.potType.includes("3") ? "3BP" : "SRP",
    heroPos: input.heroPos === "UTG1" ? "UTG+1" : input.heroPos,
    villainPos,
    stackBb: 30,
    remainBb: 24.5,
    potBb: input.board.length >= 3 ? (input.potType.includes("3") ? 13.5 : 5.5) : 1.5,
    street: input.street,
    board: input.board,
    heroCardsExact: input.heroCardsExact,
    villainCardsExact: villain,
    heroHand: input.heroHand,
    history: [`${input.heroPos} replay`, `${input.heroPos} Take action`],
    foldedPositions: ORDER.filter((pos) => pos !== (input.heroPos === "UTG1" ? "UTG+1" : input.heroPos) && pos !== villainPos),
    facingBetBb: input.street === "preflop" ? 0 : 0,
    heroIsAggressor: true,
    heroIp: input.heroPos === "BTN",
    flopCbet: input.board.length >= 3,
    flopCheckedThrough: false,
    turnBet: input.board.length >= 4,
    ended: false,
    showdown: false,
    endReason: "",
    spotType: input.street === "preflop" ? "rfi" : "cbet",
    context: `${input.heroPos} · ${input.potType} · replay · 30bb study depth`,
  };
}

export { pickWeighted };
