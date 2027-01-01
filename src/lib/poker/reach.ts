import { buildMatrix, defaultConfig, type IcmStage, type Mix, type SpotSpec } from "./engine";
import { comboCount, HANDS_169 } from "./hands";
import { pruneMix } from "./gtow";
import { cardKey, fullDeck, handFromExact, parseCard, textureLabel, textureMatches, primaryBucket, type Card } from "./postflop";
import { multistreetNode, multistreetSpot } from "./multistreet";

export type ReachMap = Record<string, number>;

export type HeroPrior = "none" | "open" | "call" | "3bet" | "4bet" | "limp";

export type DealSpot = Omit<SpotSpec, "heroHand"> & {
  heroHand?: string;
  opener?: string;
  line?: "3bp" | "srp" | "limp";
  heroPrior?: HeroPrior;
  texture?: string;
};

const OPEN_ACTIONS = ["raise", "shove"];
const THREEBET_ACTIONS = ["3bet", "shove"];
const FOURBET_ACTIONS = ["4bet", "shove"];
const CALL_ACTIONS = ["call"];
const LIMP_ACTIONS = ["limp"];

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

const mixCache = new Map<string, Record<string, Mix>>();

function baselineMixes(spot: Omit<SpotSpec, "heroHand">, prune: boolean): Record<string, Mix> {
  const stage = (spot.icmStage ?? "chip_ev") as IcmStage;
  const key = [spot.spotType, spot.heroPos, spot.villainPos, spot.stackBb, spot.format ?? "online", stage, prune ? "1" : "0"].join("|");
  const cached = mixCache.get(key);
  if (cached) return cached;
  const cfg = { ...defaultConfig(spot.format ?? "online", spot.stackBb, stage), pruneBelow3: prune };
  const built = buildMatrix(spot, cfg);
  const icmOn = stage === "final_table" || stage === "uneven_ft" || stage === "bubble";
  const out: Record<string, Mix> = {};
  for (const cell of built) {
    const mix = icmOn ? cell.icmMix ?? cell.gtoMix ?? cell.mix : cell.gtoMix ?? cell.mix;
    out[cell.hand] = prune ? (pruneMix(mix) as Mix) : mix;
  }
  mixCache.set(key, out);
  return out;
}

function actionReach(mixes: Record<string, Mix>, actions: string[]): ReachMap {
  const reach: ReachMap = {};
  for (const hand of HANDS_169) {
    const mix = mixes[hand] ?? {};
    reach[hand] = actions.reduce((sum, action) => sum + (mix[action as keyof Mix] ?? 0), 0);
  }
  return reach;
}

function multiply(a: ReachMap, b: ReachMap): ReachMap {
  const out: ReachMap = {};
  for (const hand of HANDS_169) out[hand] = (a[hand] ?? 0) * (b[hand] ?? 0);
  return out;
}

function openSpot(heroPos: string, spot: DealSpot): Omit<SpotSpec, "heroHand"> {
  return {
    spotType: heroPos === "SB" ? "sb_bb" : "rfi",
    heroPos,
    villainPos: "BB",
    stackBb: spot.stackBb,
    format: spot.format ?? "online",
    icmStage: spot.icmStage ?? "chip_ev",
  };
}

function facingOpenSpot(heroPos: string, opener: string, spot: DealSpot): Omit<SpotSpec, "heroHand"> {
  return {
    spotType: "facing_rfi",
    heroPos,
    villainPos: opener,
    stackBb: spot.stackBb,
    format: spot.format ?? "online",
    icmStage: spot.icmStage ?? "chip_ev",
  };
}

function facingThreeBetSpot(heroPos: string, threeBettor: string, spot: DealSpot): Omit<SpotSpec, "heroHand"> {
  return {
    spotType: "facing_3bet",
    heroPos,
    villainPos: threeBettor,
    stackBb: spot.stackBb,
    format: spot.format ?? "online",
    icmStage: spot.icmStage ?? "chip_ev",
  };
}

