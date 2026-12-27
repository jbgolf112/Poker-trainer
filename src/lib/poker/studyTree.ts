import { MULTISTREET_SPOTS, samePreflopLine, type MultiStreetNode } from "./multistreet";

export const STUDY_SEATS = ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"] as const;
export type StudySeat = (typeof STUDY_SEATS)[number];

export type StudyTexture = "all" | "a_high" | "k_high" | "paired" | "monotone" | "connected" | "low";

export const STUDY_TEXTURES: Array<{ id: StudyTexture; label: string }> = [
  { id: "all", label: "All Flops" },
  { id: "a_high", label: "A-High" },
  { id: "k_high", label: "K-High" },
  { id: "paired", label: "Paired" },
  { id: "monotone", label: "Monotone" },
  { id: "connected", label: "Connected" },
  { id: "low", label: "Low" },
];

export type StudyStreet = "preflop" | "flop" | "turn" | "river";

export type StudySpotType = "rfi" | "facing_rfi" | "facing_3bet" | "sb_bb" | "bb_iso" | "cbet" | "vs_cbet" | "flop_check";

export type TreeStep = {
  seat: string;
  action: string;
  street: StudyStreet;
};

export type StudyNode = {
  key: string;
  seat: string;
  street: StudyStreet;
  spotType: StudySpotType;
  heroPos: string;
  villainPos: string;
  opener?: string;
  line?: "3bp" | "srp" | "limp";
  heroPrior?: "none" | "open" | "call" | "3bet" | "4bet" | "limp";
  nodeId?: string;
  label: string;
  legalActions: string[];
};

export type WalkResult = {
  nodes: StudyNode[];
  current: StudyNode | null;
  closed: boolean;
  flopLine: "3bp" | "srp" | null;
  multiStreetId: string | null;
  historyLabels: string[];
};

const AGGRESSIVE = new Set(["raise", "3bet", "4bet", "shove", "iso", "bet", "cbet"]);

function isAggressive(action: string) {
  return AGGRESSIVE.has(action) || action.startsWith("bet_") || action.startsWith("raise_");
}

function seatIndex(seat: string) {
  return STUDY_SEATS.indexOf(seat as StudySeat);
}

type HandState = {
  folded: Set<string>;
  acted: Map<string, string>;
  opener: string | null;
  threeBettor: string | null;
  lastAggressor: string | null;
  limpers: string[];
  callers: string[];
  raiseCount: number;
};

function freshState(): HandState {
  return {
    folded: new Set(),
    acted: new Map(),
    opener: null,
    threeBettor: null,
    lastAggressor: null,
    limpers: [],
    callers: [],
    raiseCount: 0,
  };
}

function applyPreflop(state: HandState, step: TreeStep) {
  state.acted.set(step.seat, step.action);
  if (step.action === "fold") {
    state.folded.add(step.seat);
    return;
  }
  if (step.action === "limp" || step.action === "check") {
    if (step.action === "limp") state.limpers.push(step.seat);
    return;
  }
  if (step.action === "call") {
    state.callers.push(step.seat);
    return;
  }
  if (isAggressive(step.action)) {
    state.raiseCount += 1;
    state.lastAggressor = step.seat;
    if (!state.opener) state.opener = step.seat;
    else if (!state.threeBettor) state.threeBettor = step.seat;
  }
}

function nextFromPending(pending: string[], state: HandState): string | null {
  while (pending.length) {
    const seat = pending[0];
    if (!state.folded.has(seat)) return seat;
    pending.shift();
  }
  return null;
}

function reopenAfterRaise(raiser: string, state: HandState) {
  const start = seatIndex(raiser);
  const next: string[] = [];
  for (let step = 1; step < STUDY_SEATS.length; step++) {
    const seat = STUDY_SEATS[(start + step) % STUDY_SEATS.length];
    if (!state.folded.has(seat) && seat !== raiser) next.push(seat);
  }
  return next;
}

function legalPreflop(node: Omit<StudyNode, "legalActions" | "key" | "label">): string[] {
  if (node.spotType === "bb_iso") return ["check", "raise", "shove"];
  if (node.spotType === "facing_3bet") return ["fold", "call", "4bet", "shove"];
  if (node.spotType === "facing_rfi") return ["fold", "call", "3bet", "shove"];
  if (node.spotType === "sb_bb") return ["fold", "limp", "raise", "shove"];
  return ["fold", "limp", "raise", "shove"];
}

