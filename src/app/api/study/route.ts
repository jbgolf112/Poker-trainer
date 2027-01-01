import { requireViewer, json } from "@/lib/auth";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";
import { buildStudyPayload, type StudyLocks } from "@/lib/poker/studyNode";
import type { StudyTexture, TreeStep } from "@/lib/poker/studyTree";
import type { TableKind } from "@/lib/poker/table";

export const runtime = "nodejs";

const TABLES: TableKind[] = ["gto", "online_pool", "live_rec", "live_hl"];
const TEXTURES: StudyTexture[] = ["all", "a_high", "k_high", "paired", "monotone", "connected", "low"];

function asLocks(value: unknown): StudyLocks | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  const nums = ["bbFoldVsBtn", "foldTo3bet", "ipCbet", "foldToTurnBarrel"] as const;
  const out = {} as StudyLocks;
  for (const key of nums) {
    const n = Number(o[key]);
    if (!Number.isFinite(n)) return null;
    out[key] = Math.max(0, Math.min(100, n));
  }
  return out;
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json()) as {
    stackBb?: number;
    icm?: string;
    table?: TableKind;
    prune?: boolean;
    history?: TreeStep[];
    texture?: StudyTexture;
    locks?: StudyLocks | null;
    baselineLocks?: StudyLocks | null;
  };
  const icm = body.icm === "final_table" || body.icm === "bubble" ? body.icm : "chip_ev";
  const available = stacksForIcm(icm);
  const stackBb = nearestVerifiedStack(Number(body.stackBb) || 10, available.length ? available : [...VERIFIED_STACKS]);
  const table = TABLES.includes(body.table as TableKind) ? (body.table as TableKind) : "gto";
  const texture = TEXTURES.includes(body.texture as StudyTexture) ? (body.texture as StudyTexture) : "all";
  const history = Array.isArray(body.history)
    ? body.history
        .filter((step) => step && typeof step.seat === "string" && typeof step.action === "string")
        .slice(0, 24)
        .map((step) => ({
          seat: step.seat,
          action: step.action,
          street:
            step.street === "flop" || step.street === "turn" || step.street === "river"
              ? step.street
              : ("preflop" as const),
        }))
    : [];
  return json(
    buildStudyPayload({
      stackBb,
      icm,
      table,
      prune: body.prune !== false,
      history,
      texture,
      locks: asLocks(body.locks),
      baselineLocks: asLocks(body.baselineLocks),
    }),
  );
}