function threeBetReachFor(spotId: string, seat: string, spot: DealSpot, prune: boolean): ReachMap | null {
  if (spotId === "3bp-co-btn-40bb-as8d3c") {
    if (seat === "BTN") return threeBetReach("BTN", "CO", spot, prune);
    if (seat === "CO") return multiply(openReach("CO", spot, prune), callThreeBetReach("CO", "BTN", spot, prune));
  }
  if (spotId === "3bp-btn-bb-30bb-jc9d6c") {
    if (seat === "BB") return threeBetReach("BB", "BTN", spot, prune);
    if (seat === "BTN") return multiply(openReach("BTN", spot, prune), callThreeBetReach("BTN", "BB", spot, prune));
  }
  if (spotId === "3bp-hj-btn-50bb-kdqh7s") {
    if (seat === "BTN") return threeBetReach("BTN", "HJ", spot, prune);
    if (seat === "HJ") return multiply(openReach("HJ", spot, prune), callThreeBetReach("HJ", "BTN", spot, prune));
  }
  if (spotId === "3bp-co-sb-25bb-9h6d4c") {
    if (seat === "SB") return threeBetReach("SB", "CO", spot, prune);
    if (seat === "CO") return multiply(openReach("CO", spot, prune), callThreeBetReach("CO", "SB", spot, prune));
  }
  return null;
}

function openReach(heroPos: string, spot: DealSpot, prune: boolean): ReachMap {
  return actionReach(baselineMixes(openSpot(heroPos, spot), prune), OPEN_ACTIONS);
}

function callReach(heroPos: string, opener: string, spot: DealSpot, prune: boolean): ReachMap {
  return actionReach(baselineMixes(facingOpenSpot(heroPos, opener, spot), prune), CALL_ACTIONS);
}

function callThreeBetReach(heroPos: string, threeBettor: string, spot: DealSpot, prune: boolean): ReachMap {
  return actionReach(baselineMixes(facingThreeBetSpot(heroPos, threeBettor, spot), prune), CALL_ACTIONS);
}

function threeBetReach(heroPos: string, opener: string, spot: DealSpot, prune: boolean): ReachMap {
  return actionReach(baselineMixes(facingOpenSpot(heroPos, opener, spot), prune), THREEBET_ACTIONS);
}

function inferPrior(spot: DealSpot): HeroPrior {
  if (spot.heroPrior) return spot.heroPrior;
  if (spot.spotType === "facing_3bet" || (spot.spotType as string) === "facing_4bet") {
    const opener = spot.opener ?? spot.heroPos;
    if (spot.heroPos === opener) return "open";
    return "none";
  }
  if (spot.spotType === "facing_rfi" && spot.heroPrior === "limp") return "limp";
  return "none";
}

function limpReach(spot: DealSpot, prune: boolean): ReachMap {
  return actionReach(baselineMixes(openSpot("SB", spot), prune), LIMP_ACTIONS);
}

function bbCheckVsLimpReach(spot: DealSpot, prune: boolean): ReachMap {
  return actionReach(
    baselineMixes(
      {
        spotType: "bb_iso",
        heroPos: "BB",
        villainPos: "SB",
        stackBb: spot.stackBb,
        format: spot.format ?? "online",
        icmStage: spot.icmStage ?? "chip_ev",
      },
      prune,
    ),
    ["check"],
  );
}

