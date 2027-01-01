export type TableKind = "online_pool" | "live_rec" | "live_hl" | "gto";

export const TABLE_KINDS: Array<{ id: TableKind; label: string; format: "online" | "live"; view: "gto" | "exploit" }> = [
  { id: "gto", label: "MTT • ChipEV", format: "online", view: "gto" },
  { id: "online_pool", label: "Online 2026 Pool", format: "online", view: "exploit" },
  { id: "live_rec", label: "Live Low-Mid", format: "live", view: "exploit" },
  { id: "live_hl", label: "Live High-Limit Crushers", format: "live", view: "exploit" },
];

export function tableMeta(kind: TableKind) {
  return TABLE_KINDS.find((t) => t.id === kind) ?? TABLE_KINDS[1];
}

export function isTableKind(value: string | null | undefined): value is TableKind {
  return value === "online_pool" || value === "live_rec" || value === "live_hl" || value === "gto";
}

export function isLiveTable(kind: TableKind) {
  return kind === "live_rec" || kind === "live_hl";
}
