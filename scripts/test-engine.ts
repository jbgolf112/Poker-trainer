import { parseHandHistory, parseLiveDictation, splitHands, inferHeroDecision } from "../src/lib/poker/parser";
import { malmuthHarville } from "../src/lib/poker/icm";
import { facing3bet, mdaMeta, onlineLocks } from "../src/lib/poker/mda";
import { defaultConfig, gradeDecision, buildMatrix, strategyForView } from "../src/lib/poker/engine";
import {
  aggregateRange,
  buildVerifiedRange,
  GTOW_BENCHMARKS,
  matchBenchmark,
  openingReach,
  pruneFreqs,
} from "../src/lib/poker/gtow";
import { TOP_POOL_EXPLOITS } from "../src/lib/poker/exploits";
import { nearestVerifiedStack, VERIFIED_STACKS } from "../src/lib/poker/stacks";
import { parseHand } from "../src/lib/poker/hands";
import { actionFromRoll, isMixedHand } from "../src/lib/poker/rng";
import { classifyFlop, freqsForBoard, handFromExact, parseCard, postflopNode, postflopQueue, POSTFLOP_NODES, textureLabel } from "../src/lib/poker/postflop";
import { inRange, rangeComboPct, PREFLOP_RANGES } from "../src/lib/poker/ranges";
import { dealForSpot, dealWeighted, handInReach, priorReach } from "../src/lib/poker/reach";
import { stacksForIcm } from "../src/lib/poker/stacks";
import { MDA_25_35, PREFLOP_25_35 } from "../src/lib/poker/mdaStreets";
import { applyHeroAction, replayBlunderHand, startFullHand } from "../src/lib/poker/fullHand";
import { cardsForHand, JESSE_TOP_BLUNDERS, JESSE_TOTALS } from "../src/lib/poker/jesseLeaks";
import { drillHref, fastFoldHistory, walkStudyTree } from "../src/lib/poker/studyTree";
import { buildStudyPayload, sliderBaselines } from "../src/lib/poker/studyNode";
import { evaluateHand } from "../src/lib/poker/handStrength";
import { MULTISTREET_SPOTS, exampleMixFor, multistreetNode, pruneMultiFreqs } from "../src/lib/poker/multistreet";
import { gradeMistake, TOURNAMENT_MISTAKES } from "../src/lib/poker/tournamentMistakes";
import { poolForMultistreet } from "../src/lib/poker/multistreetPool";
import { villainReach } from "../src/lib/poker/reach";
import { startMultistreetHand } from "../src/lib/poker/fullHand";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const meta = mdaMeta();
assert((meta.counts as { hands_parsed_total: number }).hands_parsed_total === 10288800, "MDA hand count");
assert((meta.counts as { hands_seen_total: number }).hands_seen_total === 10309952, "MDA hands seen");
assert((meta.counts as { tournaments_total: number }).tournaments_total === 6874, "MDA tournament count");
assert(((meta.counts as { rooms: string[] }).rooms ?? []).length === 12, "MDA room count");

const f3 = facing3bet("15-40bb");
assert(f3 && f3.n === 607682, `fold to 3bet n ${f3?.n}`);
assert(f3 && Math.abs(f3.pct.fold - 53.18) < 0.02, `fold pct ${f3?.pct.fold}`);
assert(f3 && Math.abs(f3.pct["4bet"] - 1.72) < 0.02, `4bet pct ${f3?.pct["4bet"]}`);

const locks = onlineLocks(28);
assert(Math.abs(locks.foldTo3bet - 53.18) < 0.05, "locks fold");
assert(locks.nFoldTo3bet === 607682, "locks n");

assert(parseHand("AhJd") === "AJo" || parseHand("Ah Jd") === "AJo", "parse cards");
assert(parseHand("AJo") === "AJo", "parse AJo");

const live = parseLiveDictation("25bb, tight HJ opens 3x, I'm BTN with AJo, called flop K72r");
assert(live.stackBb === 25, "live stack");
assert(live.heroSeat === "BTN", `hero seat ${live.heroSeat}`);
assert(live.heroCards === "AJo", `cards ${live.heroCards}`);
assert(live.villainSeat === "HJ", `villain ${live.villainSeat}`);

const ps = `PokerStars Hand #1001: Tournament #55, $10+$1 USD Hold'em No Limit - Level I (50/100) - 2026/12/01 12:00:00 ET
Table '55 1' 8-max Seat #1 is the button
Seat 1: VillainBtn (2800 in chips)
Seat 2: Hero (3000 in chips)
Seat 3: VillainBB (2500 in chips)
Seat 4: VillainUTG (3100 in chips)
Hero: posts small blind 50
VillainBB: posts big blind 100
*** HOLE CARDS ***
Dealt to Hero [Ah 5h]
VillainUTG: folds
VillainBtn: raises 150 to 250
Hero: folds
*** SUMMARY ***
Total pot 400`;

const wpn = ps.replace("PokerStars Hand", "Game Hand").replace("PokerStars", "Winning Poker Network");
const coin = ps.replace("PokerStars Hand", "CoinPoker Hand");

for (const raw of [ps, wpn, coin]) {
  const parsed = parseHandHistory(raw, "Hero");
  assert(parsed, "parsed hand");
  assert(parsed!.heroCards === "A5s", `cards ${parsed!.heroCards}`);
  assert(parsed!.blinds.bb === 100, "bb");
  const d = inferHeroDecision(parsed!);
  assert(d.heroAction === "fold", `action ${d.heroAction}`);
}

assert(splitHands(ps + "\n\n" + ps).length === 2, "split");

const eq = malmuthHarville([50, 30, 20], [0.5, 0.3, 0.2]);
assert(eq[0] > eq[1] && eq[1] > eq[2], "ICM order");
assert(Math.abs(eq.reduce((a, b) => a + b, 0) - 1) < 1e-6, "ICM sum");

