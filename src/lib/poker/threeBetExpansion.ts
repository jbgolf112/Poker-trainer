import expansion from "../../../data/multistreet-3bp-expansion.json";
import type { MultiStreetNode, MultiStreetPrior, MultiStreetSpot } from "./multistreet";

type ActionRow = { action: string; freqPct: number };
type StreetBlock = {
  potBb: number;
  behindBb: number;
  oopFirst?: ActionRow[] | { summary: ActionRow[] };
  ipVsCheck?: { summary: ActionRow[] };
  oopVsBet?: { summary: ActionRow[] };
  ipVsBet?: { summary: ActionRow[] };
};
type ExpansionSpot = {
  id: string;
  title: string;
  effectiveStackBb: number;
  oopPos: string;
  ipPos: string;
  preflop: { openBb: number; threeBetBb: number; flopPotBb: number; effectiveBehindBb: number };
  board: string[];
  mainLine: string;
  streets: { flop: StreetBlock; turn: StreetBlock; river: StreetBlock };
};

const FOLDS: Record<string, Array<[string, string]>> = {
  "3bp-co-btn-40bb-as8d3c": [
    ["UTG", "fold"],
    ["UTG+1", "fold"],
    ["LJ", "fold"],
    ["HJ", "fold"],
    ["CO", "raise"],
    ["BTN", "3bet"],
    ["SB", "fold"],
    ["BB", "fold"],
    ["CO", "call"],
  ],
  "3bp-btn-bb-30bb-jc9d6c": [
    ["UTG", "fold"],
    ["UTG+1", "fold"],
    ["LJ", "fold"],
    ["HJ", "fold"],
    ["CO", "fold"],
    ["BTN", "raise"],
    ["SB", "fold"],
    ["BB", "3bet"],
    ["BTN", "call"],
  ],
  "3bp-hj-btn-50bb-kdqh7s": [
    ["UTG", "fold"],
    ["UTG+1", "fold"],
    ["LJ", "fold"],
    ["HJ", "raise"],
    ["CO", "fold"],
    ["BTN", "3bet"],
    ["SB", "fold"],
    ["BB", "fold"],
    ["HJ", "call"],
  ],
  "3bp-co-sb-25bb-9h6d4c": [
    ["UTG", "fold"],
    ["UTG+1", "fold"],
    ["LJ", "fold"],
    ["HJ", "fold"],
    ["CO", "raise"],
    ["BTN", "fold"],
    ["SB", "3bet"],
    ["BB", "fold"],
    ["CO", "call"],
  ],
};

function rows(block: ActionRow[] | { summary: ActionRow[] } | undefined): ActionRow[] {
  if (!block) return [];
  return Array.isArray(block) ? block : block.summary;
}

export function expansionActionId(label: string): string {
  if (label === "Check") return "check";
  if (label === "Call") return "call";
  if (label === "Fold") return "fold";
  const bet = label.match(/^Bet ([0-9.]+)/);
  if (bet) return `bet_${bet[1]}`;
  const raise = label.match(/^Raise ([0-9.]+)/);
  if (raise) return `raise_${raise[1]}`;
  if (label.startsWith("All-in") || label.startsWith("Allin")) return "shove";
  return label;
}

function actionText(actor: string, label: string): string {
  const id = expansionActionId(label);
  if (id === "check") return `${actor} Check`;
  if (id === "call") return `${actor} Call`;
  if (id === "fold") return `${actor} Fold`;
  if (id === "shove") return `${actor} All-in`;
  if (id.startsWith("bet_")) return `${actor} Bet ${id.slice(4)}`;
  if (id.startsWith("raise_")) return `${actor} Raise ${id.slice(6)}`;
  return `${actor} ${label}`;
}

function mainContinue(mainLine: string, actor: string, street: "flop" | "turn" | "river", actions: ActionRow[]): string[] {
  const streetText =
    street === "flop"
      ? mainLine.split("->")[0]
      : street === "turn"
        ? (mainLine.split("->")[1] ?? "")
        : (mainLine.split("->")[2] ?? "");
  const hit = actions.find((row) => {
    const id = expansionActionId(row.action);
    if (id === "check") return streetText.includes(`${actor} checks`);
    if (id === "call") return streetText.includes(`${actor} calls`);
    if (id.startsWith("bet_")) return streetText.includes(`${actor} bets ${id.slice(4)}`);
    if (id === "shove") return streetText.toLowerCase().includes("all-in") || street === "river";
    return false;
  });
  if (street === "river") return [];
  return hit ? [expansionActionId(hit.action)] : [];
}

function boardFor(board: string[], street: "flop" | "turn" | "river"): string[] {
  if (street === "flop") return board.slice(0, 3);
  if (street === "turn") return board.slice(0, 4);
  return board.slice(0, 5);
}

function preflopHistory(spot: ExpansionSpot): string[] {
  return (FOLDS[spot.id] ?? []).map(([seat, action]) => {
    if (action === "raise") return `${seat} Raise ${spot.preflop.openBb}`;
    if (action === "3bet") return `${seat} Raise ${spot.preflop.threeBetBb}`;
    if (action === "call") return `${seat} Call`;
    return `${seat} Fold`;
  });
}

function openerOf(spot: ExpansionSpot): string {
  return spot.oopPos === spot.ipPos ? spot.oopPos : FOLDS[spot.id]?.find(([, action]) => action === "raise")?.[0] ?? spot.ipPos;
}

function priorFor(spot: ExpansionSpot, actor: string): MultiStreetPrior {
  return actor === openerOf(spot) ? "call" : "3bet";
}

