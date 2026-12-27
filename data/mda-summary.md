# Poker Hands MDA — December 2026 MTT population stats

Source: 4 Poker Hands MDA free packs (December 2026), copied to `/workspace/poker-trainer/mda-raw/` (originals kept in `/home/box/Downloads/`).
Parser: `/workspace/poker-trainer/parse_mda.py` (streams from the zips with `zipfile` + multiprocessing, 8 cores) → raw counters → `/workspace/poker-trainer/aggregate_mda.py` → `/workspace/poker-trainer/data/mda-population-stats.json`.

## Coverage

| Room | Files / tournaments | Hands in files | Hands parsed | Skipped | Format |
|---|---:|---:|---:|---:|---|
| PokerStars | 175 | 376,147 | 376,102 | 45 (no BB posted) | PS text |
| WPN | 60 | 117,071 | 117,071 | 0 | WPN text |
| iPoker | 92 | 227,609 | 227,578 | 31 (no BB / HU no SB) | XML (one `<root>` per hand) |
| CoinPoker | 89 | 114,801 | 114,750 | 51 (no BB / blind order) | PS-style text |
| **Total** | **416** | **835,628** | **835,501 (99.98%)** | **127** | |

Each file is one tournament, and no hand IDs repeat. Buy-ins run from $4.40 to $44 (iPoker €5–€30, CoinPoker ₮5.50–₮44).
Stakes tiers: **micro/low ≤ 11** = 470,225 hands; **mid ≥ 12** = 365,403 hands. EUR and USDT use the nominal buy-in with no FX conversion.
Table sizes by hands dealt: mostly 7- and 8-max. CoinPoker is mostly 7-max, and PokerStars has 6,740 heads-up hands.

## How the stats are defined (short)

- **Stack** = chips behind after antes, in bb. Buckets: <12, 12–18, 18–25, 25–35, 35–50, 50+; plus overlapping **15–40bb** and <18bb. RFI uses the player's own stack. Facing an open or a 3-bet uses the effective stack (min of the two players). Postflop uses the effective stack at the flop.
- **Positions** are normalized across 2- to 9-handed tables: UTG, UTG+1, UTG+2 (9-max only), LJ, HJ, CO, BTN, SB, BB. The heads-up button counts as SB. Dead button and dead SB are handled.
- **RFI** = first action when nobody has entered yet. "Raise" means a non-all-in open, split into ≤2.5bb and >2.5bb. "Shove" means any open all-in.
- **Facing RFI** = exactly one raise so far, with no limpers and no callers. **Facing 3-bet** = the opener's next action, with nobody calling in between. Versions that include callers are stored separately in the JSON.
- **Postflop** = pots that are heads-up on the flop, split into SRP (1 preflop raise) and 3BP (2 raises). IP/OOP on c-bet and barrel stats is the preflop aggressor's position. On fold stats it is the defender's position.
- Every cell stores `n` (opportunities), raw counts and percentages.

## Biggest empirical population tendencies (overall pool)

The GTO comparisons below are **rough, widely cited solver tendencies, not outputs from our solver or GTO Wizard**. Treat them as direction only until they are checked against the fixed solver or GTO Wizard node by node.

