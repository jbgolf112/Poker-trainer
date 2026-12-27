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
