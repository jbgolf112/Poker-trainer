# GTO Wizard MTT Audit & 3-Way Spot Benchmarks (Dec 26, 2026)

Account audited read-only (0 credits spent; 500 Power Credits intact; 0/150,000 Tournament analyze quota used; NLH Tournament Monthly Elite).

## 3-Way Benchmark: GTO Wizard vs. Fixed C++ Solver vs. Real 835,501-Hand MTT Pool (Poker Hands MDA)

| Spot | GTO Wizard (8-max, 0.125bb ante) | Fixed C++ Solver | Real 835k Online Pool (MDA) | Key Exploit Gap |
|---|---|---|---|---|
| **20bb ChipEV — SB Unopened** | Fold 15.1%, Limp **54.2%**, Raise 3x 19.9%, All-In **10.7%** | GR=169: Raise 14.9%, All-In 19.8% | Limp **34.6%** (15–40bb, n=63,322); BB checks behind **67.3%** | Pool under-limps SB & massively under-punishes SB limps from BB |
| **20bb ChipEV — BTN Unopened** | Fold 58.5%, Raise 2x **37.2%**, All-In **4.3%** | — | Raise **31.1%**, All-In **4.8%** (18–25bb, n=25,224) | Pool opens ~5.6% tighter than GTO |
| **20bb ChipEV — BB vs BTN 2x** | Fold **12.3%**, Call **67.8%**, 3-bet 6x 5.1%, All-In **14.8%** | — | Fold **39.9%**, Call **46.2%**, 3-bet 5.7%, All-In **8.2%** (18–25bb, n=29,510) | Pool over-folds BB by **+27.6%** and under-shoves by **-6.6%** -> widen BTN opens |
| **30bb ChipEV — CO vs BTN 3-Bet** | Fold **33.2%**, Call 44.7%, 4-bet 11x **0.1%**, All-In **22.0%** | Reach-weighted Fold **40.8%** | Openers vs 3-bet (15–40bb, n=69,020): Fold **51.8%**, Non-AI 4-bet **1.8%** | Pool over-folds to 3-bets by **+10 to +18%** and rarely 4-bet bluffs |
| **40bb ChipEV — CO vs BTN 3-Bet** | Fold **41.9%**, Call 38.4%, 4-bet 13.65x **4.8%**, All-In **14.9%** | Reach-weighted Fold **47.4%** | Openers vs 3-bet (15–40bb): Fold **51.8%**, Non-AI 4-bet **1.8%** | Even GTO barely 4-bets non-AI at 30–40bb; humans fold way too much |
| **60bb ChipEV — BTN & BB vs BTN** | BTN Raise 2.2x **54.3%**; BB Fold **14.1%**, Call **70.8%**, 3-bet **15.2%** | — | — | High-frequency deep-stack baseline |
| **20bb ICM FT — SB Unopened** | Fold 17.7%, Limp **27.8%**, Raise 3x 17.1%, All-In **37.3%** | Fixed uneven FT bug (118 -> 0 nodes) | — | ICM shifts SB from 10.7% shove (ChipEV) to **37.3%** shove on symmetric FT |
| **20bb ICM FT — BTN Unopened** | Fold 63.5%, Raise 2x **25.8%**, All-In **10.7%** | — | — | Tighter opens, higher shove share under FT ICM |

## Account & Platform Summary
- **Plan:** NLH Tournament Monthly Elite ($169/mo, renews 1/17/2027), 500 Power Credits (~2 Custom Aggregated Reports), 0/150,000 Tournament HH analysis quota used.
- **Elite AI Features (no Ultra locks seen):** Preflop ICM AI (2–9 players, STD/PKO), Player Profiles (GTO, Fish, Calling Station, Glass Cannon, Maniac, Nit, TAG, LAG, custom), Screenshot-to-ICM, daily room presets.
- **Dec 21, 2026 Upgrades:** Up to 5 preflop overlimps / 6-way flops, ICM from screenshot, unlimited field size, Other Tables stack panel, 1-click ICM/ChipEV toggle, 0.5s 3-way solves, flop-to-river Aggregated Reports.
- **MTT Trainer Leaks (7,541 MTT hands, 78% score, 775.6bb lost):** 3-bet pots #1 (524h, 59%, 215.5bb, 0.41bb/h); 4-bet pots (99h, 67%, 66.3bb, 0.67bb/h); SRP (1,830h, 67%, 215.1bb, 0.12bb/h).

## Ultra-Short Push/Fold Sweep — 4bb–9bb ChipEV + 10bb Final Table ICM
8-max, symmetric stacks, 0.125bb ante, verified 1,326 combos each.