const cfg = defaultConfig("online", 28, "chip_ev");
const grade = gradeDecision(
  { spotType: "facing_rfi", heroPos: "BTN", villainPos: "CO", heroHand: "A5s", stackBb: 28, format: "online", icmStage: "chip_ev" },
  "fold",
  cfg,
);
assert(grade.why.includes("n="), `why cites n: ${grade.why}`);
assert(grade.why.includes("53.5") || grade.why.includes("folds"), `why cites fold freq: ${grade.why}`);

for (const b of GTOW_BENCHMARKS) {
  const range = buildVerifiedRange(b);
  const eligible = b.weighting === "reach" ? openingReach(b.stackBb, b.heroPos) : undefined;
  const agg = aggregateRange(range, eligible).pct;
  for (const [action, pct] of Object.entries(b.freqs)) {
    const got = agg[action] ?? 0;
    assert(Math.abs(got - (pct ?? 0)) < 0.15, `${b.id} ${action} ${got} vs ${pct}`);
  }
  const matched = matchBenchmark({
    spotType: b.spotType,
    heroPos: b.heroPos,
    villainPos: b.villainPos,
    stackBb: b.stackBb,
    icmStage: b.icm,
  });
  assert(matched?.id === b.id, `match ${b.id}`);
}

const sb = GTOW_BENCHMARKS.find((b) => b.id === "20-sb-chipev")!;
const matrix = buildMatrix(
  { spotType: "sb_bb", heroPos: "SB", villainPos: "BB", stackBb: 20, format: "online", icmStage: "chip_ev" },
  defaultConfig("online", 20, "chip_ev"),
);
assert(matrix.length === 169, "matrix size");
assert(GTOW_BENCHMARKS.length === 81, `benchmark count ${GTOW_BENCHMARKS.length}`);
assert(VERIFIED_STACKS[0] === 4 && VERIFIED_STACKS[VERIFIED_STACKS.length - 1] === 100, "stack span 4-100");
assert(nearestVerifiedStack(4) === 4 && nearestVerifiedStack(100) === 100 && nearestVerifiedStack(12) === 10, "nearest stack");
assert(matchBenchmark({ spotType: "rfi", heroPos: "UTG", villainPos: "BB", stackBb: 4, icmStage: "chip_ev" })?.freqs.shove === 28.2, "4bb UTG shove");
assert(matchBenchmark({ spotType: "sb_bb", heroPos: "SB", villainPos: "BB", stackBb: 4, icmStage: "chip_ev" })?.freqs.raise === 0.4, "4bb SB raise");
assert(matchBenchmark({ spotType: "rfi", heroPos: "UTG", villainPos: "BB", stackBb: 9, icmStage: "chip_ev" })?.freqs.raise === 1.8, "9bb UTG raise");
assert(matchBenchmark({ spotType: "rfi", heroPos: "UTG", villainPos: "BB", stackBb: 10, icmStage: "final_table" })?.freqs.fold === 85.5, "10bb FT UTG fold");
assert(matchBenchmark({ spotType: "sb_bb", heroPos: "SB", villainPos: "BB", stackBb: 10, icmStage: "final_table" })?.freqs.shove === 77.1, "10bb FT SB shove");
const pruned4sb = pruneFreqs({ fold: 20.2, limp: 0.0, raise: 0.4, shove: 79.4 });
assert(pruned4sb.raise == null && Math.abs((pruned4sb.shove ?? 0) - 79.8) < 0.001, `4bb SB prune ${JSON.stringify(pruned4sb)}`);
const pruned9utg = pruneFreqs({ fold: 81.9, raise: 1.8, shove: 16.3 });
assert(pruned9utg.raise == null && Math.abs((pruned9utg.fold ?? 0) - 83.7) < 0.001, `9bb UTG prune ${JSON.stringify(pruned9utg)}`);
assert(TOP_POOL_EXPLOITS.length === 5, "five featured exploits");
assert(defaultConfig("online", 20, "chip_ev").pruneBelow3 === true, "prune default on");
assert(sb.freqs.limp === 54.2, "published limp");
assert(matchBenchmark({ spotType: "rfi", heroPos: "UTG", villainPos: "BB", stackBb: 10, icmStage: "chip_ev" })?.freqs.shove === 12.5, "10bb UTG shove");
assert(matchBenchmark({ spotType: "sb_bb", heroPos: "SB", villainPos: "BB", stackBb: 25, icmStage: "bubble" })?.freqs.limp === 77.7, "25bb bubble SB limp");
assert(matchBenchmark({ spotType: "rfi", heroPos: "BTN", villainPos: "BB", stackBb: 40, icmStage: "final_table" })?.freqs.raise === 46.6, "40bb FT BTN raise");
assert(matchBenchmark({ spotType: "facing_3bet", heroPos: "CO", villainPos: "BTN", stackBb: 100, icmStage: "chip_ev" })?.freqs["4bet"] === 16.1, "100bb CO 4bet");

const ft = buildMatrix(
  { spotType: "sb_bb", heroPos: "SB", villainPos: "BB", stackBb: 20, format: "online", icmStage: "final_table" },
  defaultConfig("online", 20, "final_table"),
);
const ftDiff = strategyForView(ft, "diff", "icm");
assert(ftDiff.some((c) => c.shifted), "FT diff marks exploit shifts against the ICM baseline");
const ftMatch = matchBenchmark({
  spotType: "sb_bb",
  heroPos: "SB",
  villainPos: "BB",
  stackBb: 20,
  icmStage: "final_table",
});
assert(ftMatch?.freqs.shove === 37.3 && ftMatch.freqs.limp === 27.8, "FT SB verified shove and limp");

