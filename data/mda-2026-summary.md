# Poker Hands MDA — full-year 2026 MTT population stats

Output: `/workspace/poker-trainer/data/mda-2026-full-year-stats.json` (same schema as `mda-population-stats.json`, plus `by_month` and `key_frequencies_15_40bb`).  
Pipeline: `/workspace/poker-trainer/mda-2026/download.py` → `extract.py` (unar + rarfile recovery) → `parse_month.py` (uses `parse_mda.py`, 8 processes) → `aggregate_2026.py` (reuses `aggregate_mda.py` slice builder). Per-month results: `/workspace/poker-trainer/mda-2026/monthly/<month>.json` (+ `.pkl` raw counters). Compressed archives kept in `/workspace/poker-trainer/mda-2026/archives/` (disk has ~100 GB free).

## Totals

- All 12 months of 2026 parsed (11 newly downloaded + December). **6,801,664 hands** in the 2026 dataset, **6,800,807 parsed** (99.99%), **3,670 tournaments**.
- Rooms: PokerStars.com, WPN, CoinPoker, and iPoker.com only. Skipped HM3/PT4/H2N duplicate packs, PokerStars ES/IT, iPoker fr-es, and other rooms (Chico, Pacific, PD, WMX, WPT).
- iPoker.com free packs exist only for **Oct, Nov, Dec 2026**; Jan–Sep have PokerStars, WPN and CoinPoker only.
- Removed **43,662 repeated hand records** (same hand ID written more than once inside a file, in Jul–Nov PokerStars/WPN files), keeping the most complete copy. No hand ID appears in more than one file or month.
- Excluded **21,321 CoinPoker hands dated 2025-09-05** (68 files) that were inside the September 2026 pack.
- Parser fixes for older formats (December results unchanged, verified counter-for-counter): CoinPoker Jan–Mar 2026 header `(sb/bb ante X play)`, WPN blind posts ending in `and is all-in`, 5 CoinPoker `raises -N to M` lines, and UTF-8 BOM-prefixed PokerStars hand headers (Jan–Sep) that previously glued a hand onto the previous one.

## By month

| Month | Rooms | Tournaments | Hands (2026, deduped) | Parsed | PokerStars | WPN | CoinPoker | iPoker | Dup. records removed | Non-2026 excluded |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-01 | CoinPoker, PokerStars, WPN | 258 | 522,947 | 522,866 | 332,111 | 171,528 | 19,227 | — | 0 | 0 |
| 2026-02 | CoinPoker, PokerStars, WPN | 276 | 477,492 | 477,449 | 303,920 | 138,838 | 34,691 | — | 0 | 0 |
| 2026-03 | CoinPoker, PokerStars, WPN | 301 | 472,527 | 472,485 | 286,700 | 164,812 | 20,973 | — | 0 | 0 |
| 2026-04 | CoinPoker, PokerStars, WPN | 255 | 342,595 | 342,568 | 194,197 | 131,281 | 17,090 | — | 0 | 0 |
| 2026-05 | CoinPoker, PokerStars, WPN | 293 | 548,480 | 548,417 | 272,240 | 207,859 | 68,318 | — | 0 | 0 |
| 2026-06 | CoinPoker, PokerStars, WPN | 259 | 283,326 | 283,294 | 108,263 | 133,384 | 41,647 | — | 0 | 0 |
| 2026-07 | CoinPoker, PokerStars, WPN | 275 | 415,801 | 415,747 | 104,585 | 169,371 | 141,791 | — | 1,810 | 0 |
| 2026-08 | CoinPoker, PokerStars, WPN | 272 | 617,560 | 617,494 | 231,855 | 274,481 | 111,158 | — | 4,141 | 0 |
| 2026-09 | CoinPoker, PokerStars, WPN | 264 | 517,995 | 517,926 | 363,943 | 88,823 | 65,160 | — | 6,978 | 21,321 |
| 2026-10 | CoinPoker, PokerStars, WPN, iPoker | 399 | 903,865 | 903,727 | 412,987 | 118,736 | 117,973 | 254,031 | 16,127 | 0 |
| 2026-11 | CoinPoker, PokerStars, WPN, iPoker | 402 | 863,448 | 863,333 | 405,392 | 110,487 | 103,975 | 243,479 | 14,606 | 0 |
| 2026-12 | CoinPoker, PokerStars, WPN, iPoker | 416 | 835,628 | 835,501 | 376,102 | 117,071 | 114,750 | 227,578 | 0 | 0 |
| **Total** | | **3,670** | **6,801,664** | **6,800,807** | **3,392,295** | **1,826,671** | **856,753** | **725,088** | **43,662** | **21,321** |

## By room (full year)

| Room | Files | Tournaments | Hands | Parsed | Skipped |
|---|---:|---:|---:|---:|---:|
| PokerStars | 1,865 | 1,865 | 3,392,736 | 3,392,295 | 441 |
| WPN | 575 | 575 | 1,826,709 | 1,826,671 | 38 |
| iPoker | 260 | 260 | 725,186 | 725,088 | 98 |
| CoinPoker | 1,038 | 970 | 857,033 | 856,753 | 280 |

CoinPoker files = 1,038 includes the 68 excluded 2025 files; its 970 tournaments are the 2026 ones.

Pack-month vs hand dates: the March CoinPoker pack is dated 2026-02-27, the April WPN pack is dated 2026-03, and the May PokerStars pack has 6,078 hands dated April. All are 2026 and stay in the pack month they shipped in.

