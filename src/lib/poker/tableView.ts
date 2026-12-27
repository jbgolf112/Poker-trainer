import { postflopNode } from "./postflop";
import { multistreetNode } from "./multistreet";
import type { SpotSpec } from "./engine";

const ORDER = ["UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"];

export type SeatBet = { pos: string; amount: number };

function openSize(stackBb: number) {
  return stackBb <= 9 ? stackBb : 2;
}

export function preflopHistory(spot: SpotSpec): string[] {
  const lines: string[] = [];
  const open = openSize(spot.stackBb);
  if (spot.spotType === "rfi" || spot.spotType === "sb_bb") {
    for (const pos of ORDER) {
      if (pos === spot.heroPos) break;
      if (pos !== "BB") lines.push(`${pos} Fold`);
    }
    lines.push(`${spot.heroPos} Take action`);
    return lines;
  }
  if (spot.spotType === "bb_iso") {
    for (const pos of ORDER) {
      if (pos === "SB") {
        lines.push("SB Limp 1");
        break;
      }
      if (pos !== "BB") lines.push(`${pos} Fold`);
    }
    lines.push("BB Take action");
    return lines;
  }
  if (spot.spotType === "facing_rfi") {
    for (const pos of ORDER) {
      if (pos === spot.villainPos) {
        lines.push(`${pos} Raise ${open}`);
        continue;
      }
      if (pos === spot.heroPos) break;
      if (pos !== "BB" || spot.heroPos === "BB") {
        if (pos !== spot.heroPos) lines.push(`${pos} Fold`);
      }
    }
    lines.push(`${spot.heroPos} Take action`);
    return lines;
  }
  if (spot.spotType === "facing_3bet") {
    for (const pos of ORDER) {
      if (pos === spot.heroPos) {
        lines.push(`${pos} Raise ${open}`);
        continue;
      }
      if (pos === spot.villainPos) {
        lines.push(`${pos} Raise 5.5`);
        continue;
      }
      if (ORDER.indexOf(pos) < Math.max(ORDER.indexOf(spot.heroPos), ORDER.indexOf(spot.villainPos)) && pos !== "BB") {
        lines.push(`${pos} Fold`);
      }
    }
    lines.push(`${spot.heroPos} Take action`);
    return lines;
  }
  return [`${spot.heroPos} Take action`];
}

export function actionHistory(spot: SpotSpec): string[] {
  const multi = multistreetNode(spot.nodeId);
  if (multi) return multi.history;
  const node = postflopNode(spot.nodeId);
  if (node) return [...node.history, `${spot.heroPos} Take action`];
  return preflopHistory(spot);
}

export function contextLabel(spot: SpotSpec): string {
  const multi = multistreetNode(spot.nodeId);
  if (multi) return multi.context;
  const node = postflopNode(spot.nodeId);
  if (node) return node.context;
  if (spot.spotType === "facing_3bet") return `${spot.heroPos} vs ${spot.villainPos} · 3-Bet Pot · ${spot.stackBb}bb`;
  if (spot.spotType === "facing_rfi") return `${spot.heroPos} vs ${spot.villainPos} · Open · ${spot.stackBb}bb`;
  if (spot.spotType === "sb_bb") return `SB vs BB · ${spot.stackBb}bb`;
  if (spot.spotType === "bb_iso") return `BB vs SB limp · ${spot.stackBb}bb`;
  return `${spot.heroPos} · Unopened · ${spot.stackBb}bb`;
}

export function committedBets(spot: SpotSpec): SeatBet[] {
  const multi = multistreetNode(spot.nodeId);
  if (multi) return multi.facingBetBb ? [{ pos: multi.villainPos, amount: multi.facingBetBb }] : [];
  const node = postflopNode(spot.nodeId);
  if (node) return node.facingBetBb ? [{ pos: node.villainPos, amount: node.facingBetBb }] : [];
  const bets: SeatBet[] = [
    { pos: "SB", amount: 0.5 },
    { pos: "BB", amount: 1 },
  ];
  if (spot.spotType === "facing_rfi") bets.push({ pos: spot.villainPos, amount: openSize(spot.stackBb) });
  if (spot.spotType === "facing_3bet") {
    bets.push({ pos: spot.heroPos, amount: openSize(spot.stackBb) });
    bets.push({ pos: spot.villainPos, amount: 5.5 });
  }
  if (spot.spotType === "bb_iso") bets.push({ pos: "SB", amount: 1 });
  return bets;
}

export function potForSpot(spot: SpotSpec): number {
  const multi = multistreetNode(spot.nodeId);
  if (multi) return multi.potBb;
  const node = postflopNode(spot.nodeId);
  if (node) return node.potBb;
  if (spot.spotType === "facing_3bet") return 8.5;
  if (spot.spotType === "facing_rfi") return openSize(spot.stackBb) + 2.5;
  if (spot.spotType === "bb_iso") return 2.5;
  return 1.5;
}

export function remainForSpot(spot: SpotSpec): number {
  return multistreetNode(spot.nodeId)?.remainBb ?? postflopNode(spot.nodeId)?.remainBb ?? spot.stackBb;
}