assert(actionFromRoll({ fold: 0.7, raise: 0.3 }, 10) === "fold", "rng low roll folds");
assert(actionFromRoll({ fold: 0.7, raise: 0.3 }, 90) === "raise", "rng high roll raises");
assert(isMixedHand({ fold: 0.7, raise: 0.3 }), "mixed hand");
assert(!isMixedHand({ fold: 1 }), "pure hand");
const gtoGrade = gradeDecision(
  { spotType: "facing_rfi", heroPos: "BTN", villainPos: "CO", heroHand: "A5s", stackBb: 28, format: "online", icmStage: "chip_ev" },
  "fold",
  cfg,
  { view: "gto" },
);
assert(gtoGrade.recommended === gtoGrade.gto, "gto table grades against gto");

assert(POSTFLOP_NODES.length === 4, "four 30bb postflop nodes");
assert(postflopNode("3bp_btn_cbet")?.overall["bet_3.4"] === 78.9, "3bp BTN 3.4bb cbet");
assert(postflopNode("3bp_co_vs_cbet")?.overall.fold === 37 && postflopNode("3bp_co_vs_cbet")?.overall["raise_8.5"] === 24.2, "CO vs 3.4");
assert(postflopNode("srp_btn_cbet")?.overall["bet_1.4"] === 48.7, "SRP BTN 1.4");
assert(postflopNode("srp_bb_vs_cbet")?.overall.fold === 42, "BB vs 1.4 fold");
const aceDry = ["Ah", "Kd", "7c"].map((c) => parseCard(c)!);
assert(textureLabel(aceDry) === "A-high dry", `ace dry ${textureLabel(aceDry)}`);
assert(classifyFlop(["Kh", "Kd", "2c"].map((c) => parseCard(c)!)).pairing === "Paired", "paired flop");
assert(classifyFlop(["Ah", "7h", "2h"].map((c) => parseCard(c)!)).suits === "Monotone", "monotone flop");
const pairedBtn = freqsForBoard(postflopNode("srp_btn_cbet")!, ["Kh", "Kd", "2c"].map((c) => parseCard(c)!), false);
assert(pairedBtn.bucket === "Paired" && pairedBtn.raw["bet_1.4"] === 86.5, "SRP paired uses report bucket");
const postGrade = gradeDecision(
  {
    spotType: "cbet",
    heroPos: "BTN",
    villainPos: "CO",
    heroHand: "AJo",
    stackBb: 30,
    format: "online",
    icmStage: "chip_ev",
    nodeId: "3bp_btn_cbet",
    board: ["Ah", "Kd", "7c"],
    texture: "A-high dry",
  },
  "bet_3.4",
  defaultConfig("online", 30, "chip_ev"),
  { view: "gto" },
);
assert(postGrade.why.includes("1,755-flop"), "postflop why cites report");
assert(postGrade.mix["bet_3.4"] === 0.792, `A-high dry 3.4 ${postGrade.mix["bet_3.4"]}`);

assert(rangeComboPct(PREFLOP_RANGES.btn_open) > 40 && rangeComboPct(PREFLOP_RANGES.btn_open) < 50, `BTN open ${rangeComboPct(PREFLOP_RANGES.btn_open)}`);
assert(rangeComboPct(PREFLOP_RANGES.bb_defend_vs_btn) > 50 && rangeComboPct(PREFLOP_RANGES.bb_defend_vs_btn) < 62, `BB defend ${rangeComboPct(PREFLOP_RANGES.bb_defend_vs_btn)}`);
assert(!inRange("95o", "btn_3bet_vs_co") && !inRange("72o", "btn_3bet_vs_co"), "3bp range excludes trash");
for (let i = 0; i < 20; i++) {
  const dealt = dealForSpot({
    spotType: "cbet",
    heroPos: "BTN",
    villainPos: "CO",
    stackBb: 30,
    format: "online",
    icmStage: "chip_ev",
    nodeId: "3bp_btn_cbet",
  });
  const reach = priorReach({
    spotType: "cbet",
    heroPos: "BTN",
    villainPos: "CO",
    stackBb: 30,
    format: "online",
    icmStage: "chip_ev",
    nodeId: "3bp_btn_cbet",
  });
  assert(handInReach(dealt.heroHand, reach), `BTN 3bp dealt ${dealt.heroHand}`);
}
assert(MDA_25_35.SRP.turn_barrel.IP.pct.barrel === 53.49 && MDA_25_35.SRP.turn_barrel.IP.n === 97330, "SRP IP turn barrel 25-35bb");
assert(PREFLOP_25_35.bbVsBtn.pct.fold === 36.82 && PREFLOP_25_35.bbVsBtn.n === 92705, "BB vs BTN 25-35bb");
assert(PREFLOP_25_35.btnVsBb3bet.pct.fold === 64.69 && PREFLOP_25_35.btnVsBb3bet.n === 15521, "BTN vs BB 3-bet 25-35bb");
assert(MDA_25_35["3BP"].river_triple_barrel.ALL.pct.bet === 65.16, "3BP river triple barrel");
assert(evaluateHand(["Ah", "Ad"], ["Kh", "9d", "6c"]).overpair, "AA overpair on K96");
const full = startFullHand("3bp", "BTN");
assert(full.heroCardsExact.length === 2 && full.heroHand.length >= 2, `full hand BTN dealt ${full.heroHand}`);
assert(full.villainCardsExact.length === 2, "full hand villain cards");
const coOpen = startFullHand("3bp", "CO");
assert(coOpen.heroCardsExact.length === 2, `full hand CO ${coOpen.heroHand}`);
assert(full.foldedPositions.join(",") === "UTG,UTG+1,LJ,HJ", "BTN 3bp keeps BTN/SB/BB live");
let fullSawOffRange = false;
for (let i = 0; i < 400; i++) {
  const started = startFullHand(i % 2 === 0 ? "3bp" : "srp");
  if (!inRange(started.heroHand, "btn_3bet_vs_co") && !inRange(started.heroHand, "co_call_vs_btn_3bet") && !inRange(started.heroHand, "btn_open")) {
    fullSawOffRange = true;
    break;
  }
}
assert(fullSawOffRange, "full hand first decision deals from the full deck");
assert(JESSE_TOTALS.hands === 7548 && JESSE_TOTALS.evLossBb === 777.2, "Jesse totals");
assert(JESSE_TOP_BLUNDERS[0].heroHand === "AA" && JESSE_TOP_BLUNDERS[0].evLossBb === 31.24, "top blunder AA");

