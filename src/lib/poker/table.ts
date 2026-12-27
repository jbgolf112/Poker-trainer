export type TableKind = "online_pool" | "live_rec" | "gto";

export const TABLE_KINDS: Array<{ id: TableKind; label: string; format: "online" | "live"; view: "gto" | "exploit" }> = [
  { id: "online_pool", label: "2026 Online Pool", format: "online", view: "exploit" },
  { id: "live_rec", label: "Live Passive Rec", format: "live", view: "exploit" },
  { id: "gto", label: "Tough Reg / GTO", format: "online", view: "gto" },
];

export function tableMeta(kind: TableKind) {
  return TABLE_KINDS.find((t) => t.id === kind) ?? TABLE_KINDS[0];
}