### ChipEV 4bb
- **UTG unopened:** Fold 71.8% | All-in 28.2%
- **CO unopened:** Fold 58.8% | All-in 41.2%
- **BTN unopened:** Fold 49.8% | All-in 50.2%
- **SB unopened:** Fold 20.2% | Limp 0.0% | Raise 2x 0.4% | All-in 79.4%
- **BB vs BTN All-in:** Fold 52.6% | Call 47.4%

### ChipEV 5bb
- **UTG unopened:** Fold 74.6% | All-in 25.4%
- **CO unopened:** Fold 60.5% | All-in 39.5%
- **BTN unopened:** Fold 52.7% | All-in 47.3%
- **SB unopened:** Fold 23.1% | Limp 0.6% | Raise 2x 0.3% | All-in 76.0%
- **BB vs BTN All-in:** Fold 61.7% | Call 38.3%

### ChipEV 6bb
- **UTG unopened:** Fold 77.1% | All-in 22.9%
- **CO unopened:** Fold 63.7% | All-in 36.3%
- **BTN unopened:** Fold 54.1% | All-in 45.9%
- **SB unopened:** Fold 22.5% | Limp 8.6% | Raise 2x 0.1% | All-in 68.8%
- **BB vs BTN All-in:** Fold 65.8% | Call 34.2%

### ChipEV 7bb
- **UTG unopened:** Fold 79.3% | All-in 20.7%
- **CO unopened:** Fold 65.5% | All-in 34.5%
- **BTN unopened:** Fold 55.8% | All-in 44.2%
- **SB unopened:** Fold 22.3% | Limp 13.4% | All-in 64.3%
- **BB vs BTN All-in:** Fold 68.4% | Call 31.6%

### ChipEV 8bb
- **UTG unopened:** Fold 80.6% | All-in 19.4%
- **CO unopened:** Fold 66.9% | All-in 33.1%
- **BTN unopened:** Fold 58.1% | All-in 41.9%
- **SB unopened:** Fold 22.9% | Limp 16.4% | All-in 60.6%
- **BB vs BTN All-in:** Fold 70.8% | Call 29.2%

### ChipEV 9bb
- **UTG unopened:** Fold 81.9% | Raise 2x 1.8% | All-in 16.3%
- **CO unopened:** Fold 68.1% | All-in 31.9%
- **BTN unopened:** Fold 59.7% | All-in 40.3%
- **SB unopened:** Fold 22.4% | Limp 22.9% | Raise 2x 0.1% | All-in 54.5%
- **BB vs BTN All-in:** Fold 71.5% | Call 28.5%

### ICM Final Table 10bb (`MTTGeneral_ICM8m1000PTFT`)
- **UTG unopened:** Fold 85.5% | Raise 2x 7.6% | All-in 6.9%
- **BTN unopened:** Fold 50.6% | Raise 2x 8.6% | All-in 40.8%
- **SB unopened:** Fold 14.5% | Limp 0.0% | Raise 2.25x 8.4% | All-in 77.1%

## Expanded Stack-Depth Sweep — Batch 1 (10bb, 15bb, 25bb ChipEV + 15bb/30bb FT ICM + 25bb Bubble ICM)
Pulled read-only from GTO Wizard Study (8-max, symmetric stacks, 0.125bb ante, 0 Power Credits spent):

### ChipEV 10bb (`MTTGeneral_8m`, depth 10.125)
- **UTG unopened:** Fold 83.1% | Raise 2x 4.4% | All-in 10bb 12.5%
- **BTN unopened:** Fold 61.0% | Raise 2x 5.6% | All-in 10bb 33.5%
- **SB unopened:** Fold 22.5% | Limp 26.9% | Raise 2x 1.6% | All-in 10bb 48.9%
- **BB vs BTN All-in 10bb:** Fold 69.2% | Call 30.8%

### ChipEV 15bb (`MTTGeneral_8m`, depth 15.125)
- **UTG unopened:** Fold 84.4% | Raise 2x 15.5% | All-in 15bb 0.1%
- **BTN unopened:** Fold 61.7% | Raise 2x 18.1% | All-in 15bb 20.2%
- **SB unopened:** Fold 16.6% | Limp 48.0% | Raise 2.5x 11.5% | All-in 15bb 23.9%
- **BB vs BTN 2x (SB folds):** Fold 22.5% | Call 59.7% | 3-bet 5x 2.2% | All-in 15bb 15.6%

### ChipEV 25bb (`MTTGeneral_8m`, depth 25.125)
- **BTN unopened:** Fold 54.9% | Raise 2x 45.1% | All-in 25bb 0.0%
- **SB unopened:** Fold 15.2% | Limp 55.0% | Raise 3x 24.4% | All-in 25bb 5.4%
- **BB vs BTN 2x (SB folds):** Fold 11.3% | Call 69.0% | 3-bet 6.5x 7.2% | All-in 25bb 12.5%
- **CO unopened:** Fold 66.0% | Raise 2x 34.0%
- **BTN vs CO 2x:** Fold 78.0% | Call 10.5% | 3-bet 5x 4.8% | All-in 25bb 6.6%
- **CO vs BTN 3-bet 5x:** Fold 30.1% | Call 44.8% | 4-bet 10x 0.3% | All-in 25bb 24.8%