const openTree = walkStudyTree([], 10, "chip_ev");
assert(openTree.current?.seat === "UTG", "study tree starts at UTG");
const folded = fastFoldHistory([], 10, "chip_ev");
assert(folded.length === 1 && folded[0].action === "fold", "fast-fold locks the current seat");
const afterUtg = walkStudyTree(folded, 10, "chip_ev");
assert(afterUtg.current?.seat === "UTG+1", "folding UTG opens UTG+1");
const branched = walkStudyTree([{ seat: "UTG", action: "raise", street: "preflop" }], 10, "chip_ev");
assert(branched.current?.seat === "UTG+1" && branched.current.spotType === "facing_rfi", "UTG raise opens UTG+1 facing the open");

const utg10 = buildStudyPayload({ stackBb: 10, icm: "chip_ev", table: "gto", prune: false, history: [], texture: "all" });
assert(utg10.columns[0]?.actions.some((a) => a.id === "fold" && a.freq === 83.1), "10bb UTG GTO fold 83.1");

const line30 = [
  { seat: "UTG", action: "fold", street: "preflop" as const },
  { seat: "UTG+1", action: "fold", street: "preflop" as const },
  { seat: "LJ", action: "fold", street: "preflop" as const },
  { seat: "HJ", action: "fold", street: "preflop" as const },
  { seat: "CO", action: "raise", street: "preflop" as const },
  { seat: "BTN", action: "3bet", street: "preflop" as const },
  { seat: "SB", action: "fold", street: "preflop" as const },
  { seat: "BB", action: "fold", street: "preflop" as const },
  { seat: "CO", action: "call", street: "preflop" as const },
  { seat: "CO", action: "check", street: "flop" as const },
];
const flop30 = buildStudyPayload({ stackBb: 30, icm: "chip_ev", table: "gto", prune: false, history: line30, texture: "all" });
assert(flop30.flopLine === "3bp", "30bb 3bp line reaches the flop");
assert(flop30.current?.nodeId === "3bp_btn_cbet", "BTN c-bet column opens after CO check");
assert(flop30.freqs["bet_3.4"] === 78.9, `3bp all-flops bet 3.4 ${flop30.freqs["bet_3.4"]}`);
const flopAce = buildStudyPayload({ stackBb: 30, icm: "chip_ev", table: "gto", prune: false, history: line30, texture: "a_high" });
assert(flopAce.freqs["bet_3.4"] === 79.2, `A-high 3bp bet 3.4 ${flopAce.freqs["bet_3.4"]}`);
const flopPruned = buildStudyPayload({ stackBb: 30, icm: "chip_ev", table: "gto", prune: true, history: line30, texture: "monotone" });
const bet34 = flopPruned.columns.at(-1)?.actions.find((a) => a.id === "bet_3.4");
assert(bet34?.freq === 84, `pruned tree keeps exact 84.0 flop report ${bet34?.freq}`);
const flopAdjust = buildStudyPayload({
  stackBb: 30,
  icm: "chip_ev",
  table: "gto",
  prune: false,
  history: line30,
  texture: "all",
  locks: { bbFoldVsBtn: 70, foldTo3bet: 54.02, ipCbet: 78.22, foldToTurnBarrel: 43.47 },
  baselineLocks: { bbFoldVsBtn: 36.82, foldTo3bet: 54.02, ipCbet: 78.22, foldToTurnBarrel: 43.47 },
});
assert(flopAdjust.adjusted && flopAdjust.rangeDelta.includes("no frequency change"), "unrelated slider still labels the adjustment");

const pool = sliderBaselines(30, "chip_ev");
assert(pool.pool.bbFoldVsBtn === 36.82 && pool.pool.nBbFold === 92705, "30bb pool BB fold vs BTN");
assert(pool.pool.foldTo3bet === 54.02 && pool.pool.nFoldTo3bet === 11802, "30bb pool CO fold vs BTN 3-bet");
assert(pool.gto.foldTo3bet === 33.2, "30bb GTO CO fold vs BTN 3-bet");

const btnOpen = buildStudyPayload({
  stackBb: 50,
  icm: "chip_ev",
  table: "gto",
  prune: false,
  history: [
    { seat: "UTG", action: "fold", street: "preflop" },
    { seat: "UTG+1", action: "fold", street: "preflop" },
    { seat: "LJ", action: "fold", street: "preflop" },
    { seat: "HJ", action: "fold", street: "preflop" },
    { seat: "CO", action: "fold", street: "preflop" },
  ],
  texture: "all",
});
assert(btnOpen.current?.seat === "BTN", "fast path reaches BTN");
const widened = buildStudyPayload({
  stackBb: 50,
  icm: "chip_ev",
  table: "gto",
  prune: false,
  history: [
    { seat: "UTG", action: "fold", street: "preflop" },
    { seat: "UTG+1", action: "fold", street: "preflop" },
    { seat: "LJ", action: "fold", street: "preflop" },
    { seat: "HJ", action: "fold", street: "preflop" },
    { seat: "CO", action: "fold", street: "preflop" },
  ],
  texture: "all",
  locks: { bbFoldVsBtn: 70, foldTo3bet: 40, ipCbet: 70, foldToTurnBarrel: 40 },
  baselineLocks: { bbFoldVsBtn: 11.3, foldTo3bet: 42.3, ipCbet: 88, foldToTurnBarrel: 41.31 },
});
assert(widened.adjusted && widened.adjustmentLabel === "Interactive Exploit Adjustment", "slider move is labeled exploit adjustment");
assert(widened.flips.length > 0, "widened steal flips borderline hands");
assert(btnOpen.drillHref?.includes("drill=1") && btnOpen.drillHref.includes("hero=BTN"), "drill this spot href");