## Key 15–40bb population frequencies: full-year 2026 vs December 2026

| Spot (15–40bb) | Full-year 2026 | n | Dec 2026 | n |
|---|---:|---:|---:|---:|
| BTN RFI (unopened) | 34.13% | 723,503 | 33.82% | 82,391 |
| BTN RFI shove | 4.22% | 723,503 | 3.97% | 82,391 |
| BTN RFI limp | 3.23% | 723,503 | 4.11% | 82,391 |
| CO RFI raise | 26.68% | 1,077,356 | 26.53% | 123,991 |
| SB vs BB unopened: limp | 34.38% | 539,283 | 34.61% | 63,322 |
| SB vs BB unopened: raise | 28.23% | 539,283 | 29.01% | 63,322 |
| SB vs BB unopened: shove | 7.1% | 539,283 | 6.69% | 63,322 |
| BB vs SB limp: check | 67.28% | 185,383 | 67.32% | 21,918 |
| BB vs SB limp: iso-raise | 25.36% | 185,383 | 25.08% | 21,918 |
| BB vs BTN open: fold | 40.35% | 258,217 | 39.92% | 29,510 |
| BB vs BTN open: call | 45.62% | 258,217 | 46.2% | 29,510 |
| BB vs BTN open: 3-bet | 5.7% | 258,217 | 5.65% | 29,510 |
| BB vs BTN open: 3-bet shove | 8.33% | 258,217 | 8.23% | 29,510 |
| BB vs SB open: fold | 48.74% | 190,481 | 47.73% | 22,608 |
| BTN vs CO open: fold | 77.08% | 384,847 | 76.45% | 45,138 |
| Opener vs 3-bet (all): fold | 53.18% | 607,682 | 51.81% | 69,020 |
| Opener vs 3-bet: call | 33.47% | 607,682 | 34.93% | 69,020 |
| Opener vs 3-bet: 4-bet | 1.72% | 607,682 | 1.84% | 69,020 |
| Opener vs 3-bet: 4-bet shove | 11.63% | 607,682 | 11.43% | 69,020 |
| CO vs BTN 3-bet: fold | 55.18% | 33,555 | 54.66% | 3,884 |
| SRP flop c-bet IP | 78.02% | 582,311 | 78.03% | 66,421 |
| SRP flop c-bet OOP | 58.1% | 209,663 | 59.44% | 24,662 |
| SRP fold to flop c-bet (defender OOP) | 46.79% | 454,222 | 46.75% | 51,828 |
| SRP fold to flop c-bet (defender IP) | 36.9% | 121,769 | 36.99% | 14,658 |
| SRP turn barrel | 54.28% | 228,181 | 54.28% | 26,422 |
| 3BP flop c-bet IP | 84.18% | 67,900 | 83.5% | 7,735 |

## By room, full year (15–40bb)

| Room | BTN RFI raise / shove | SB limp (SB vs BB) | BB fold vs BTN open | Opener fold vs 3-bet |
|---|---|---|---|---|
| PokerStars | 33.3% / 4.47% (n=358,335) | 35.1% (n=266,402) | 40.07% (n=124,448) | 52.15% (n=294,093) |
| WPN | 35.31% / 4.44% (n=168,207) | 32.68% (n=128,504) | 40.47% (n=64,156) | 53.34% (n=172,788) |
| iPoker | 34.04% / 3.93% (n=54,999) | 35.7% (n=42,339) | 38.33% (n=20,281) | 52.31% (n=49,257) |
| CoinPoker | 34.85% / 3.46% (n=141,962) | 34.1% (n=102,038) | 41.73% (n=49,332) | 56.65% (n=91,544) |

## By month (15–40bb)

| Month | BTN RFI raise | SB limp | BB check vs SB limp | BB fold vs BTN open | Opener fold vs 3-bet |
|---|---:|---:|---:|---:|---:|
| 2026-01 | 33.95% | 35.05% | 68.11% | 41.19% | 53.9% |
| 2026-02 | 33.96% | 35.8% | 66.92% | 39.41% | 54.21% |
| 2026-03 | 34.28% | 34.95% | 67.05% | 40.02% | 55.17% |
| 2026-04 | 34.65% | 33.54% | 66.5% | 40.35% | 54.35% |
| 2026-05 | 34.03% | 33.94% | 67.28% | 40.53% | 52.55% |
| 2026-06 | 35.05% | 35.12% | 64.85% | 39.98% | 55.04% |
| 2026-07 | 34.97% | 34.71% | 66.57% | 40.9% | 55.21% |
| 2026-08 | 34.92% | 34.26% | 66.91% | 40.09% | 54.81% |
| 2026-09 | 33.05% | 33.68% | 68.93% | 41.17% | 51.05% |
| 2026-10 | 33.62% | 34.45% | 68.0% | 40.36% | 51.16% |
| 2026-11 | 34.13% | 33.13% | 67.22% | 40.36% | 52.12% |
| 2026-12 | 33.82% | 34.61% | 67.32% | 39.92% | 51.81% |

Note: in `aggregate_mda.py`, `facing_limpers_excl_bb_vs_sb_limp` writes one cell per stack bucket per position and each position overwrites the previous, so that one stat reflects a single position rather than all positions. This behavior is identical in the December file and was left unchanged to keep the schema/behavior the same.
