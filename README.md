# MTT Exploit Trainer

Private exploitative NLH MTT trainer for Jesse Burrell, Jesse Kertland, and Stephanie.

- Online pool frequencies come verbatim from the December 2026 Poker Hands MDA (835,501 parsed hands). Empirical readouts show `n`.
- Live MTT lines use a labeled heuristic profile (3x–4x opens, multi-way limps, tight 3-betting), not fabricated MDA counts.
- Persistence uses Postgres when published (`DATABASE_URL`) and PGlite locally.

```bash
npm install
npm test
npm run dev
```