function assertDownstreamDeals(label: string, spot: Parameters<typeof priorReach>[0], deals = 200) {
  const reach = priorReach(spot, true);
  assert(reach, `${label} has a prior range`);
  for (const trash of ["72o", "94o", "J3o"]) {
    assert((reach?.[trash] ?? 0) <= 0 || handInReach(trash, reach), `${label} trash bookkeeping`);
    if ((reach?.[trash] ?? 0) <= 0) {
      for (let i = 0; i < 12; i++) {
        const cards = dealWeighted(reach);
        const hand = handFromExact(cards.map((card) => `${card.rank}${card.suit}`));
        assert(hand !== trash, `${label} dealt ${trash}`);
      }
    }
  }
  for (let i = 0; i < deals; i++) {
    const cards = dealWeighted(reach);
    const hand = handFromExact(cards.map((card) => `${card.rank}${card.suit}`));
    assert(handInReach(hand, reach), `${label} dealt out of range ${hand}`);
  }
}

function assertFirstActDeals(label: string, spot: Parameters<typeof priorReach>[0], deals = 40) {
  assert(priorReach(spot, true) == null, `${label} is first-to-act`);
  for (let i = 0; i < deals; i++) {
    const dealt = dealForSpot(spot, true);
    assert(dealt.heroCardsExact.length === 2, `${label} dealt two cards`);
  }
}

const downstream: Array<{ label: string; spot: Parameters<typeof priorReach>[0] }> = [];
for (const bench of GTOW_BENCHMARKS) {
  const icmStage = bench.icm === "final_table" ? "final_table" : bench.icm === "bubble" ? "bubble" : "chip_ev";
  const spot = {
    spotType: bench.spotType,
    heroPos: bench.heroPos,
    villainPos: bench.villainPos,
    stackBb: bench.stackBb,
    format: "online" as const,
    icmStage: icmStage as "chip_ev" | "final_table" | "bubble",
    opener: bench.spotType === "facing_3bet" ? bench.heroPos : undefined,
    heroPrior: bench.spotType === "facing_3bet" ? ("open" as const) : ("none" as const),
  };
  if (bench.spotType === "facing_3bet") downstream.push({ label: `queue ${bench.id}`, spot });
  else assertFirstActDeals(`queue ${bench.id}`, spot);
}

for (const icm of ["chip_ev", "final_table", "bubble"] as const) {
  for (const stackBb of stacksForIcm(icm)) {
    for (const heroPos of ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"]) {
      downstream.push({
        label: `${icm} ${stackBb}bb ${heroPos} facing 3bet`,
        spot: {
          spotType: "facing_3bet",
          heroPos,
          villainPos: heroPos === "BTN" ? "BB" : "BTN",
          stackBb,
          format: "online",
          icmStage: icm,
          opener: heroPos,
          heroPrior: "open",
        },
      });
      assertFirstActDeals(`${icm} ${stackBb}bb ${heroPos} rfi`, {
        spotType: heroPos === "SB" ? "sb_bb" : "rfi",
        heroPos,
        villainPos: "BB",
        stackBb,
        format: "online",
        icmStage: icm,
        heroPrior: "none",
      });
    }
    downstream.push({
      label: `${icm} ${stackBb}bb BTN facing 4bet`,
      spot: {
        spotType: "facing_3bet",
        heroPos: "BTN",
        villainPos: "CO",
        stackBb,
        format: "online",
        icmStage: icm,
        opener: "CO",
        heroPrior: "3bet",
      },
    });
    downstream.push({
      label: `${icm} ${stackBb}bb CO squeeze call`,
      spot: {
        spotType: "facing_3bet",
        heroPos: "CO",
        villainPos: "BTN",
        stackBb,
        format: "online",
        icmStage: icm,
        opener: "HJ",
        heroPrior: "call",
      },
    });
    downstream.push({
      label: `${icm} ${stackBb}bb SB limp vs iso`,
      spot: {
        spotType: "facing_rfi",
        heroPos: "SB",
        villainPos: "BB",
        stackBb,
        format: "online",
        icmStage: icm,
        opener: "BB",
        heroPrior: "limp",
      },
    });
  }
}

for (const node of postflopQueue("online", "chip_ev")) {
  downstream.push({
    label: `practice ${node.nodeId}`,
    spot: {
      spotType: node.spotType,
      heroPos: node.heroPos,
      villainPos: node.villainPos,
      stackBb: 30,
      format: "online",
      icmStage: "chip_ev",
      nodeId: node.nodeId,
    },
  });
}
downstream.push({
  label: "30bb CO flop check",
  spot: { spotType: "cbet", heroPos: "CO", villainPos: "BTN", stackBb: 30, format: "online", icmStage: "chip_ev", line: "3bp", heroPrior: "call", opener: "CO" },
});
downstream.push({
  label: "30bb BB flop check",
  spot: { spotType: "cbet", heroPos: "BB", villainPos: "BTN", stackBb: 30, format: "online", icmStage: "chip_ev", line: "srp", heroPrior: "call", opener: "BTN" },
});
downstream.push({
  label: "drill this spot CO facing 3bet",
  spot: { spotType: "facing_3bet", heroPos: "CO", villainPos: "BTN", stackBb: 30, format: "online", icmStage: "chip_ev", opener: "CO", heroPrior: "open" },
});

