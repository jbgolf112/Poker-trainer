import { requireViewer, json } from "@/lib/auth";
import { benchmarkPayload, GTOW_BENCHMARKS } from "@/lib/poker/gtow";
import { nearestVerifiedStack, stacksForIcm, VERIFIED_STACKS } from "@/lib/poker/stacks";
import { TOP_POOL_EXPLOITS } from "@/lib/poker/exploits";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const icm = (url.searchParams.get("icm") as "chip_ev" | "final_table" | "bubble") || "chip_ev";
  const prune = url.searchParams.get("prune") !== "0";
  const stackParam = url.searchParams.get("stack");
  const available = stacksForIcm(icm);
  const stackBb = stackParam ? nearestVerifiedStack(Number(stackParam), available.length ? available : [...VERIFIED_STACKS]) : null;
  const spots = GTOW_BENCHMARKS.filter((b) => b.icm === icm && (stackBb == null || b.stackBb === stackBb)).map((b) =>
    benchmarkPayload(b, prune),
  );
  return json({
    icm,
    stackBb,
    prune,
    stacks: available,
    verifiedStacks: VERIFIED_STACKS,
    spots,
    exploits: TOP_POOL_EXPLOITS,
    count: GTOW_BENCHMARKS.length,
  });
}
