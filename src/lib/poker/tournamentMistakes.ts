import mistakes from "../../../data/coinpoker-tournament-mistakes.json";

export type MistakeAction = { action: string; freqPct: number; evBb: number };

export type TournamentMistake = {
  id: string;
  rank: number;
  heroPos: string;
  villainPos: string;
  hand: string;
  potType: string;
  effectiveStackBb: number;
  board: string[];
  mistakeStreet: string;
  evLossBb: number;
  potBeforeDecisionBb: number;
  priorLine: string;
  heroAction: string;
  heroActionFreqPct: number;
  heroActionEvBb: number;
  gtoBestAction: string;
  gtoActions: MistakeAction[];
  takeaway: string;
};

export const TOURNAMENT_MISTAKE_SUMMARY = mistakes.gtow_summary;
export const TOURNAMENT_MISTAKE_EVENT = mistakes.tournament;
export const TOURNAMENT_MISTAKES = mistakes.spots as TournamentMistake[];

export function mistakeById(id: string | null | undefined): TournamentMistake | null {
  if (!id) return null;
  return TOURNAMENT_MISTAKES.find((spot) => spot.id === id) ?? null;
}

export function gradeMistake(spot: TournamentMistake, action: string) {
  const chosen = spot.gtoActions.find((row) => row.action === action);
  const best = spot.gtoActions.find((row) => row.action === spot.gtoBestAction) ?? spot.gtoActions[0];
  const evLoss = chosen ? Math.max(0, best.evBb - chosen.evBb) : spot.evLossBb;
  const correct = action === spot.gtoBestAction || (chosen != null && chosen.freqPct >= 35);
  return {
    correct,
    evLossBb: Number(evLoss.toFixed(2)),
    best: spot.gtoBestAction,
    chosenEv: chosen?.evBb ?? null,
    bestEv: best.evBb,
  };
}