for (const row of downstream) {
  const reach = priorReach(row.spot, true);
  const reachable = Boolean(reach && Object.values(reach).some((value) => value > 0));
  if (!reachable) {
    assert(!row.label.startsWith("queue "), `${row.label} queue spot must have a prior range`);
    continue;
  }
  assertDownstreamDeals(row.label, row.spot, 200);
}

const jesseSpot = {
  spotType: "facing_3bet" as const,
  heroPos: "CO",
  villainPos: "BTN",
  stackBb: 30,
  format: "online" as const,
  icmStage: "chip_ev" as const,
  opener: "CO",
  heroPrior: "open" as const,
};
const coReach = priorReach(jesseSpot, true);
for (let i = 0; i < 200; i++) {
  const dealt = dealForSpot(jesseSpot, true);
  assert(dealt.heroHand !== "72o" && dealt.heroHand !== "94o" && dealt.heroHand !== "J3o", `Jesse facing 3bet dealt ${dealt.heroHand}`);
  assert(handInReach(dealt.heroHand, coReach), `Jesse facing 3bet out of range ${dealt.heroHand}`);
}

const firstAct = priorReach({ spotType: "rfi", heroPos: "BTN", villainPos: "BB", stackBb: 30, format: "online", icmStage: "chip_ev" });
assert(firstAct == null, "RFI deals the full deck");
const facingOpen = priorReach({ spotType: "facing_rfi", heroPos: "BB", villainPos: "BTN", stackBb: 30, format: "online", icmStage: "chip_ev" });
assert(facingOpen == null, "facing an open deals the full deck");
const coldThreeBet = priorReach({
  spotType: "facing_3bet",
  heroPos: "SB",
  villainPos: "BTN",
  stackBb: 30,
  format: "online",
  icmStage: "chip_ev",
  opener: "CO",
  heroPrior: "none",
});
assert(coldThreeBet == null, "SB facing a 3bet before acting deals the full deck");
const co30 = priorReach(jesseSpot, true);
assert(co30 && (co30["72o"] ?? 0) === 0 && (co30["AA"] ?? 0) > 0, "30bb CO facing 3bet keeps the open range");
const btn4 = priorReach({
  spotType: "facing_3bet",
  heroPos: "BTN",
  villainPos: "CO",
  stackBb: 30,
  format: "online",
  icmStage: "chip_ev",
  opener: "CO",
  heroPrior: "3bet",
});
assert(btn4 && (btn4["72o"] ?? 0) === 0, "BTN facing a 4bet stays inside the 3bet range");

const studyFacing = buildStudyPayload({
  stackBb: 30,
  icm: "chip_ev",
  table: "gto",
  prune: true,
  history: [
    { seat: "UTG", action: "fold", street: "preflop" },
    { seat: "UTG+1", action: "fold", street: "preflop" },
    { seat: "LJ", action: "fold", street: "preflop" },
    { seat: "HJ", action: "fold", street: "preflop" },
    { seat: "CO", action: "raise", street: "preflop" },
    { seat: "BTN", action: "3bet", street: "preflop" },
    { seat: "SB", action: "fold", street: "preflop" },
    { seat: "BB", action: "fold", street: "preflop" },
  ],
  texture: "all",
});
const trashCell = studyFacing.matrix.find((cell) => cell.hand === "72o");
assert(trashCell?.outOfRange, "study matrix marks 72o out of range when CO faces a 3bet");
assert(studyFacing.current?.heroPrior === "open", "CO facing 3bet is an opening node");
assert(studyFacing.drillHref?.includes("heroPrior=open") && studyFacing.drillHref.includes("opener=CO"), "drill this spot keeps the opening prior");

const fourBetTree = walkStudyTree(
  [
    { seat: "UTG", action: "fold", street: "preflop" },
    { seat: "UTG+1", action: "fold", street: "preflop" },
    { seat: "LJ", action: "fold", street: "preflop" },
    { seat: "HJ", action: "fold", street: "preflop" },
    { seat: "CO", action: "raise", street: "preflop" },
    { seat: "BTN", action: "3bet", street: "preflop" },
    { seat: "SB", action: "fold", street: "preflop" },
    { seat: "BB", action: "fold", street: "preflop" },
    { seat: "CO", action: "4bet", street: "preflop" },
  ],
  30,
  "chip_ev",
);
assert(fourBetTree.current?.seat === "BTN" && fourBetTree.current.heroPrior === "3bet", "BTN facing a 4bet keeps the 3bet prior");
assert(drillHref(fourBetTree.current!, 30, "chip_ev", "gto", "all").includes("heroPrior=3bet"), "drill this spot keeps the 3bet prior");

let fullFacedThreeBet = false;
for (let i = 0; i < 80 && !fullFacedThreeBet; i++) {
  const started = startFullHand("3bp", "CO");
  const next = applyHeroAction(started, "raise");
  if (next.spotType === "facing_3bet") {
    assert(next.heroHand === started.heroHand, "full hand keeps the dealt hand when facing a 3bet");
    assert(next.heroCardsExact.join() === started.heroCardsExact.join(), "full hand keeps exact cards facing a 3bet");
    fullFacedThreeBet = true;
  }
}
assert(fullFacedThreeBet, "full hand can reach CO facing a 3bet");