function heroPriorFor(seat: string, state: HandState): NonNullable<StudyNode["heroPrior"]> {
  const action = state.acted.get(seat);
  if (!action || action === "fold" || action === "check") return "none";
  if (action === "limp") return "limp";
  if (action === "call") return "call";
  if (action === "4bet") return "4bet";
  if (action === "3bet") return "3bet";
  if (action === "raise" || action === "shove" || action === "iso") {
    if (state.threeBettor === seat) return "3bet";
    return "open";
  }
  return "none";
}

function preflopNode(seat: string, state: HandState): StudyNode {
  let spotType: StudySpotType = "rfi";
  let villainPos = "BB";
  if (state.threeBettor && state.opener) {
    spotType = "facing_3bet";
    villainPos = seat === state.opener ? state.threeBettor : state.threeBettor;
  } else if (state.opener) {
    spotType = "facing_rfi";
    villainPos = state.opener;
  } else if (seat === "BB" && state.limpers.includes("SB")) {
    spotType = "bb_iso";
    villainPos = "SB";
  } else if (seat === "SB") {
    spotType = "sb_bb";
    villainPos = "BB";
  }
  const base = {
    seat,
    street: "preflop" as const,
    spotType,
    heroPos: seat,
    villainPos,
    opener: state.opener ?? undefined,
    heroPrior: heroPriorFor(seat, state),
  };
  const label =
    spotType === "facing_3bet"
      ? `${seat} vs ${villainPos} 3-bet`
      : spotType === "facing_rfi"
        ? `${seat} vs ${villainPos} open`
        : spotType === "bb_iso"
          ? "BB vs SB limp"
          : spotType === "sb_bb"
            ? "SB vs BB"
            : `${seat} unopened`;
  return { ...base, key: `pre-${seat}-${spotType}-${villainPos}`, label, legalActions: legalPreflop(base) };
}

function sameLine(history: TreeStep[], expected: Array<[string, string]>) {
  if (history.length < expected.length) return false;
  return expected.every(([seat, action], i) => history[i]?.seat === seat && history[i]?.action === action);
}

const FOLDS_TO_CO: Array<[string, string]> = [
  ["UTG", "fold"],
  ["UTG+1", "fold"],
  ["LJ", "fold"],
  ["HJ", "fold"],
];

const LINE_3BP: Array<[string, string]> = [
  ...FOLDS_TO_CO,
  ["CO", "raise"],
  ["BTN", "3bet"],
  ["SB", "fold"],
  ["BB", "fold"],
  ["CO", "call"],
];

const LINE_SRP: Array<[string, string]> = [
  ...FOLDS_TO_CO,
  ["CO", "fold"],
  ["BTN", "raise"],
  ["SB", "fold"],
  ["BB", "call"],
];

export function flopLineFor(history: TreeStep[], stackBb: number, icm: string): "3bp" | "srp" | null {
  if (Math.abs(stackBb - 30) > 0.6 || icm !== "chip_ev") return null;
  const pre = history.filter((step) => step.street === "preflop");
  if (sameLine(pre, LINE_3BP) && pre.length === LINE_3BP.length) return "3bp";
  if (sameLine(pre, LINE_SRP) && pre.length === LINE_SRP.length) return "srp";
  return null;
}

export function multiStreetSpotFor(history: TreeStep[], stackBb: number, icm: string) {
  if (icm !== "chip_ev") return null;
  return MULTISTREET_SPOTS.find((spot) => Math.abs(spot.stackBb - stackBb) < 0.6 && samePreflopLine(history, spot.preflop)) ?? null;
}

function multiStreetStudyNode(node: MultiStreetNode): StudyNode {
  return {
    key: node.id,
    seat: node.actor,
    street: node.street,
    spotType: node.spotType,
    heroPos: node.heroPos,
    villainPos: node.villainPos,
    opener: node.opener,
    line: node.line,
    heroPrior: node.heroPrior === "check" ? "none" : node.heroPrior,
    nodeId: node.id,
    label: node.label,
    legalActions: node.actions,
  };
}

