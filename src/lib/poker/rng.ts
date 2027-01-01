import type { Mix } from "./engine";

const ACTION_ORDER = [
  "fold",
  "check",
  "limp",
  "call",
  "raise",
  "iso",
  "3bet",
  "cbet",
  "bet_1.4",
  "bet_2.2",
  "bet_3.4",
  "bet_3.7",
  "bet_5.4",
  "bet_6.4",
  "bet_9",
  "bet_13.5",
  "raise_3.5",
  "raise_5.6",
  "raise_8.5",
  "raise_13.6",
  "4bet",
  "shove",
];

export function mixEntries(mix: Mix | Record<string, number> | undefined): Array<[string, number]> {
  if (!mix) return [];
  return Object.entries(mix)
    .filter(([, v]) => Number(v) > 0)
    .map(([action, value]) => {
      const n = Number(value);
      return [action, n > 1 ? n / 100 : n] as [string, number];
    })
    .sort((a, b) => ACTION_ORDER.indexOf(a[0]) - ACTION_ORDER.indexOf(b[0]));
}

export function isMixedHand(mix: Mix | Record<string, number> | undefined): boolean {
  return mixEntries(mix).length > 1;
}

export function actionFromRoll(mix: Mix | Record<string, number> | undefined, roll: number): string {
  const entries = mixEntries(mix);
  if (!entries.length) return "fold";
  const clamped = Math.max(0, Math.min(100, roll));
  const sum = entries.reduce((a, [, v]) => a + v, 0) || 1;
  let cursor = 0;
  for (const [action, value] of entries) {
    cursor += (value / sum) * 100;
    if (clamped < cursor || (clamped === 100 && action === entries[entries.length - 1][0])) return action;
  }
  return entries[entries.length - 1][0];
}

export function rollHundred(): number {
  return Math.floor(Math.random() * 101);
}