const replay = replayBlunderHand({
  heroPos: JESSE_TOP_BLUNDERS[0].heroPos,
  heroHand: JESSE_TOP_BLUNDERS[0].heroHand,
  heroCardsExact: cardsForHand(JESSE_TOP_BLUNDERS[0].heroHand),
  board: [],
  potType: JESSE_TOP_BLUNDERS[0].potType,
  street: "flop",
});
assert(replay.heroHand === "AA", "blunder replay keeps the recorded hand");

assert(MULTISTREET_SPOTS.length === 8, "eight verified multi-street spots");
assert(multistreetNode("3bp-co-btn-40bb-as8d3c_flop_CO_0")?.freqs.check === 99.9, "CO 40bb flop check 99.9");
assert(multistreetNode("3bp-btn-bb-30bb-jc9d6c_flop_BTN_1")?.freqs["bet_3.3"] === 56, "BTN 30bb flop bet 3.3");
assert(multistreetNode("3bp-hj-btn-50bb-kdqh7s_flop_BTN_1")?.freqs["bet_3.1"] === 100, "BTN 50bb flop bet 3.1");
assert(multistreetNode("3bp-co-sb-25bb-9h6d4c_flop_SB_0")?.freqs["bet_2.8"] === 72.8, "SB 25bb flop bet 2.8");
assert(nearestVerifiedStack(35) === 35, "35bb is a verified ChipEV stack");

const sbFlop = multistreetNode("sb_vs_btn_35bb_3bp_flop_SB_0");
assert(sbFlop?.freqs.bet_3 === 99.9 && sbFlop.freqs.check === 0.1, "SB 35bb flop c-bet 99.9");
assert(pruneMultiFreqs(sbFlop!.freqs).check == null && pruneMultiFreqs(sbFlop!.freqs).bet_3 === 100, "Jesse K prune rolls 0.1 check into the 99.9 bet");
const btnFlop = multistreetNode("sb_vs_btn_35bb_3bp_flop_BTN_1");
assert(btnFlop?.freqs.call === 92.7 && btnFlop.freqs.fold === 7.3 && btnFlop.freqs["raise_8.3"] === 0, "BTN vs SB 3bb flop bet");
const sbTurn = multistreetNode("sb_vs_btn_35bb_3bp_turn_SB_2");
assert(sbTurn?.freqs["bet_8.9"] === 51.4 && sbTurn.freqs.check === 48.6, "SB turn 8.9");
const sbRiver = multistreetNode("sb_vs_btn_35bb_3bp_river_SB_4");
assert(sbRiver?.freqs.shove === 74.3 && sbRiver.freqs.check === 25.7, "SB river jam 74.3");
assert(exampleMixFor(sbRiver!, ["Ac", "Kc"])?.shove === 10.8, "AcKc river example mix");
assert(exampleMixFor(sbRiver!, ["Ah", "Kh"])?.check === 100, "AhKh river example mix");
assert(exampleMixFor(sbRiver!, ["As", "Kd"]) == null, "unlisted river combos stay range-level");

const limpFlop = multistreetNode("sb_vs_bb_30bb_limp_flop_SB_0");
assert(limpFlop?.freqs["bet_1.5"] === 43 && limpFlop.freqs.check === 57 && limpFlop.ev === 1.61, "limp flop 43/57 EV 1.61");
const limpRiver = multistreetNode("sb_vs_bb_30bb_limp_river_SB_5");
assert(limpRiver?.freqs["bet_1.8"] === 27.7 && limpRiver.freqs.check === 72.3 && limpRiver.ev === 4.58, "limp river 27.7/72.3 EV 4.58");

const btn50 = multistreetNode("btn_vs_bb_50bb_srp_flop_BTN_1");
assert(btn50?.freqs["bet_1.9"] === 96.4 && btn50.freqs.check === 3.6, "BTN 50bb flop 1.9");
const bb50xr = multistreetNode("btn_vs_bb_50bb_srp_flop_BB_2");
assert(bb50xr?.freqs["raise_3.8"] === 28.1 && bb50xr.freqs.fold === 45.7, "BB 50bb check-raise 28.1");
const btn50river = multistreetNode("btn_vs_bb_50bb_srp_river_BTN_7");
assert(btn50river?.freqs.shove === 45.6, "BTN 50bb river jam 45.6");

const co20 = multistreetNode("co_vs_bb_20bb_srp_flop_CO_1");
assert(co20?.freqs["bet_1.1"] === 96.9, "CO 20bb flop 1.1");
const bb20xr = multistreetNode("co_vs_bb_20bb_srp_flop_BB_2");
assert(bb20xr?.freqs.raise_4 === 25.7, "BB 20bb check-raise 25.7");
const co20river = multistreetNode("co_vs_bb_20bb_srp_river_CO_7");
assert(co20river?.freqs.shove === 66.3, "CO 20bb river jam 66.3");
assert(exampleMixFor(co20river!, ["Qh", "Jh"])?.shove === 100, "QhJh river example jam");
assert(exampleMixFor(co20river!, ["As", "Ks"])?.check === 98.3, "AsKs river example check");

const poolSb = poolForMultistreet(sbFlop!.id);
assert(poolSb && !poolSb.missing && poolSb.n === 35557 && poolSb.pool === 77.4, "3BP OOP flop c-bet pool");
const poolBtn = poolForMultistreet(btnFlop!.id);
assert(poolBtn && poolBtn.n === 27499 && poolBtn.pool === 36.33, "3BP IP fold to flop c-bet pool");
const poolLimp = poolForMultistreet(limpFlop!.id);
assert(poolLimp?.missing, "limped pot has no verified pool postflop cell");
const pool50 = poolForMultistreet(btn50!.id);
assert(pool50 && pool50.n === 496896 && pool50.pool === 78.48, "SRP 50bb+ IP flop c-bet pool");
const pool20 = poolForMultistreet(co20!.id);
assert(pool20 && pool20.n === 267919 && pool20.pool === 77.1, "SRP 18-25bb IP flop c-bet pool");
const poolRiverLead = poolForMultistreet("btn_vs_bb_50bb_srp_river_BB_6");
assert(poolRiverLead?.missing, "BB river lead has no matching donk/probe cell");

