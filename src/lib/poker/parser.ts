import { parseHand } from "./hands";

export type ParsedAction = {
  street: "preflop" | "flop" | "turn" | "river";
  actor: string;
  action: string;
  amount?: number;
};

export type ParsedHand = {
  site: "pokerstars" | "wpn" | "coinpoker" | "unknown";
  handId: string;
  tournamentId?: string;
  blinds: { sb: number; bb: number; ante: number };
  hero: string;
  heroSeat: string;
  heroCards: string;
  buttonSeat: number;
  seats: Array<{ seat: number; name: string; stack: number; position: string }>;
  stackBb: number;
  actions: ParsedAction[];
  board: string[];
  raw: string;
};

const POS_BY_OFFSET_8 = ["BTN", "SB", "BB", "UTG", "UTG+1", "LJ", "HJ", "CO"];
const POS_BY_OFFSET_9 = ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO"];
const POS_BY_OFFSET_6 = ["BTN", "SB", "BB", "UTG", "HJ", "CO"];
const POS_BY_OFFSET_7 = ["BTN", "SB", "BB", "UTG", "LJ", "HJ", "CO"];

function detectSite(text: string): ParsedHand["site"] {
  const t = text.slice(0, 400).toLowerCase();
  if (t.includes("pokerstars")) return "pokerstars";
  if (t.includes("coinpoker") || t.includes("coin poker")) return "coinpoker";
  if (t.includes("winning poker") || t.includes("wpn") || t.includes("game hand #")) return "wpn";
  if (t.includes("hand #")) return "pokerstars";
  return "unknown";
}

function positionsFor(n: number): string[] {
  if (n >= 9) return POS_BY_OFFSET_9;
  if (n === 8) return POS_BY_OFFSET_8;
  if (n === 7) return POS_BY_OFFSET_7;
  if (n === 6) return POS_BY_OFFSET_6;
  if (n === 5) return ["BTN", "SB", "BB", "CO", "HJ"];
  if (n === 4) return ["BTN", "SB", "BB", "CO"];
  if (n === 3) return ["BTN", "SB", "BB"];
  return ["SB", "BB"];
}

