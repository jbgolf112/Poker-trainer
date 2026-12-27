# MTT Exploit Trainer

Private exploitative NLH MTT trainer for Jesse Burrell, Jesse Kertland, and Stephanie.

- Online pool frequencies come verbatim from the full-year 2026 Poker Hands MDA (6,800,807 parsed hands across 3,670 tournaments). Empirical readouts show `n`.
- Verified GTO Wizard spots span 4bb–100bb, including ultra-short push/fold and 10bb final-table ICM.
- 30bb ChipEV Drill Arena also deals the four extracted 1,755-flop postflop nodes: 3-bet pot CO vs BTN and SRP BB vs BTN, graded from the saved GTO Wizard LAG-IP texture reports.
- Practice can switch between Single Spot and Full Hand (Pre → River). Turn and river lines use the verified 25-35bb 2026 MDA cells.
- The Burrell profile shows Jesse’s 7,548-hand GTO Wizard audit, pot-type leaks, study roadmap, and top-10 blunder replays.
- Study is a position-by-position Solution Browser: stack, format, table pool, and the Jesse K `<3%` prune sit above one-seat action columns, a live 13×13 matrix, node-lock sliders, and Drill this spot.
- Downstream deals stay inside Hero’s prior range: facing a 3-bet uses the opening range, facing a 4-bet uses the 3-bet range, and postflop uses the open, call, or 3-bet range that reached that node. First-to-act preflop spots still deal the full deck. Study matrices dim hands with 0% reach.
- Jesse Kertland’s `<3%` frequency prune is on by default and toggleable in Drill Arena, Study, and Node-Lock Lab.
- The default human-pool exploit baseline is the five verified 2026 MDA vs GTO Wizard exploits.
- Live MTT lines use a labeled heuristic profile (3x–4x opens, multi-way limps, tight 3-betting), not fabricated MDA counts.
- Persistence uses Postgres when published (`DATABASE_URL`) and PGlite locally.

```bash
npm install
npm test
npm run dev
```