export function priorReach(spot: DealSpot, prune = true): ReachMap | null {
  const multi = multistreetNode(spot.nodeId);
  if (multi) {
    if (multi.spotId === "sb_vs_btn_35bb_3bp" && multi.heroPos === "SB") return threeBetReach("SB", "BTN", spot, prune);
    if (multi.spotId === "sb_vs_btn_35bb_3bp" && multi.heroPos === "BTN") {
      return multiply(openReach("BTN", spot, prune), callThreeBetReach("BTN", "SB", spot, prune));
    }
    if (multi.spotId === "sb_vs_bb_30bb_limp" && multi.heroPos === "SB") return limpReach(spot, prune);
    if (multi.spotId === "sb_vs_bb_30bb_limp" && multi.heroPos === "BB") return bbCheckVsLimpReach(spot, prune);
    if (multi.spotId === "btn_vs_bb_50bb_srp" && multi.heroPos === "BTN") return openReach("BTN", spot, prune);
    if (multi.spotId === "btn_vs_bb_50bb_srp" && multi.heroPos === "BB") return callReach("BB", "BTN", spot, prune);
    if (multi.spotId === "co_vs_bb_20bb_srp" && multi.heroPos === "CO") return openReach("CO", spot, prune);
    if (multi.spotId === "co_vs_bb_20bb_srp" && multi.heroPos === "BB") return callReach("BB", "CO", spot, prune);
    const expanded = threeBetReachFor(multi.spotId, multi.heroPos, spot, prune);
    if (expanded) return expanded;
  }
  if (spot.nodeId === "3bp_btn_cbet") {
    return threeBetReach("BTN", "CO", spot, prune);
  }
  if (spot.nodeId === "3bp_co_vs_cbet") {
    return multiply(openReach("CO", spot, prune), callThreeBetReach("CO", "BTN", spot, prune));
  }
  if (spot.nodeId === "srp_btn_cbet") {
    return openReach("BTN", spot, prune);
  }
  if (spot.nodeId === "srp_bb_vs_cbet") {
    return callReach("BB", "BTN", spot, prune);
  }
  if (spot.line === "3bp" && spot.heroPos === "CO" && !spot.nodeId) {
    return multiply(openReach("CO", spot, prune), callThreeBetReach("CO", "BTN", spot, prune));
  }
  if (spot.line === "3bp" && spot.heroPos === "BTN" && !spot.nodeId) {
    return threeBetReach("BTN", "CO", spot, prune);
  }
  if (spot.line === "srp" && spot.heroPos === "BB" && !spot.nodeId) {
    return callReach("BB", "BTN", spot, prune);
  }
  if (spot.line === "srp" && spot.heroPos === "BTN" && !spot.nodeId) {
    return openReach("BTN", spot, prune);
  }

  const prior = inferPrior(spot);
  const opener = spot.opener ?? (prior === "open" ? spot.heroPos : spot.villainPos);

  if (spot.spotType === "facing_rfi" && prior === "limp") {
    return actionReach(baselineMixes(openSpot(spot.heroPos, spot), prune), LIMP_ACTIONS);
  }
  if (prior === "none") return null;
  if (prior === "open") return openReach(spot.heroPos, spot, prune);
  if (prior === "call") return callReach(spot.heroPos, opener, spot, prune);
  if (prior === "3bet") return threeBetReach(spot.heroPos, opener, spot, prune);
  if (prior === "4bet") {
    return multiply(
      openReach(spot.heroPos, spot, prune),
      actionReach(baselineMixes(facingThreeBetSpot(spot.heroPos, spot.villainPos, spot), prune), FOURBET_ACTIONS),
    );
  }
  if (prior === "limp") {
    return actionReach(baselineMixes(openSpot(spot.heroPos, spot), prune), LIMP_ACTIONS);
  }
  if (spot.spotType === "cbet") return openReach(spot.heroPos, spot, prune);
  if (spot.spotType === "vs_cbet") return callReach(spot.heroPos, spot.villainPos, spot, prune);
  return null;
}