1. **SB limps a lot in blind-vs-blind pots at 15–40bb.** SB limp 34.6% (n=63,322), raise 29.0%, shove 6.7%, fold 29.7%. By bucket: 18–25bb limp 35.2% (n=21,803), 25–35bb 36.3% (n=22,487), 35–50bb 34.9% (n=20,388). Modern solver SB strategies at these depths lean raise-or-fold or mix in limps much less often, so the pool's SB range is limp-heavy. That makes BB iso-raises more valuable.
2. **BB lets SB limps go too often.** BB vs SB limp at 15–40bb: check 67.3%, iso-raise 25.1%, iso-shove 7.5% (n=21,918). At 25–35bb BB checks 67.4% (n=8,171). Against a limp-heavy, capped SB range, checking two thirds of the time gives up initiative.
3. **Open-limps from non-SB seats.** About 4% of unopened spots are limps at every position except SB (15–40bb: UTG 4.0% n=208,012; BTN 4.1% n=82,391). Solver play almost never open-limps these seats at these depths, so these limps are a clear leak and easy to isolate.
4. **Late-position opens are on the tight side at 18–25bb.** BTN RFI raise 31.1% + shove 4.8% = 35.9% entered by raising (n=25,224). CO 24.9% + 2.2% (n=38,595). At 25–35bb, BTN is 37.5% + 2.1% (n=32,053). Typical solver BTN opens at 20–30bb are wider than this, so blind steals are under-used and 3-bet/reshove pressure on these opens is cheaper.
5. **BB defends by calling and rarely 3-bets small.** BB vs BTN open, 15–40bb: fold 39.9%, call 46.2%, 3-bet 5.7%, 3-bet shove 8.2% (n=29,510). BB vs SB: fold 47.7% (n=22,608). BB vs CO: fold 42.3% (n=26,364). At 18–25bb, BB vs BTN folds 41.4% and calls 43.5% (n=9,926). The pool's BB is passive: it flats a lot and puts in non-all-in 3-bets rarely. Against that, small c-bets and delayed barrels win pots.
6. **Players in position rarely 3-bet or call opens; they mostly fold.** BTN vs CO open, 15–40bb: fold 76.5%, call 13.4%, 3-bet 6.3%, 3-bet shove 3.8% (n=45,138). CO facing any earlier open folds 80.8% (n=133,557). Cold-calling in position is uncommon, so opens from late position get through often.
7. **Openers fold to 3-bets about half the time at 15–40bb.** Fold 51.8%, call 34.9%, 4-bet 1.8%, 4-bet shove 11.4% (n=69,020). At 25–35bb the fold is 53.5% (n=24,888). With 4-bets this rare, 3-bet bluffs and reshoves print against the pool's opens.
8. **Flop c-bets in single-raised pots are very frequent in position and much lower out of position.** SRP 15–40bb: IP c-bet 78.0% (n=66,421), OOP c-bet 59.4% (n=24,662). 3BP: IP 83.5% (n=7,735), OOP 77.1% (n=5,690). Solvers usually c-bet IP at high frequency too, but the OOP rate near 60% leaves a lot of checked flops that can be attacked.
9. **Defenders fold to SRP flop c-bets less than pot odds usually require when OOP, and much less when IP.** SRP 15–40bb fold to c-bet: defender OOP 46.8% (n=51,828), defender IP 37.0% (n=14,658). Check-raise by the OOP defender is 12.8% (n=51,670). At 18–25bb the OOP fold is 47.4% (n=16,258). The pool continues wide, so bluff c-bets do worse and value bets do better.
10. **Turn barrels come about half the time, and defenders keep calling.** SRP turn barrel after a called flop c-bet, 15–40bb: 54.3% (n=26,422). Fold to the turn barrel: 43.4% (n=14,341). River triple barrel: 54.8% (n=4,996), and fold to it 47.2% (n=2,739). When the PFA checks the flop in an SRP, the delayed turn c-bet is 46.1% (n=15,779).

## Room and stakes differences (15–40bb)

| Slice | BTN RFI raise / shove | SB limp (SB vs BB) | BB fold vs BTN open | Opener fold vs 3-bet | SRP IP / OOP flop c-bet | SRP OOP fold to flop c-bet |
|---|---|---|---|---|---|---|
| Overall | 33.8% / 4.0% (n=82,391) | 34.6% (n=63,322) | 39.9% (n=29,510) | 51.8% (n=69,020) | 78.0% / 59.4% | 46.8% (n=51,828) |
| PokerStars | 32.6% / 4.3% (n=36,029) | 35.0% (n=27,714) | 39.6% (n=12,472) | 50.1% (n=30,347) | 77.6% / 60.2% | 47.1% (n=22,827) |
| WPN | 34.9% / 4.4% (n=10,640) | 32.1% (n=8,428) | 40.4% (n=3,956) | 52.5% (n=10,539) | 78.9% / 58.0% | 47.6% (n=7,892) |
| iPoker | 34.3% / 3.9% (n=17,542) | 36.5% (n=13,885) | 38.0% (n=6,602) | 52.5% (n=16,029) | 80.4% / 60.8% | 45.5% (n=12,531) |
| CoinPoker | 35.2% / 3.2% (n=18,180) | 33.3% (n=13,295) | 42.2% (n=6,480) | 54.7% (n=12,105) | 75.2% / 56.4% | 46.9% (n=8,578) |
| Micro/low ≤11 | 33.1% / 3.9% (n=49,196) | 34.0% (n=36,916) | 41.7% (n=16,566) | 50.5% (n=36,538) | 77.0% / 60.2% | 47.3% (n=28,126) |
| Mid ≥12 | 34.9% / 4.0% (n=33,195) | 35.5% (n=26,406) | 37.7% (n=12,944) | 53.3% (n=32,482) | 79.3% / 58.5% | 46.1% (n=23,702) |

The rooms are close to each other. CoinPoker folds the most to 3-bets and c-bets the least. iPoker limps SB the most and c-bets the most. Micro/low stakes fold the BB more against BTN opens (41.7% vs 37.7%).

## Files

- `/workspace/poker-trainer/data/mda-population-stats.json`: slices `overall`, `by_room`, `by_stakes_tier`, `by_room_and_stakes_tier`, plus a flat `node_lock_flat` list (51,676 rows: slice, stat, keys, action, pct, count, n) for solver node-locking and the web UI.
- Caveats: postflop river samples get small (3BP river cells are often n<100). Positions come from blind posts, and a check against the summary labels agreed except for CoinPoker, whose summaries label the BB as "small blind". Antes that put a player all-in are kept, and such players rarely act.
