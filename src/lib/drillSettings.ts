export type AutoNewHand = "off" | "3s" | "instant";
export type GameMode = "full" | "street" | "spot";

export const AUTO_KEY = "drill-auto-new-hand";
export const GAME_KEY = "drill-game-mode";

export function readAutoNewHand(): AutoNewHand {
  if (typeof window === "undefined") return "off";
  const stored = window.localStorage.getItem(AUTO_KEY);
  if (stored === "3s" || stored === "instant" || stored === "off") return stored;
  if (window.localStorage.getItem("drill-auto-next") === "1") return "3s";
  return "off";
}

export function writeAutoNewHand(value: AutoNewHand) {
  window.localStorage.setItem(AUTO_KEY, value);
  window.localStorage.setItem("drill-auto-next", value === "off" ? "0" : "1");
  window.dispatchEvent(new Event("drill-settings"));
}

export function readGameMode(): GameMode {
  if (typeof window === "undefined") return "spot";
  const stored = window.localStorage.getItem(GAME_KEY);
  if (stored === "full" || stored === "street" || stored === "spot") return stored;
  return "spot";
}

export function writeGameMode(value: GameMode) {
  window.localStorage.setItem(GAME_KEY, value);
  window.dispatchEvent(new Event("drill-settings"));
}

export function autoDelayMs(mode: AutoNewHand) {
  if (mode === "instant") return 280;
  if (mode === "3s") return 3000;
  return 0;
}