function flopNodes(line: "3bp" | "srp"): StudyNode[] {
  if (line === "3bp") {
    return [
      {
        key: "flop-co-check",
        seat: "CO",
        street: "flop",
        spotType: "flop_check",
        heroPos: "CO",
        villainPos: "BTN",
        line: "3bp",
        heroPrior: "call",
        opener: "CO",
        label: "CO flop first action",
        legalActions: ["check", "bet"],
      },
      {
        key: "flop-btn-cbet-3bp",
        seat: "BTN",
        street: "flop",
        spotType: "cbet",
        heroPos: "BTN",
        villainPos: "CO",
        line: "3bp",
        heroPrior: "3bet",
        opener: "CO",
        nodeId: "3bp_btn_cbet",
        label: "BTN flop c-bet · 3-bet pot",
        legalActions: ["check", "bet_3.4", "bet_5.4", "bet_9", "bet_13.5", "shove"],
      },
      {
        key: "flop-co-vs-cbet",
        seat: "CO",
        street: "flop",
        spotType: "vs_cbet",
        heroPos: "CO",
        villainPos: "BTN",
        line: "3bp",
        heroPrior: "call",
        opener: "CO",
        nodeId: "3bp_co_vs_cbet",
        label: "CO vs BTN 3.4bb c-bet",
        legalActions: ["fold", "call", "raise_8.5", "raise_13.6", "shove"],
      },
    ];
  }
  return [
    {
      key: "flop-bb-check",
      seat: "BB",
      street: "flop",
      spotType: "flop_check",
      heroPos: "BB",
        villainPos: "BTN",
        line: "srp",
        heroPrior: "call",
        opener: "BTN",
        label: "BB flop first action",
      legalActions: ["check", "bet"],
    },
    {
      key: "flop-btn-cbet-srp",
      seat: "BTN",
      street: "flop",
      spotType: "cbet",
      heroPos: "BTN",
      villainPos: "BB",
        line: "srp",
        heroPrior: "open",
        opener: "BTN",
        nodeId: "srp_btn_cbet",
      label: "BTN flop c-bet · SRP",
      legalActions: ["check", "bet_1.4", "bet_2.2", "bet_3.7", "bet_6.4", "shove"],
    },
    {
      key: "flop-bb-vs-cbet",
      seat: "BB",
      street: "flop",
      spotType: "vs_cbet",
      heroPos: "BB",
      villainPos: "BTN",
        line: "srp",
        heroPrior: "call",
        opener: "BTN",
        nodeId: "srp_bb_vs_cbet",
      label: "BB vs BTN 1.4bb c-bet",
      legalActions: ["fold", "call", "raise_3.5", "raise_5.6", "raise_8.5", "shove"],
    },
  ];
}

export function actionTitle(action: string, sizeHint = "") {
  if (action === "fold") return "Fold";
  if (action === "call") return "Call";
  if (action === "check") return "Check";
  if (action === "limp") return "Limp";
  if (action === "shove") return "All-in";
  if (action === "raise") return sizeHint ? `Raise ${sizeHint}` : "Raise";
  if (action === "3bet") return sizeHint ? `3-Bet ${sizeHint}` : "3-Bet";
  if (action === "4bet") return sizeHint ? `4-Bet ${sizeHint}` : "4-Bet";
  if (action === "iso") return "Iso-raise";
  if (action === "bet") return "Bet";
  if (action.startsWith("bet_")) return `Bet ${action.slice(4)}`;
  if (action.startsWith("raise_")) return `Raise ${action.slice(6)}`;
  return action;
}

export function actionColor(action: string) {
  if (action === "fold") return "#2563eb";
  if (action === "call" || action === "check" || action === "limp") return "#16a34a";
  if (action === "shove" || action === "4bet") return "#7f1d1d";
  return "#dc2626";
}

export function sizeHintFrom(sizes: string, action: string) {
  if (!sizes) return "";
  if (action === "raise") {
    const match = sizes.match(/Raise\s+([0-9.]+)x/i);
    return match ? `${match[1]}` : "";
  }
  if (action === "3bet") {
    const match = sizes.match(/3-bet\s+([0-9.]+)x/i);
    return match ? `${match[1]}` : "";
  }
  if (action === "4bet") {
    const match = sizes.match(/4-bet\s+([0-9.]+)x/i);
    return match ? `${match[1]}` : "";
  }
  return "";
}