function buildSpot(raw: ExpansionSpot): MultiStreetSpot {
  const opener = openerOf(raw);
  const base = {
    id: raw.id,
    stackBb: raw.effectiveStackBb,
    potType: "3-Bet Pot" as const,
    matchup: `${raw.oopPos} (OOP) vs ${raw.ipPos} (IP)`,
    preflopLine: raw.mainLine,
    board: { flop: raw.board.slice(0, 3).join(""), turn: raw.board[3], river: raw.board[4] },
    seats: [raw.oopPos, raw.ipPos] as [string, string],
    preflop: FOLDS[raw.id] ?? [],
  };
  const nodes: MultiStreetNode[] = [];
  const history = preflopHistory(raw);
  const streets: Array<"flop" | "turn" | "river"> = ["flop", "turn", "river"];

  const push = (
    street: "flop" | "turn" | "river",
    actor: string,
    actions: ActionRow[],
    potBb: number,
    behindBb: number,
    vs: string | undefined,
    continueActions: string[],
  ) => {
    const freqs: Record<string, number> = {};
    const ids: string[] = [];
    for (const row of actions) {
      const id = expansionActionId(row.action);
      freqs[id] = row.freqPct;
      ids.push(id);
    }
    const facing = vs?.match(/Bet ([0-9.]+)/);
    const index = nodes.length;
    nodes.push({
      id: `${raw.id}_${street}_${actor}_${index}`,
      spotId: raw.id,
      label: `${raw.effectiveStackBb}bb 3-Bet Pot · ${actor} ${street}${vs ? ` vs ${vs}` : ""}`,
      street,
      actor,
      heroPos: actor,
      villainPos: actor === raw.oopPos ? raw.ipPos : raw.oopPos,
      stackBb: raw.effectiveStackBb,
      remainBb: behindBb,
      potBb,
      facingBetBb: facing ? Number(facing[1]) : undefined,
      spotType: vs ? "vs_cbet" : "cbet",
      vs,
      actions: ids,
      freqs,
      continueActions,
      board: boardFor(raw.board, street),
      history: [...history, `${actor} Take action`],
      context: `${base.matchup} · 3-Bet Pot · ${raw.effectiveStackBb}bb · ${street}`,
      heroPrior: priorFor(raw, actor),
      opener,
      line: "3bp",
      potType: "3-Bet Pot",
    });
  };

  for (const street of streets) {
    const block = raw.streets[street];
    const oopFirst = rows(block.oopFirst);
    const ipVsCheck = rows(block.ipVsCheck);
    const oopVsBet = rows(block.oopVsBet);
    const ipVsBet = rows(block.ipVsBet);
    const oopLeads = oopFirst.some((row) => {
      const id = expansionActionId(row.action);
      return (id.startsWith("bet_") || id === "shove") && row.freqPct >= 50;
    });

    if (oopFirst.length) {
      const cont = street === "river" && ipVsCheck.length ? ["check"] : mainContinue(raw.mainLine, raw.oopPos, street, oopFirst);
      push(street, raw.oopPos, oopFirst, block.potBb, block.behindBb, undefined, cont);
      const lead = oopFirst.find((row) => cont.includes(expansionActionId(row.action)));
      if (lead) history.push(actionText(raw.oopPos, lead.action));
    }

    if (oopLeads && ipVsBet.length) {
      const lead = oopFirst.find((row) => {
        const id = expansionActionId(row.action);
        return id.startsWith("bet_") || id === "shove";
      });
      const leadId = lead ? expansionActionId(lead.action) : "";
      const vs = leadId === "shove" ? "All-in" : leadId.startsWith("bet_") ? `Bet ${leadId.slice(4)}` : "Bet";
      const cont = mainContinue(raw.mainLine, raw.ipPos, street, ipVsBet);
      const add = leadId.startsWith("bet_") ? Number(leadId.slice(4)) : leadId === "shove" ? block.behindBb : 0;
      push(street, raw.ipPos, ipVsBet, Number((block.potBb + add).toFixed(1)), block.behindBb, vs, cont);
      const called = ipVsBet.find((row) => cont.includes(expansionActionId(row.action)));
      if (called) history.push(actionText(raw.ipPos, called.action));
    } else if (ipVsCheck.length && (!oopLeads || street === "river")) {
      const cont = mainContinue(raw.mainLine, raw.ipPos, street, ipVsCheck);
      push(street, raw.ipPos, ipVsCheck, block.potBb, block.behindBb, "Check", cont);
      const bet = ipVsCheck.find((row) => cont.includes(expansionActionId(row.action)));
      if (bet) history.push(actionText(raw.ipPos, bet.action));
      if (oopVsBet.length && bet) {
        const size = expansionActionId(bet.action).startsWith("bet_") ? expansionActionId(bet.action).slice(4) : "";
        const vs = size ? `Bet ${size}` : "Bet";
        const oopCont = mainContinue(raw.mainLine, raw.oopPos, street, oopVsBet);
        push(street, raw.oopPos, oopVsBet, Number((block.potBb + Number(size || 0)).toFixed(1)), block.behindBb, vs, oopCont);
        const call = oopVsBet.find((row) => oopCont.includes(expansionActionId(row.action)));
        if (call) history.push(actionText(raw.oopPos, call.action));
      }
    }
  }

  return { ...base, nodes };
}

export const THREE_BET_EXPANSION_SPOTS: MultiStreetSpot[] = (expansion.spots as ExpansionSpot[]).map(buildSpot);
