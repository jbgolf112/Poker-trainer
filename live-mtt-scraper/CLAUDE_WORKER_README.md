# Live MTT scraper — Claude Code worker (Windows PC)

This folder is a self-contained copy of the live-stream hand scraper used to build the MTT trainer.
It turns public YouTube broadcasts of **live No-Limit Hold'em tournaments** into PokerStars-style hand histories.

**Scope is strict: 2026 live NLH MTTs only. Zero cash games.** The queue `batch_2026_queue_claude.json`
contains only PokerGO 2026 live NLH MTT streams (43 streams, 181.79 h, all public `was_live` VODs,
checked 2026-12-28). None of them are in the batch already running on the other machine.

The assigned channel is **PokerGO**. Its overlay is a PokerGFX layout that has **not** been calibrated yet:
`slots.py` has no `pokergo` layout and `templates/pokergo.npz` does not exist. Do step 2 before the full run.

Sample check (PokerGO `Hhtz56aONI4`, Poker Masters 2026 Event #1 $10K final table, 3.68 h, public):
hole cards are shown face-up in a lower-left player pod, with a stack ticker and blinds across the top and the pot
at lower right. Only the acting player's pod is usually on screen, and the community cards are physical cards on the
table rather than a graphic board in the sampled frames. Plan the layout around that.

## 1. Install

Requirements: Python 3.10+ (64-bit), ffmpeg + ffprobe on PATH, git.

```bat
cd live-mtt-scraper
py -m pip install -r requirements.txt
ffmpeg -version
ffprobe -version
yt-dlp --version
```

`requirements.txt` installs numpy, opencv-python, Pillow, yt-dlp and rapidocr-onnxruntime (the OCR engine
`extract.py` uses for names, actions, stacks and blinds). If `yt-dlp` is not on PATH, `py -m pip install -U yt-dlp`.
If ffmpeg is missing: `winget install Gyan.FFmpeg`, then open a new terminal.

All commands below are run from this `live-mtt-scraper` folder. Use `py` (or `python`) on Windows.

## 2. Calibrate the PokerGO overlay on one short sample

1. Download a short slice (about 4 minutes) from a stretch where hands are being played:

```bat
yt-dlp -f "bestvideo[height<=720][ext=mp4]/bestvideo[height<=720]" --download-sections "*1500-1740" -o "calib/pokergo_sample.%(ext)s" "https://www.youtube.com/watch?v=Hhtz56aONI4"
```

2. Save a few frames at 1920x1080 and look at where the hole-card pods, board and blinds are drawn:

```bat
ffmpeg -ss 60 -i calib/pokergo_sample.mp4 -frames:v 1 -vf scale=1920:1080 calib/pokergo_60.png
ffmpeg -ss 150 -i calib/pokergo_sample.mp4 -frames:v 1 -vf scale=1920:1080 calib/pokergo_150.png
```

3. Add a `"pokergo"` entry to `LAYOUTS` in `slots.py`, using the existing `wpt` / `ept` entries as models.
   Coordinates are pixels at 1920x1080. Each pod needs its two card boxes `(x, y, w, h)` and a text box
   `(x0, y0, x1, y1)` covering name, position, action and stack. Add `board` boxes if a graphic board exists,
   plus `info` / `blinds` boxes for the blinds text. If the pods move around, follow the detection approach used
   for `tch` in `extract.py` (`carddet.detect_cards`) instead of fixed slots.

4. Collect card glyphs from the sample and cluster them:

```bat
py calib/collect.py pokergo calib/pokergo_sample.mp4 calib/pokergo_glyphs.npz
py calib/cluster.py calib/pokergo_glyphs.npz R calib/pokergo_rank_clusters.png
py calib/cluster.py calib/pokergo_glyphs.npz S calib/pokergo_suit_clusters.png
```

   Open the cluster sheets, label each cluster, and save templates as `templates/pokergo.npz` with keys
   `r<RANK>_<n>` (ranks `23456789TJQKA`) and `s<suit>_<n>` (suits `s h d c`), each a 32x32 glyph.
   Make sure every rank is present, especially `2`. A missing rank gets read as the nearest other rank
   (on WPT a missing `2` was read as `3`, which produced duplicate cards).

5. Extract the sample and export hands:

```bat
py extract.py calib/pokergo_sample.mp4 pokergo calib/pokergo_sample.obs.jsonl --fps 0.5 --workers 2
py calib/carry_blinds.py calib/pokergo_sample.obs.jsonl calib/pokergo_sample.carried.jsonl
py hands.py calib/pokergo_sample.carried.jsonl calib/pokergo_sample --style pokergo --tier live_mtt_main --video-id pokergo_sample --title "PokerGO sample"
py verify/mda_check.py calib/pokergo_sample.txt
py verify_2026/metrics.py calib/pokergo_sample.txt
```

**Verification target for the sample:** 0 parser crashes, 0 hands with duplicate cards, 0 hands with `Seat #0`
as the button, and real flop c-bet opportunities counted (`flop_cbet_opps` > 0 when the sample has flops).
`verify_2026/metrics.py` prints exactly these counters: `crash`, `dup_card_hands`, `seat0_button`,
`placeholder_hands`, `flop_hands`, `flop_cbet_opps`. Spot-check 2-3 exported hands against the frames
(hole cards, board, positions, bet sizes). If PokerGO never shows a position tag, some `UnknownSB` /
`UnknownBB` placeholders are expected; keep them as low as the overlay allows.

Delete the sample video when calibration is done.

## 3. Run the PokerGO batch

```bat
py run_batch_2026.py --queue batch_2026_queue_claude.json --state batch_claude_state.json --out out_claude --logs logs_claude --videos videos_claude
```

- Resumable: rerun the same command to continue. State is `batch_claude_state.json`.
- One download and one extraction at a time; the next video downloads while the previous is extracted.
- Each `.mp4` is deleted as soon as that stream's hand histories are written.
- Observations go to `obs_out_claude/` (derived from `--out`).
- After each finished stream the runner writes `out_claude/live_mtt_2026_summary.json`.
- `--workers N` sets extraction parallelism (default 4).
- Stop with Ctrl+C; the runner stops its child processes and re-queues the interrupted stream.
- To keep the PC from sleeping during the run, set Windows power mode to never sleep while plugged in.

Check progress:

```bat
py verify_2026/metrics.py out_claude\*.txt
type out_claude\live_mtt_2026_summary.json
```

## 4. Push results back

Commit and push **only** the small finished hand histories and the summary to branch `scraper/claude-pc-worker`:

- `live-mtt-scraper/out_claude/<video_id>.txt`
- `live-mtt-scraper/out_claude/<video_id>.jsonl`
- `live-mtt-scraper/out_claude/live_mtt_2026_summary.json`
- calibration files you added (`slots.py`, `templates/pokergo.npz`) if they changed

**Never commit `.mp4` videos** (or `.part` / `.ytdl` download files). `.gitignore` in this folder excludes them.

```bat
git checkout scraper/claude-pc-worker
git add live-mtt-scraper/out_claude/*.txt live-mtt-scraper/out_claude/*.jsonl live-mtt-scraper/slots.py live-mtt-scraper/templates/pokergo.npz
git commit -m "PokerGO 2026 live NLH MTT hands from Claude PC worker"
git push origin scraper/claude-pc-worker
```

Do not push to `main` or to `cursor/ultra-short-mtt-spots-b120`.

## Files

| File | Purpose |
|---|---|
| `run_batch_2026.py` | resumable download + extract + export runner (`--queue --state --out --logs --videos --obs --workers --workdir`) |
| `extract.py` | samples frames (0.5 fps), reads cards and OCR text into per-frame observations |
| `hands.py` | turns observations into hand records and PokerStars-style histories |
| `reader.py`, `glyphs.py`, `carddet.py`, `slots.py`, `posreader.py`, `classify.py` | card reading, glyph templates, overlay layouts |
| `calib/carry_blinds.py` | carries blinds to frames where the blinds bar is hidden |
| `calib/collect.py`, `calib/cluster.py` | glyph collection and clustering for a new overlay |
| `verify/mda_check.py`, `verify_2026/metrics.py` | parse exported hands and report quality counters |
| `rollup_batch_2026.py` | writes the batch summary JSON |
| `parse_mda.py` | hand-history parser used by the verification scripts |
| `templates/*.npz` | card templates for wsop, ept, triton, tch, wpt (wpt now includes rank 2 and a red 6) |
| `batch_2026_queue_claude.json` | PokerGO queue for this worker |