export function villainReach(spot: DealSpot, prune = true): ReachMap | null {
  const multi = multistreetNode(spot.nodeId);
  if (multi) {
    const villainSpot = { ...spot, heroPos: multi.villainPos, nodeId: multi.id };
    if (multi.spotId === "sb_vs_btn_35bb_3bp" && multi.villainPos === "SB") return threeBetReach("SB", "BTN", villainSpot, prune);
    if (multi.spotId === "sb_vs_btn_35bb_3bp" && multi.villainPos === "BTN") {
      return multiply(openReach("BTN", villainSpot, prune), callThreeBetReach("BTN", "SB", villainSpot, prune));
    }
    if (multi.spotId === "sb_vs_bb_30bb_limp" && multi.villainPos === "SB") return limpReach(villainSpot, prune);
    if (multi.spotId === "sb_vs_bb_30bb_limp" && multi.villainPos === "BB") return bbCheckVsLimpReach(villainSpot, prune);
    if (multi.spotId === "btn_vs_bb_50bb_srp" && multi.villainPos === "BTN") return openReach("BTN", villainSpot, prune);
    if (multi.spotId === "btn_vs_bb_50bb_srp" && multi.villainPos === "BB") return callReach("BB", "BTN", villainSpot, prune);
    if (multi.spotId === "co_vs_bb_20bb_srp" && multi.villainPos === "CO") return openReach("CO", villainSpot, prune);
    if (multi.spotId === "co_vs_bb_20bb_srp" && multi.villainPos === "BB") return callReach("BB", "CO", villainSpot, prune);
    const expanded = threeBetReachFor(multi.spotId, multi.villainPos, villainSpot, prune);
    if (expanded) return expanded;
  }
  if (spot.nodeId === "3bp_btn_cbet") {
    const opened = actionReach(baselineMixes(openSpot("CO", spot), prune), OPEN_ACTIONS);
    const called = actionReach(baselineMixes(facingThreeBetSpot("CO", "BTN", spot), prune), CALL_ACTIONS);
    return multiply(opened, called);
  }
  if (spot.nodeId === "3bp_co_vs_cbet") {
    return actionReach(baselineMixes(facingOpenSpot("BTN", "CO", spot), prune), THREEBET_ACTIONS);
  }
  if (spot.nodeId === "srp_btn_cbet") {
    return actionReach(baselineMixes(facingOpenSpot("BB", "BTN", spot), prune), CALL_ACTIONS);
  }
  if (spot.nodeId === "srp_bb_vs_cbet") {
    return actionReach(baselineMixes(openSpot("BTN", spot), prune), OPEN_ACTIONS);
  }
  return null;
}

export function handInReach(hand: string, reach: ReachMap | null): boolean {
  if (!reach) return true;
  return (reach[hand] ?? 0) > 0;
}

function combosByHand(deck: Card[]): Map<string, Card[][]> {
  const out = new Map<string, Card[][]>();
  for (let i = 0; i < deck.length; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      const pair = [deck[i], deck[j]];
      const hand = handFromExact(pair.map(cardKey));
      const list = out.get(hand);
      if (list) list.push(pair);
      else out.set(hand, [pair]);
    }
  }
  return out;
}

export function dealWeighted(reach: ReachMap | null, blocked: Card[] = []): Card[] {
  const blockedKeys = new Set(blocked.map(cardKey));
  const deck = fullDeck().filter((card) => !blockedKeys.has(cardKey(card)));
  if (!reach) {
    const shuffled = shuffle(deck);
    return [shuffled[0], shuffled[1]];
  }
  const combos = combosByHand(deck);
  const weighted = HANDS_169.map((hand) => ({
    hand,
    weight: comboCount(hand) * (reach[hand] ?? 0),
    combos: combos.get(hand) ?? [],
  })).filter((row) => row.weight > 0 && row.combos.length > 0);
  const total = weighted.reduce((sum, row) => sum + row.weight, 0);
  if (!total) {
    throw new Error("prior range has no remaining combos");
  }
  let pick = Math.random() * total;
  for (const row of weighted) {
    pick -= row.weight;
    if (pick <= 0) return shuffle(row.combos)[0];
  }
  return shuffle(weighted[weighted.length - 1].combos)[0];
}

