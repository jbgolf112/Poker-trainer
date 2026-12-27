# C++ MTT solver: bug verification, fixes, and before/after tests

Saturday Dec 26, 2026 (Phoenix time, MST). Everything here was compiled and run on the box: 8 cores, 15 GB RAM, g++ 14.2 (installed for this job, since only gcc was present). All binaries were built with \`-O3 -march=native -pthread\`.

## Layout

| Path | What |
|---|---|
| \`solver/orig/\` | Clean extraction of eval.h, equity.cpp, pool.cpp, deep_t.cpp, icm.cpp, plus the bundle |
| \`solver/\` | Working copies with the fixes. \`icm.diff\` and \`deep_t.diff\` show the changes against orig |
| \`solver/inspect/\`, \`solver/inspect_fixed/\` | icm builds with a \`TREE=1\` tree inspector (and \`DUMP=<text>\` to list nodes) |
| \`bin/\` | \`eq.bin\` (N2=20000, N3=5000), \`p200two.bin\` (10 runouts, 200 groups, two measures), \`p50two.bin\` (same, 50 groups), and the binaries: \`*.orig\`, \`icm.fixed1\` (all-in fix only), \`icm.fixed\` (all fixes), \`deep_t\` (GR=169 + FOURBET switch) |
| \`runs/\` | Logs and outputs per test (\`t1\`, \`t2\`, \`t2long\`, \`t4\`, \`t5\`, \`t5long\`, \`t7\`), scenarios in \`runs/scen/\`, parser \`runs/parse_icm.py\` |

Build times: eq.bin about 2 min, p200two.bin about 1 min, p50two.bin 47 s.

Payouts: the final-table scenarios use the prize list from the bundle doc (1519 1096 794 576 417 306 224 164, no other tables). The uneven final table is 20/38/11/25/60/9/30/15, so seat 5 is the 9 bb button and seat 6 is the 30 bb small blind.

## Changes made

**icm.cpp**
1. Covering-shove fix: \`St\` gets \`bool sh[9]\`. \`act()\` sets \`s.sh[x] = true\` when \`a == 'A'\`, and \`allin()\` returns true when \`s.sh[x]\` is set.
2. Ported \`groups()\` from deep_t.cpp: \`GR=1\` splits each bucket by 8 hand types, and \`GR=169\` gives every hand class its own buckets. The default is GR=1, the same as deep_t.
3. Ported the \`OWMIN\` floor (default .0025) on the postflop regret weight.
4. Added \`BETS=2\` postflop sizes (25/50/100), as in deep_t.

**deep_t.cpp**
1. \`GR=169\` means full preflop memory (\`grp[h] = h\`, NB × 169).
2. \`FOURBET=1\` adds a small 4-bet to 2.2 × the 3-bet when the player is already in the pot and that size is below 0.45 × S. It is off by default.

**Not done: the ICM tie-chop fix.** eq.bin stores only equity, with ties already counted as half, and does not store the tie probability. Fixing chops needs new equity tables with win/tie/lose splits. The effect is tiny according to the audit.

## T1: ICM covering-shove bug

Counting every preflop node with \`na == 1\` is misleading. Most of those nodes are the deliberate "at most 3 players see a flop" cap, and they exist even with equal stacks. So the inspector splits forced-fold nodes into cap nodes (3 or more other players already committed) and bug nodes (2 or fewer committed, so the player could legally contest).

| Scenario | Preflop decision nodes | Forced-fold nodes (na==1, only F) | 3-player cap | **Bug forced folds** |
|---|---|---|---|---|
| Uneven FT, original | 3027 | 962 | 844 | **118** |
| Uneven FT, fixed | 3494 | 1138 | 1138 | **0** |
| Uneven FT, SB chip leader (14/28/9/40/22/17/70/12), original | 3176 | 1046 | 955 | **91** |
| Uneven FT, SB chip leader, fixed | 3419 | 1109 | 1109 | **0** |
| Equal 20 bb FT, original | 3439 | 981 | 981 | 0 |
| Equal 20 bb FT, fixed | 3439 | 981 | 981 | 0 |

The worked example from the audit is confirmed by the node dump:
- Original: \`0F1F2F3F4F5R6A seat7: F0.0\`. The big blind is forced to fold after the button raises and the small blind shoves.
- Fixed: \`0F1F2F3F4F5R6A seat7: F0.0 C14.0\`. The big blind can call.

**Solves on the uneven final table** (BETS=1, 2 threads, combo-weighted frequencies):

| Spot | Original, 60 s (2 runs) | All-in fix, 60 s (2 runs) | Original, 240 s | All-in fix, 240 s | All-in fix + GR=1, 240 s |
|---|---|---|---|---|---|
| **Button first in, all in** | 25.5 / 25.4 | 26.5 / 25.2 | **25.0** | **26.9** | **26.9** |
| Button first in, raise | 7.4 / 7.3 | 7.2 / 8.0 | 6.9 | 7.0 | 7.2 |
| SB iso after button raise (5R seat6), all in | 23.5 / 22.1 | 19.6 / 19.5 | 25.9 | 22.1 | 19.8 |
| SB facing button shove (5A seat6), call | 1.3 / 1.6 | 6.3 / 10.2 | 1.3 | 6.0 | 9.1 |
| SB facing button shove (5A seat6), all in | 17.5 / 17.1 | 11.1 / 7.4 | 17.6 | 11.4 | 8.2 |
| CO facing HJ raise (3R seat4), all in | | | 20.8 | 6.8 | 4.6 |
| Button facing SB shove after raising (5R6A seat5) | node not exported | F 81.8 / C 18.2 | not exported | F 81.9 / C 18.1 | F 82.4 / C 17.6 |

Each 60 s run took about 93 s wall time including a 20 s eval. Each 240 s run took about 275 s.

**Reading:** the bug is real and fixed, and it changes multiway spots where a covering shove happens. The SB's iso-shove drops about 4 points, the SB calls a button shove much more, and the CO's shove over the HJ drops 14 points. **It does not explain the button's preference for all in over a raise.** Button all-in stays at 25-27%, and if anything it rises slightly. Note that the "about 33%" figure in the summary was not reproduced here, even in the 240 s original run (25.0%). That figure may come from a different payout setup or a different weighting.

## T2: small blind 20 bb, chip EV (deep_t, BETS=2, 2 threads)

SB first-in frequencies:

| Setting | Train | Traversals | Fold | Limp | Raise | **All in** |
|---|---|---|---|---|---|---|
| GR=0 | 45 s (2 runs) | 15.1M / 11.2M | 17.7 / 17.8 | 46.1 / 45.6 | 10.6 / 11.8 | **25.6 / 24.8** |
| GR=1 (live setting) | 45 s (2 runs) | 11.5M / 11.4M | 17.9 / 16.5 | 46.5 / 49.4 | 12.0 / 12.7 | **23.5 / 21.4** |
| GR=169, 200 buckets (1.74 GB) | 45 s (2 runs) | 7.3M / 7.7M | 18.4 / 18.7 | 49.2 / 49.9 | 24.4 / 22.6 | **8.0 / 8.8** |
| GR=169, 50-bucket pool | 45 s | 8.9M | 17.4 | 50.4 | 18.0 | 14.2 |
| GR=0 | 180 s | 61.5M | 15.2 | 51.7 | 8.0 | 25.1 |
| GR=1 | 180 s | 68.5M | 17.2 | 47.3 | 8.9 | 26.6 |
| GR=169 | 180 s | 40.6M | 15.6 | 50.4 | 17.2 | 16.8 |
| GR=1 | 480 s | 174.8M | 16.1 | 49.3 | 9.7 | **24.8** |
| GR=169 | 480 s | 114.9M | 15.5 | 49.8 | 14.9 | **19.8** |

Reference from the summary: about 11% all in. The live full run had 23.0%.

**Reading:** full preflop memory clearly cuts the SB's excess all-ins, which supports the abstraction explanation. But the gain shrinks with training time: about 15 points at 45 s, 10 at 180 s, and 5 at 480 s (24.8 → 19.8). The all-in rate was still rising at 480 s, so a converged GR=169 value is not known yet. Part of the removed all-in mass moves to the small raise (14.9% vs 9.7%).

## T5: ICM small blind, equal 20 bb final table (2 threads)

SB first in:

| Setting | Train | Fold | **Limp** | Raise | **All in** |
|---|---|---|---|---|---|
| Original icm.cpp | 60 s (2 runs) | 14.8 / 12.8 | 3.9 / 3.7 | 22.7 / 20.8 | 58.7 / 62.7 |
| All-in fix only | 60 s | 13.7 | 4.3 | 19.6 | 62.4 |
| Fixed binary, GR=0 OWMIN=0 | 60 s | 14.4 | 4.0 | 20.8 | 60.8 |
| Fixed binary, GR=1 OWMIN=.0025 | 60 s (2 runs) | 14.7 / 11.2 | 5.4 / 4.8 | 19.2 / 23.0 | 60.6 / 61.0 |
| GR=169, 50-bucket pool (5.2 GB) | 60 s | 16.6 | **9.5** | 26.0 | **47.9** |
| Original icm.cpp | 240 s | 13.9 | **2.1** | 20.6 | 63.4 |
| GR=1 | 240 s | 10.8 | 3.9 | 16.6 | 68.7 |
| GR=169, 50-bucket pool | 240 s | 9.9 | **6.5** | 21.0 | 62.6 |

Reference: about 37% all in. The summary's long run had limp 0.4% and all in 66.9%.

**Reading:**
- GR=1 plus OWMIN does not bring ICM limps back, which matches what the doc says was already tried.
- GR=169 raises the limp rate (2.1 → 6.5% at 240 s) and cuts all-ins early (about 61 → 48% at 60 s). By 240 s, though, the all-in rate is back to about 63%.
- The limp rate still falls as training goes on, which fits the big-blind starvation loop (T4). That has not been tested yet.
- GR=169 with the 200-bucket pool needs about 21 GB on the 8-player ICM table, more than the box has, so the 50-bucket pool was used.

## T7/T8: CO opens, button 3-bets, CO acts (p=3, GR=0 OWMIN=0 BETS=1, 2 threads, 45 s)

The 4-player game stands in for UTG vs a button 3-bet. Path 0R1R. Folds are shown both combo-weighted over all 169 hands and weighted by the CO's own opening reach. The combo-weighted number is inflated by hands the CO never opens.

| Stack | Setting | Combo-weighted F / C / R / A | **Reach-weighted F** / C / R / A |
|---|---|---|---|
| 30 bb | baseline | 79.0 / 13.2 / – / 7.9 | **40.8** / 36.3 / – / 22.9 |
| 30 bb | GR=1 | 72.7 / 19.5 / – / 7.9 | **46.0** / 32.0 / – / 22.0 |
| 30 bb | FOURBET=1 | 78.6 / 13.4 / 2.7 / 5.2 | **41.2** / 35.1 / 8.2 / 15.5 |
| 40 bb | baseline | 81.8 / 11.2 / – / 7.1 | **47.4** / 31.3 / – / 21.4 |
| 40 bb | GR=1 | 81.0 / 12.0 / – / 7.0 | **56.0** / 22.7 / – / 21.3 |
| 40 bb | FOURBET=1 | 82.2 / 10.0 / 4.4 / 3.4 | **48.3** / 29.2 / 12.5 / 10.0 |

**Reading:** in these short runs, neither GR=1 nor the small 4-bet reduced the CO's folds to the 3-bet. The 4-bet is used (12.5% reach-weighted at 40 bb) but mostly replaces calls and shoves. These are 45 s runs with one seed each, so treat them as indicative only. FOURBET stays off by default. This also confirms the audit's warning: the combo-weighted fold (about 80%) is far above the reach-weighted fold (41-56%). Any trainer aggregate for spots like 0R5R should be reach-weighted.

## Conclusions

1. **The ICM covering-shove bug is proven and fixed.** Bug forced folds went from 118 to 0 on the uneven final table, and from 91 to 0 on the SB-chip-leader table. It changes multiway shove spots but not the button's first-in all-in rate.
2. **Full preflop memory (GR=169) is the strongest lever found for the SB over-shove.** In chip EV it takes the SB all-in rate from 24.8% to 19.8% at 480 s, and the gap is larger early. Under ICM it lifts limps but does not hold the all-in rate down at 240 s.
3. **GR=1 in ICM does not fix the ICM limp collapse.** The starvation hypothesis (T4) is still open.
4. The small 4-bet did not reduce folds to a 3-bet in the short test.

## Next recommended solve batch

1. GR=169 chip-EV SB at 20 bb, 2 threads, 30-40 min, to see where the all-in rate settles. Also run 30 bb.
2. ICM equal 20 bb with GR=169 on the 50-bucket pool, plus the T4 exploration fix: sample the other players' preflop actions with ε = 0.05 and weight by σ/q for the first third of training. Check whether the limp rate keeps falling.
3. Longer T7 runs (5 min, 2 seeds) at 30 and 40 bb with GR=169, to test the UTG/CO over-fold properly.
4. Before publishing deeper trainer stats, switch the aggregates to reach-weighted frequencies.
5. Later: double-precision accumulators, pausing workers during discounting, and tie-split equity tables.