export function splitHands(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const parts = normalized.split(/\n(?=(?:PokerStars Hand|CoinPoker Hand|Game Hand #|Hand #|Poker Hand #))/i);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseBlinds(text: string): { sb: number; bb: number; ante: number } {
  const level = text.match(/Level\s+\w+\s*\(([\d,.]+)\/([\d,.]+)\)/i);
  const blinds = text.match(/blinds?\s+([\d,.]+)\/([\d,.]+)/i) || text.match(/\(([\d,.]+)\/([\d,.]+)\)/);
  const anteM = text.match(/ante\s+([\d,.]+)/i);
  const sb = Number((level?.[1] || blinds?.[1] || "0").replace(/,/g, ""));
  const bb = Number((level?.[2] || blinds?.[2] || "1").replace(/,/g, ""));
  const ante = Number((anteM?.[1] || "0").replace(/,/g, ""));
  return { sb: sb || bb / 2, bb: bb || 1, ante };
}

export function parseHandHistory(raw: string, heroHint?: string): ParsedHand | null {
  const text = raw.replace(/\r\n/g, "\n");
  if (!/seat\s+#?\d+/i.test(text) && !/Seat\s+\d+:/i.test(text)) return null;
  const site = detectSite(text);
  const handId = text.match(/Hand\s+#(\d+)/i)?.[1] ?? text.match(/Game Hand #(\d+)/i)?.[1] ?? `anon-${Date.now()}`;
  const tournamentId = text.match(/Tournament\s+#(\d+)/i)?.[1];
  const blinds = parseBlinds(text);
  const buttonSeat = Number(text.match(/Seat #(\d+) is the button/i)?.[1] ?? "1");
  const seatLines = [...text.matchAll(/Seat\s+(\d+):\s+(.+?)\s+\(([\d,.]+)\s+in chips/gi)];
  const seatsRaw = seatLines.map((m) => ({
    seat: Number(m[1]),
    name: m[2].trim(),
    stack: Number(m[3].replace(/,/g, "")),
  }));
  if (!seatsRaw.length) return null;
  const order = [...seatsRaw].sort((a, b) => a.seat - b.seat);
  const btnIdx = Math.max(0, order.findIndex((s) => s.seat === buttonSeat));
  const pos = positionsFor(order.length);
  const seats = order.map((s, i) => {
    const offset = (i - btnIdx + order.length) % order.length;
    return { ...s, position: pos[offset] ?? `S${s.seat}` };
  });

  const dealt = text.match(/Dealt to ([^\[]+)\[([^\]]+)\]/i);
  const hero = (heroHint || dealt?.[1] || "").trim();
  const heroCardsRaw = dealt?.[2]?.trim() ?? "";
  const heroCards = parseHand(heroCardsRaw.replace(/\s+/g, "")) || heroCardsRaw;
  const heroSeat = seats.find((s) => s.name === hero)?.position ?? seats[0]?.position ?? "BTN";
  const heroStack = seats.find((s) => s.name === hero)?.stack ?? seats[0]?.stack ?? blinds.bb * 30;
  const stackBb = blinds.bb > 0 ? heroStack / blinds.bb : 30;

  const actions: ParsedAction[] = [];
  let street: ParsedAction["street"] = "preflop";
  for (const line of text.split("\n")) {
    if (/\*\*\* FLOP \*\*\*/i.test(line)) street = "flop";
    else if (/\*\*\* TURN \*\*\*/i.test(line)) street = "turn";
    else if (/\*\*\* RIVER \*\*\*/i.test(line)) street = "river";
    const am = line.match(/^(.+?): (folds|checks|calls|bets|raises|is all-in)(?:\s+([\d,.]+))?(?:\s+to\s+([\d,.]+))?/i);
    if (am) {
      actions.push({
        street,
        actor: am[1].trim(),
        action: am[2].toLowerCase(),
        amount: am[4] ? Number(am[4].replace(/,/g, "")) : am[3] ? Number(am[3].replace(/,/g, "")) : undefined,
      });
    }
  }
  const boardLine = text.match(/Board\s+\[([^\]]+)\]/i);
  const flop = text.match(/\*\*\* FLOP \*\*\*\s+\[([^\]]+)\]/i);
  const board = (boardLine?.[1] || flop?.[1] || "").split(/\s+/).filter(Boolean);

  return {
    site,
    handId,
    tournamentId,
    blinds,
    hero: hero || "Hero",
    heroSeat,
    heroCards,
    buttonSeat,
    seats,
    stackBb: Number(stackBb.toFixed(2)),
    actions,
    board,
    raw: text,
  };
}

export function inferHeroDecision(parsed: ParsedHand): { spotType: string; heroAction: string; villainPos: string; openSize: string } {
  const heroActs = parsed.actions.filter((a) => a.actor === parsed.hero && a.street === "preflop");
  const first = heroActs[0];
  const raisesBefore = parsed.actions.filter((a) => a.street === "preflop" && a.actor !== parsed.hero && (a.action === "raises" || a.action === "bets"));
  let spotType = "rfi";
  if (parsed.heroSeat === "SB" && raisesBefore.length === 0) spotType = "sb_bb";
  if (raisesBefore.length === 1) spotType = "facing_rfi";
  if (raisesBefore.length >= 2) spotType = "facing_3bet";
  if (parsed.heroSeat === "BB" && parsed.actions.some((a) => a.street === "preflop" && a.action === "calls") && raisesBefore.length === 0) {
    spotType = "bb_iso";
  }
  let heroAction = "fold";
  if (first) {
    if (first.action === "folds") heroAction = "fold";
    else if (first.action === "checks") heroAction = spotType === "bb_iso" ? "check" : "check";
    else if (first.action === "calls") heroAction = raisesBefore.length ? "call" : "limp";
    else if (first.action === "raises" || first.action === "bets") {
      if (spotType === "facing_3bet") heroAction = "4bet";
      else if (spotType === "facing_rfi") heroAction = "3bet";
      else if (spotType === "bb_iso") heroAction = "iso";
      else heroAction = "raise";
    } else if (first.action === "is all-in") heroAction = "shove";
  }
  const opener = parsed.actions.find((a) => a.street === "preflop" && (a.action === "raises" || a.action === "bets"));
  const villainPos = parsed.seats.find((s) => s.name === opener?.actor)?.position ?? "CO";
  const openSize = opener?.amount && parsed.blinds.bb ? `${(opener.amount / parsed.blinds.bb).toFixed(1)}x` : "2.2x";
  return { spotType, heroAction, villainPos, openSize };
}

export type LiveParse = {
  stackBb?: number;
  heroSeat?: string;
  heroCards?: string;
  villainSeat?: string;
  villainArch?: string;
  openSize?: string;
  streetLog?: string;
  icmStage?: string;
  mentalState?: string;
};

export function parseLiveDictation(text: string): LiveParse {
  const t = text.trim();
  const out: LiveParse = { streetLog: t };
  const stack = t.match(/(\d+(?:\.\d+)?)\s*bb/i);
  if (stack) out.stackBb = Number(stack[1]);
  const cards = t.match(/\b([AKQJT2-9]{2}[so]?|[AKQJT2-9][shdc][AKQJT2-9][shdc])\b/i);
  if (cards) out.heroCards = parseHand(cards[1]) ?? cards[1];
  const seats = ["UTG+1", "UTG", "LJ", "HJ", "CO", "BTN", "SB", "BB"];
  const heroSeat = t.match(/\bI(?:'m| am)\s+(UTG\+1|UTG|LJ|HJ|CO|BTN|SB|BB)\b/i) || t.match(/\b(UTG\+1|UTG|LJ|HJ|CO|BTN|SB|BB)\s+with\b/i);
  if (heroSeat) out.heroSeat = heroSeat[1].toUpperCase().replace("UTG+1", "UTG+1");
  for (const s of seats) {
    const re = new RegExp(`\\b${s.replace("+", "\\+")}\\b.*\\bopens?\\b`, "i");
    if (re.test(t) || new RegExp(`\\b${s.replace("+", "\\+")}\\s+opens?`, "i").test(t)) {
      if (s !== out.heroSeat) out.villainSeat = s;
    }
  }
  if (!out.villainSeat) {
    const v = t.match(/\b(UTG\+1|UTG|LJ|HJ|CO|BTN|SB|BB)\s+opens?/i);
    if (v) out.villainSeat = v[1].toUpperCase();
  }
  if (/tight/i.test(t)) out.villainArch = "Old Tight Reg";
  else if (/lag/i.test(t)) out.villainArch = "LAG";
  else if (/station/i.test(t)) out.villainArch = "Station";
  else if (/rec|limp/i.test(t)) out.villainArch = "Live Rec";
  const open = t.match(/\b(limp|2\.5x|3x|4x|shove|jam)\b/i);
  if (open) out.openSize = open[1].toLowerCase() === "jam" ? "Shove" : open[1];
  if (/bubble/i.test(t)) out.icmStage = "bubble";
  else if (/final table|\bFT\b/i.test(t)) out.icmStage = "final_table";
  else out.icmStage = "chip_ev";
  if (/tilt/i.test(t)) out.mentalState = "Tilted";
  else if (/tired/i.test(t)) out.mentalState = "Tired";
  else if (/bored/i.test(t)) out.mentalState = "Bored";
  const flop = t.match(/flop\s+([AKQJT2-9]{3}[a-z]*)/i);
  if (flop) out.streetLog = t;
  return out;
}

export function mergePopulationStats(
  existing: Record<string, { n: number; counts: Record<string, number> }>,
  parsedHands: ParsedHand[],
): Record<string, { n: number; counts: Record<string, number>; pct: Record<string, number> }> {
  const next: Record<string, { n: number; counts: Record<string, number> }> = JSON.parse(JSON.stringify(existing || {}));
  for (const h of parsedHands) {
    const bucket = h.stackBb < 12 ? "<12bb" : h.stackBb < 18 ? "12-18bb" : h.stackBb < 25 ? "18-25bb" : h.stackBb < 35 ? "25-35bb" : h.stackBb < 50 ? "35-50bb" : "50bb+";
    const pre = h.actions.filter((a) => a.street === "preflop");
    const raises = pre.filter((a) => a.action === "raises" || a.action === "is all-in");
    const keyBase = `${h.site}|${bucket}`;
    if (raises.length === 0) {
      const limp = pre.find((a) => a.action === "calls");
      const k = `${keyBase}|unopened_limp`;
      next[k] ??= { n: 0, counts: { limp: 0, other: 0 } };
      next[k].n += 1;
      if (limp) next[k].counts.limp += 1;
      else next[k].counts.other += 1;
    }
    if (raises.length === 2) {
      const opener = raises[0].actor;
      const resp = pre.find((a) => a.actor === opener && pre.indexOf(a) > pre.indexOf(raises[1]));
      const k = `${keyBase}|fold_to_3bet`;
      next[k] ??= { n: 0, counts: { fold: 0, call: 0, "4bet": 0, other: 0 } };
      next[k].n += 1;
      if (!resp) next[k].counts.other += 1;
      else if (resp.action === "folds") next[k].counts.fold += 1;
      else if (resp.action === "calls") next[k].counts.call += 1;
      else if (resp.action === "raises") next[k].counts["4bet"] += 1;
      else next[k].counts.other += 1;
    }
  }
  const withPct: Record<string, { n: number; counts: Record<string, number>; pct: Record<string, number> }> = {};
  for (const [k, v] of Object.entries(next)) {
    const pct: Record<string, number> = {};
    for (const [a, c] of Object.entries(v.counts)) pct[a] = v.n ? Number(((c / v.n) * 100).toFixed(2)) : 0;
    withPct[k] = { ...v, pct };
  }
  return withPct;
}