for (const spot of MULTISTREET_SPOTS) {
  for (const node of spot.nodes) {
    const dealSpot = {
      spotType: node.spotType,
      heroPos: node.heroPos,
      villainPos: node.villainPos,
      stackBb: node.stackBb,
      format: "online" as const,
      icmStage: "chip_ev" as const,
      nodeId: node.id,
      opener: node.opener,
      heroPrior: node.heroPrior === "check" ? ("none" as const) : node.heroPrior,
    };
    const reach = priorReach(dealSpot, true);
    const villain = villainReach(dealSpot, true);
    assert(reach && Object.values(reach).some((value) => value > 0), `${node.id} hero reach`);
    assert(villain && Object.values(villain).some((value) => value > 0), `${node.id} villain reach`);
    for (let i = 0; i < 80; i++) {
      const dealt = dealForSpot(dealSpot, true);
      assert(dealt.board?.join("") === node.board.join(""), `${node.id} board ${dealt.board?.join("")}`);
      assert(handInReach(dealt.heroHand, reach), `${node.id} dealt out of range ${dealt.heroHand}`);
      const villainHand = handFromExact(dealt.villainCardsExact);
      assert(handInReach(villainHand, villain), `${node.id} villain out of range ${villainHand}`);
      const used = [...dealt.heroCardsExact, ...dealt.villainCardsExact, ...(dealt.board ?? [])];
      assert(new Set(used).size === used.length, `${node.id} card collision`);
      const runout = [...(spot.board.flop.match(/.{2}/g) ?? []), spot.board.turn, spot.board.river];
      assert(dealt.heroCardsExact.every((card) => !runout.includes(card)), `${node.id} hero card on the full runout`);
      assert(dealt.villainCardsExact.every((card) => !runout.includes(card)), `${node.id} villain card on the full runout`);
    }
  }
}

const line35 = [
  { seat: "UTG", action: "fold", street: "preflop" as const },
  { seat: "UTG+1", action: "fold", street: "preflop" as const },
  { seat: "LJ", action: "fold", street: "preflop" as const },
  { seat: "HJ", action: "fold", street: "preflop" as const },
  { seat: "CO", action: "fold", street: "preflop" as const },
  { seat: "BTN", action: "raise", street: "preflop" as const },
  { seat: "SB", action: "3bet", street: "preflop" as const },
  { seat: "BB", action: "fold", street: "preflop" as const },
  { seat: "BTN", action: "call", street: "preflop" as const },
];
const tree35 = buildStudyPayload({ stackBb: 35, icm: "chip_ev", table: "gto", prune: false, history: line35, texture: "all" });
assert(tree35.multiStreetId === "sb_vs_btn_35bb_3bp", "35bb study tree opens the 3-bet pot");
assert(tree35.current?.nodeId === "sb_vs_btn_35bb_3bp_flop_SB_0", "35bb flop SB node");
assert(tree35.rawFreqs.bet_3 === 99.9, "study tree keeps exact 99.9 flop bet");
assert(tree35.drillHref?.includes("nodeId=sb_vs_btn_35bb_3bp_flop_SB_0") && tree35.drillHref.includes("street=flop"), "drill this spot opens the flop node");
const tree35river = buildStudyPayload({
  stackBb: 35,
  icm: "chip_ev",
  table: "gto",
  prune: false,
  history: [
    ...line35,
    { seat: "SB", action: "bet_3", street: "flop" },
    { seat: "BTN", action: "call", street: "flop" },
    { seat: "SB", action: "bet_8.9", street: "turn" },
    { seat: "BTN", action: "call", street: "turn" },
  ],
  texture: "all",
});
assert(tree35river.current?.nodeId === "sb_vs_btn_35bb_3bp_river_SB_4", "35bb study tree reaches the river");
assert(tree35river.drillHref?.includes("street=river"), "drill this spot opens the river node");
assert(tree35.matrix.every((cell) => cell.outOfRange || Math.abs((cell.mix.bet_3 ?? 0) - 0.999) < 0.002), "35bb study matrix stays range-level");

const gradedExample = gradeDecision(
  {
    spotType: "cbet",
    heroPos: "SB",
    villainPos: "BTN",
    heroHand: "AKs",
    stackBb: 35,
    format: "online",
    icmStage: "chip_ev",
    nodeId: "sb_vs_btn_35bb_3bp_river_SB_4",
    heroCardsExact: ["Ac", "Kc"],
    board: ["Ts", "3d", "2c", "5h", "Jc"],
  },
  "check",
  defaultConfig("online", 35, "chip_ev"),
);
assert(gradedExample.why.includes("per-combo"), "example river hand cites the Summary tab mix");
assert(gradedExample.gto === "check", "AcKc river GTO is check");

const multiStart = startMultistreetHand("sb_vs_btn_35bb_3bp", "SB", {
  heroCardsExact: ["Ac", "Kc"],
  villainCardsExact: ["Qh", "Jh"],
  heroHand: "AKs",
});
assert(multiStart.board.join("") === "Ts3d2c", "full hand uses the verified flop");
assert(multiStart.heroCardsExact.join("") === "AcKc", "full hand keeps the dealt cards");

assert(TOURNAMENT_MISTAKES.length === 8, "eight CoinPoker tournament mistakes");
assert(gradeMistake(TOURNAMENT_MISTAKES[0], "Check").correct, "full house river check is best");
assert(gradeMistake(TOURNAMENT_MISTAKES[0], "Bet 4.8bb").evLossBb > 1, "pot bet on the river loses EV");

console.log("all tests passed");