export function dealForSpot(
  spot: DealSpot,
  prune = true,
  keep?: { board?: string[]; heroCardsExact?: string[]; villainCardsExact?: string[]; texture?: string },
) {
  if (keep?.heroCardsExact?.length === 2) {
    const board = keep.board ?? [];
    const parsed = board.map(parseCard).filter((card): card is Card => Boolean(card));
    return {
      heroCardsExact: keep.heroCardsExact,
      villainCardsExact: keep.villainCardsExact ?? [],
      heroHand: handFromExact(keep.heroCardsExact),
      board: board.length ? board : undefined,
      texture: parsed.length === 3 ? textureLabel(parsed) : undefined,
      reachApplied: false,
    };
  }

  const heroReach = priorReach(spot, prune);
  const villainPrior = villainReach(spot, prune);
  const multi = multistreetNode(spot.nodeId);
  if (multi) {
    const runout = multistreetSpot(multi.spotId);
    const blocked = [
      ...(runout ? [...(runout.board.flop.match(/.{2}/g) ?? []), runout.board.turn, runout.board.river] : multi.board),
    ]
      .map(parseCard)
      .filter((card): card is Card => Boolean(card));
    const boardCards = multi.board.map(parseCard).filter((card): card is Card => Boolean(card));
    const hero = dealWeighted(heroReach, blocked);
    const villain = dealWeighted(villainPrior, [...blocked, ...hero]);
    return {
      heroCardsExact: hero.map(cardKey),
      villainCardsExact: villain.map(cardKey),
      heroHand: handFromExact(hero.map(cardKey)),
      board: multi.board,
      texture: textureLabel(boardCards.slice(0, 3)),
      reachApplied: Boolean(heroReach),
    };
  }
  const want = keep?.texture ?? spot.texture;
  const attempts = spot.nodeId ? (want && want !== "all" ? 80 : 24) : 1;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const hero = dealWeighted(heroReach);
    const villain = dealWeighted(villainPrior, hero);
    if (!spot.nodeId) {
      return {
        heroCardsExact: hero.map(cardKey),
        villainCardsExact: villain.map(cardKey),
        heroHand: handFromExact(hero.map(cardKey)),
        reachApplied: Boolean(heroReach),
      };
    }
    const used = new Set([...hero, ...villain].map(cardKey));
    const rest = shuffle(fullDeck().filter((card) => !used.has(cardKey(card))));
    const boardCards = [rest[0], rest[1], rest[2]];
    if (spot.nodeId === "srp_bb_vs_cbet" && primaryBucket(boardCards) === "High 2") continue;
    if (want && want !== "all" && !textureMatches(boardCards, want)) continue;
    return {
      heroCardsExact: hero.map(cardKey),
      villainCardsExact: villain.map(cardKey),
      heroHand: handFromExact(hero.map(cardKey)),
      board: boardCards.map(cardKey),
      texture: textureLabel(boardCards),
      reachApplied: Boolean(heroReach),
    };
  }

  const hero = dealWeighted(heroReach);
  const villain = dealWeighted(villainPrior, hero);
  const used = new Set([...hero, ...villain].map(cardKey));
  const rest = shuffle(fullDeck().filter((card) => !used.has(cardKey(card))));
  const boardCards = [rest[0], rest[1], rest[2]];
  return {
    heroCardsExact: hero.map(cardKey),
    villainCardsExact: villain.map(cardKey),
    heroHand: handFromExact(hero.map(cardKey)),
    board: spot.nodeId ? boardCards.map(cardKey) : undefined,
    texture: spot.nodeId ? textureLabel(boardCards) : undefined,
    reachApplied: Boolean(heroReach),
  };
}

export function markReach<T extends { hand: string }>(cells: T[], reach: ReachMap | null) {
  return cells.map((cell) => ({
    ...cell,
    reach: reach ? reach[cell.hand] ?? 0 : 1,
    outOfRange: Boolean(reach) && (reach?.[cell.hand] ?? 0) <= 0,
  }));
}