export function walkStudyTree(history: TreeStep[], stackBb: number, icm: string): WalkResult {
  const state = freshState();
  const nodes: StudyNode[] = [];
  const historyLabels: string[] = [];
  const preflop = history.filter((step) => step.street === "preflop");
  let pending: string[] = [...STUDY_SEATS];

  for (const step of preflop) {
    const seat = nextFromPending(pending, state);
    if (!seat || seat !== step.seat) break;
    const node = preflopNode(seat, state);
    nodes.push(node);
    historyLabels.push(`${step.seat} ${actionTitle(step.action)}`);
    pending.shift();
    applyPreflop(state, step);
    if (isAggressive(step.action)) pending = reopenAfterRaise(step.seat, state);
  }

  const nextSeat = nextFromPending(pending, state);
  if (nextSeat) {
    const node = preflopNode(nextSeat, state);
    nodes.push(node);
    return { nodes, current: node, closed: false, flopLine: null, multiStreetId: null, historyLabels };
  }

  const multi = multiStreetSpotFor(history, stackBb, icm);
  if (multi) {
    const later = history.filter((step) => step.street !== "preflop");
    for (let i = 0; i < multi.nodes.length; i++) {
      const node = multiStreetStudyNode(multi.nodes[i]);
      nodes.push(node);
      const step = later[i];
      if (!step) {
        return { nodes, current: node, closed: false, flopLine: null, multiStreetId: multi.id, historyLabels };
      }
      historyLabels.push(`${step.seat} ${actionTitle(step.action)}`);
      if (!multi.nodes[i].continueActions.includes(step.action)) {
        return { nodes, current: node, closed: true, flopLine: null, multiStreetId: multi.id, historyLabels };
      }
    }
    return { nodes, current: nodes[nodes.length - 1] ?? null, closed: true, flopLine: null, multiStreetId: multi.id, historyLabels };
  }

  const line = flopLineFor(history, stackBb, icm);
  if (!line) {
    return { nodes, current: nodes[nodes.length - 1] ?? null, closed: true, flopLine: null, multiStreetId: null, historyLabels };
  }

  const flopHistory = history.filter((step) => step.street === "flop");
  const planned = flopNodes(line);
  for (let i = 0; i < planned.length; i++) {
    const node = planned[i];
    nodes.push(node);
    const step = flopHistory[i];
    if (!step) {
      return { nodes, current: node, closed: false, flopLine: line, multiStreetId: null, historyLabels };
    }
    historyLabels.push(`${step.seat} ${actionTitle(step.action)}`);
    if (node.spotType === "flop_check" && step.action !== "check") {
      return { nodes, current: node, closed: true, flopLine: line, multiStreetId: null, historyLabels };
    }
    if (node.spotType === "cbet" && (step.action === "check" || step.action === "fold")) {
      return { nodes, current: node, closed: true, flopLine: line, multiStreetId: null, historyLabels };
    }
  }
  return { nodes, current: planned[planned.length - 1] ?? null, closed: true, flopLine: line, multiStreetId: null, historyLabels };
}

export function truncateHistory(history: TreeStep[], columnIndex: number) {
  return history.slice(0, columnIndex);
}

export function fastFoldHistory(history: TreeStep[], stackBb: number, icm: string, targetSeat?: string) {
  const walked = walkStudyTree(history, stackBb, icm);
  if (!walked.current || walked.current.street !== "preflop") return history;
  const next = [...history];
  let guard = 0;
  while (guard < 8) {
    const now = walkStudyTree(next, stackBb, icm);
    if (!now.current || now.current.street !== "preflop") break;
    if (targetSeat && now.current.seat === targetSeat) break;
    if (!now.current.legalActions.includes("fold")) break;
    next.push({ seat: now.current.seat, action: "fold", street: "preflop" });
    if (!targetSeat) break;
    guard += 1;
  }
  return next;
}

export function laterFoldTargets(history: TreeStep[], stackBb: number, icm: string) {
  const walked = walkStudyTree(history, stackBb, icm);
  if (!walked.current || walked.current.street !== "preflop") return [];
  const idx = seatIndex(walked.current.seat);
  return STUDY_SEATS.filter((seat, i) => i > idx);
}

export function drillHref(node: StudyNode, stackBb: number, icm: string, table: string, texture: StudyTexture) {
  const params = new URLSearchParams({
    drill: "1",
    stack: String(stackBb),
    icm,
    table,
    hero: node.heroPos,
    villain: node.villainPos,
    type: node.spotType === "flop_check" ? "cbet" : node.spotType,
  });
  if (node.nodeId) params.set("nodeId", node.nodeId);
  if (node.opener) params.set("opener", node.opener);
  if (node.line) params.set("line", node.line);
  if (node.heroPrior) params.set("heroPrior", node.heroPrior);
  if (node.street === "flop" && texture !== "all") params.set("texture", texture);
  if (node.street !== "preflop") params.set("street", node.street);
  return `/drills?${params.toString()}`;
}