### ICM Final Table 15bb (`MTTGeneral_ICM8m1000PTFT`, depth 15.125)
- **BTN unopened:** Fold 59.8% | Raise 2x 15.9% | All-in 15bb 24.3%
- **SB unopened:** Fold 20.8% | Limp 0.4% | Raise 3x 16.1% | All-in 15bb 62.7%

### ICM Final Table 30bb (`MTTGeneral_ICM8m1000PTFT`, depth 30.125)
- **BTN unopened:** Fold 57.3% | Raise 2x 42.7% | All-in 30bb 0.0%
- **SB unopened:** Fold 5.6% | Limp 85.4% | Raise 4.5x 9.0% | All-in 30bb 0.0%

### ICM Near Bubble 25bb (`MTTGeneral_ICM8m1000PTBUBBLE152PT`, depth 25.125)
- **BTN unopened:** Fold 57.9% | Raise 2x 42.1% | All-in 25bb 0.0%
- **SB unopened:** Fold 9.6% | Limp 77.7% | Raise 3x 12.7% | All-in 25bb 0.0%

## Expanded Stack-Depth Sweep — Batch 2 (50bb, 80bb, 100bb ChipEV + 40bb FT & Bubble ICM)
Pulled read-only from GTO Wizard Study (8-max, symmetric stacks, 0.125bb ante, 0 Power Credits spent; account still at 500/500):

### ChipEV 50bb (`MTTGeneral_8m`, depth 50.125)
- **UTG unopened:** Fold 82.7% | Raise 2x 17.3% | All-in 0.0%
- **BTN unopened:** Fold 46.2% | Raise 2.1x 53.8% | All-in 0.0%
- **SB unopened:** Fold 13.1% | Limp 68.3% | Raise 3.5x 18.6% | All-in 0.0%
- **BB vs BTN 2.1x (SB folds):** Fold 11.3% | Call 73.0% | 3-bet 9.97x 15.6% | All-in 0.0%
- **CO vs BTN 3-bet 6.82x (CO opened 2.1x):** Fold 42.3% | Call 37.0% | 4-bet 14.32x 11.1% | All-in 9.6%

### ChipEV 80bb (`MTTGeneral_8m`, depth 80.125)
- **UTG unopened:** Fold 83.0% | Raise 2x 17.0% | All-in 0.0%
- **BTN unopened:** Fold 45.4% | Raise 2.3x 54.6% | All-in 0.0%
- **SB unopened:** Fold 10.0% | Limp 79.4% | Raise 3.5x 10.6% | All-in 0.0%
- **BB vs BTN 2.3x (SB folds):** Fold 18.0% | Call 66.9% | 3-bet 11.5x 15.0% | All-in 0.0%
- **CO vs BTN 3-bet 8.25x (CO opened 2.2x):** Fold 49.8% | Call 32.1% | 4-bet 18.97x 16.0% | All-in 2.1%

### ChipEV 100bb (`MTTGeneral_8m`, depth 100.125)
- **UTG unopened:** Fold 83.1% | Raise 2.1x 16.9% | All-in 0.0%
- **BTN unopened:** Fold 45.6% | Raise 2.5x 54.4% | All-in 0.0%
- **SB unopened:** Fold 9.6% | Limp 81.4% | Raise 3.5x 9.0% | All-in 0.0%
- **BB vs BTN 2.5x (SB folds):** Fold 22.8% | Call 62.8% | 3-bet 13.12x 14.4% | All-in 0.0%
- **CO vs BTN 3-bet 8.8x (CO opened 2.2x):** Fold 51.3% | Call 32.2% | 4-bet 22x 16.1% | All-in 0.4%

### ICM Final Table 40bb (`MTTGeneral_ICM8m1000PTFT`, depth 40.125)
- **BTN unopened:** Fold 53.4% | Raise 2.1x 46.6% | All-in 0.0%
- **SB unopened:** Fold 10.9% | Limp 85.1% | Raise 4x 3.0% | All-in 1.0%

### ICM Near Bubble 40bb (`MTTGeneral_ICM8m1000PTBUBBLE152PT`, depth 40.125)
- **BTN unopened:** Fold 48.7% | Raise 2.1x 51.3% | All-in 0.0%
- **SB unopened:** Fold 12.8% | Limp 67.4% | Raise 2x 19.8% | All-in 0.0%
