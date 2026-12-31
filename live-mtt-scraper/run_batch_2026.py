#!/usr/bin/env python3
"""Resumable background runner for the 2026 live NLH MTT batch.

- Queue:  batch_2026_queue.json      State: batch_2026_state.json (atomic .tmp + rename)
- Lock:   batch_2026.pid (flock, so a second instance exits immediately)
- Pipeline: at most 1 yt-dlp download (720p) and 1 extract.py (--fps 0.5 --workers 4 --chunk 120)
  at a time; the next video downloads while the previous one is extracted.
- Politeness: 15-30 s pause between downloads; exponential backoff on 429 / bot-check
  (3 retries), then the video is marked failed and the queue moves on. After repeated
  bot-checks the downloader cools down before touching YouTube again.
- Disk safety: the .mp4 is deleted as soon as obs_batch_2026/<id>.jsonl and
  out_batch_2026/<id>.{txt,jsonl} are verified written.
- After every finished stream: hands.py export, MDA verification, rollup_batch_2026.py.
"""
import os, sys, json, time, random, signal, subprocess, shutil, datetime, re, collections, traceback, argparse
try:
    import fcntl  # POSIX file lock
except ImportError:  # Windows
    fcntl = None
    import msvcrt

HERE = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable or "python3"   # works on Windows where the launcher is "python"

def _abs(path, base):
    return path if os.path.isabs(path) else os.path.join(base, path)

def _parse_args(argv=None):
    ap = argparse.ArgumentParser(description="Resumable 2026 live NLH MTT batch runner")
    ap.add_argument("--workdir", default=HERE, help="folder holding the scraper scripts (default: this file's folder)")
    ap.add_argument("--queue", default="batch_2026_queue.json")
    ap.add_argument("--state", default="batch_2026_state.json")
    ap.add_argument("--out", default="out_batch_2026", help="folder for exported <id>.txt / <id>.jsonl hand histories")
    ap.add_argument("--obs", default=None, help="folder for per-frame observations (default: obs_<out suffix> or obs_batch_2026)")
    ap.add_argument("--logs", default="logs_batch_2026")
    ap.add_argument("--videos", default="videos_batch_2026")
    ap.add_argument("--workers", type=int, default=4, help="extract.py worker processes")
    ap.add_argument("--summary-name", default="live_mtt_2026_summary.json")
    return ap.parse_args(argv)

ARGS = _parse_args()
WORK = os.path.abspath(ARGS.workdir)
os.chdir(WORK)
QUEUE = _abs(ARGS.queue, WORK)
STATE = _abs(ARGS.state, WORK)
_state_base = os.path.splitext(os.path.basename(STATE))[0]
PIDF = os.path.join(os.path.dirname(STATE), _state_base.replace("_state", "") + ".pid") if _state_base != "batch_2026_state" else os.path.join(os.path.dirname(STATE), "batch_2026.pid")
VDIR = _abs(ARGS.videos, WORK)
XDIR = _abs(ARGS.out, WORK)
if ARGS.obs:
    ODIR = _abs(ARGS.obs, WORK)
elif os.path.basename(XDIR.rstrip("/\\")) == "out_batch_2026":
    ODIR = os.path.join(os.path.dirname(XDIR), "obs_batch_2026")
else:
    ODIR = os.path.join(os.path.dirname(XDIR), "obs_" + os.path.basename(XDIR.rstrip("/\\")))
LDIR = _abs(ARGS.logs, WORK)
WORKERS = max(1, ARGS.workers)
SUMMARY_NAME = ARGS.summary_name
DEFAULT_LAYOUT = QUEUE == os.path.join(WORK, "batch_2026_queue.json") and STATE == os.path.join(WORK, "batch_2026_state.json") and XDIR == os.path.join(WORK, "out_batch_2026")
FMT = "bestvideo[height<=720][ext=mp4]/bestvideo[height<=720]"
FPS_BY_STYLE = {"pokergo": "1", "champions": "1", "tch": "1"}  # PokerGO action labels can clear within 2 s
JS_RUNTIME = ["--js-runtimes", "node"] if shutil.which("node") and not shutil.which("deno") else []
DL_RETRIES = 3
BACKOFF = [300, 900, 1800]          # seconds before retry 1, 2, 3 after a 429 / bot check
COOLDOWN_AFTER_BLOCK = 1800         # pause downloads 30 min after a video exhausts its 429 retries
EXTRACT_TIMEOUT_PER_HOUR = 3 * 3600  # generous wall-clock cap for extraction
MIN_FREE_GB = 8

STOP = False
CHILDREN = set()


def now():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def log(*a):
    print(now(), *a, flush=True)


def atomic_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
        f.flush(); os.fsync(f.fileno())
    os.replace(tmp, path)


def load_state(queue):
    st = {"videos": {}}
    if os.path.exists(STATE):
        try:
            st = json.load(open(STATE, encoding="utf-8"))
        except Exception:
            bak = STATE + ".corrupt." + str(int(time.time()))
            shutil.copyfile(STATE, bak)
            log("state file unreadable; copied to", bak)
            st = {"videos": {}}
    st.setdefault("videos", {})
    for q in queue:
        st["videos"].setdefault(q["video_id"], {"status": "pending", "seq": q["seq"], "channel": q["channel"]})
    return st


def save_state(st):
    st["updated"] = now()
    st["daemon_pid"] = os.getpid()
    atomic_json(STATE, st)


def free_gb():
    return shutil.disk_usage(WORK).free / 1e9


def probe_duration(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                             capture_output=True, text=True, timeout=120).stdout.strip()
        return float(out)
    except Exception:
        return 0.0


def video_path(vid):
    if not os.path.isdir(VDIR):
        return None
    for f in sorted(os.listdir(VDIR)):
        if f.startswith(vid + ".") and not f.endswith((".part", ".ytdl", ".tmp")) and not ".f" in f[len(vid):len(vid)+3]:
            p = os.path.join(VDIR, f)
            if os.path.getsize(p) > 1_000_000:
                return p
    return None


def clean_video_files(vid):
    if not os.path.isdir(VDIR):
        return
    for f in os.listdir(VDIR):
        if f.startswith(vid + ".") or f.startswith(vid + ".f"):
            try:
                os.remove(os.path.join(VDIR, f))
            except OSError:
                pass


def outputs_ok(vid):
    obs = os.path.join(ODIR, vid + ".jsonl")
    txt = os.path.join(XDIR, vid + ".txt")
    js = os.path.join(XDIR, vid + ".jsonl")
    if not (os.path.exists(obs) and os.path.getsize(obs) > 0):
        return False
    if not (os.path.exists(txt) and os.path.exists(js)):
        return False
    try:
        with open(obs, encoding="utf-8") as f:
            json.loads(f.readline())
        json.load  # noqa
        for line in open(js, encoding="utf-8"):
            json.loads(line)
    except Exception:
        return False
    return True


def is_block_error(text):
    t = text.lower()
    return any(k in t for k in ("429", "too many requests", "not a bot", "sign in to confirm", "http error 403"))


def is_unavailable(text):
    t = text.lower()
    return any(k in t for k in ("video unavailable", "private video", "has been removed", "account associated", "copyright"))


def tail(path, n=3000):
    try:
        with open(path, "rb") as f:
            f.seek(0, 2); size = f.tell()
            f.seek(max(0, size - n))
            return f.read().decode("utf-8", "replace")
    except Exception:
        return ""


def start_download(q, attempt):
    vid = q["video_id"]
    clean_video_files(vid)
    lp = os.path.join(LDIR, f"dl_{vid}.log")
    lf = open(lp, "a", encoding="utf-8", errors="replace")
    lf.write(f"\n=== {now()} attempt {attempt} {vid} ===\n"); lf.flush()
    cmd = ["yt-dlp", *JS_RUNTIME, "--no-playlist", "--newline", "--retries", "5", "--fragment-retries", "5",
           "-f", FMT, "-o", os.path.join(VDIR, "%(id)s.%(ext)s"), q["url"]]
    p = subprocess.Popen(cmd, stdout=lf, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
    CHILDREN.add(p.pid)
    return {"proc": p, "log": lp, "lf": lf, "q": q, "attempt": attempt, "t0": time.time()}


def start_extract(q, vpath):
    vid = q["video_id"]
    obs = os.path.join(ODIR, vid + ".jsonl")
    lp = os.path.join(LDIR, f"extract_{vid}.log")
    lf = open(lp, "a", encoding="utf-8", errors="replace")
    lf.write(f"\n=== {now()} extract {vid} {q['style']} ===\n"); lf.flush()
    cmd = [PY, "-u", "extract.py", vpath, q["style"], obs, "--fps", FPS_BY_STYLE.get(q["style"], "0.5"), "--workers", str(WORKERS), "--chunk", "120"]
    p = subprocess.Popen(cmd, stdout=lf, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
    CHILDREN.add(p.pid)
    return {"proc": p, "log": lp, "lf": lf, "q": q, "video": vpath, "t0": time.time()}


def kill(p):
    if os.name == "nt":
        # Windows: no process groups via killpg; taskkill ends the tree (ffmpeg / yt-dlp children too)
        try:
            subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, timeout=60)
        except Exception:
            pass
        return
    try:
        os.killpg(p.pid, signal.SIGTERM)
        for _ in range(20):
            if p.poll() is not None:
                break
            time.sleep(0.5)
        if p.poll() is None:
            os.killpg(p.pid, signal.SIGKILL)
    except Exception:
        pass


def on_signal(sig, frm):
    global STOP
    STOP = True
    log("signal", sig, "received; stopping children")


def card_stats(vid, style):
    obs = os.path.join(ODIR, vid + ".jsonl")
    ranks = collections.Counter(); suits = collections.Counter()
    frames = 0; card_frames = 0; hole_slots = 0; hole_null = 0
    try:
        for line in open(obs, encoding="utf-8"):
            r = json.loads(line); frames += 1
            cards = []
            for p in r.get("pods", []):
                for c in p.get("cards") or []:
                    hole_slots += 1
                    if c: cards.append(c)
                    else: hole_null += 1
            cards += [c for c in (r.get("board") or []) if c]
            if cards:
                card_frames += 1
            for c in cards:
                ranks[c[:-1]] += 1; suits[c[-1]] += 1
    except Exception as ex:
        return {"error": repr(ex)}
    out = {"frames": frames, "frames_with_cards": card_frames, "hole_card_slots": hole_slots,
           "hole_card_slots_unread": hole_null, "card_rank_counts": dict(sorted(ranks.items())),
           "card_suit_counts": dict(sorted(suits.items()))}
    if style == "tch":
        try:
            import numpy as np
            z = np.load(os.path.join(WORK, "templates", "tch_live.npz"))
            have = sorted({k[1] for k in z.files if k.startswith("r")})
        except Exception:
            have = []
        allr = list("23456789TJQKA")
        missing = [r for r in allr if r not in have]
        unseen_missing = [r for r in missing if ranks.get(r, 0) == 0]
        out["tch_rank_check"] = {
            "template_ranks": have,
            "ranks_without_template": missing,
            "missing_ranks_never_read": unseen_missing,
            "note": ("TCH templates lack some ranks; any rank without a template is either rejected (unread) "
                     "or misread as the nearest template. Spot-check frames for these ranks and top up templates/tch_live.npz."
                     if missing else "all ranks templated"),
        }
    return out


def finish_extract(job, st):
    q = job["q"]; vid = q["video_id"]
    rc = job["proc"].returncode
    CHILDREN.discard(job["proc"].pid)
    job["lf"].close()
    vs = st["videos"][vid]
    obs = os.path.join(ODIR, vid + ".jsonl")
    el = time.time() - job["t0"]
    vs["extract_seconds"] = round(el, 1)
    if rc != 0 or not (os.path.exists(obs) and os.path.getsize(obs) > 0):
        vs["status"] = "failed"
        vs["error"] = f"extract failed rc={rc}: " + tail(job["log"], 800).strip()[-500:]
        log("EXTRACT FAILED", vid, vs["error"])
        clean_video_files(vid)
        save_state(st)
        return
    try:
        stats = json.loads([l for l in open(job["log"], encoding="utf-8", errors="replace") if l.startswith("{")][-1])
        vs["extract_stats"] = stats
    except Exception:
        pass
    # carry blinds forward/backward to frames where the blinds bar was hidden (WPT/EPT especially)
    obs_for_hands = obs
    carried = os.path.join(ODIR, vid + ".carried.jsonl")
    try:
        r = subprocess.run([PY, os.path.join("calib", "carry_blinds.py"), obs, carried], capture_output=True, text=True, timeout=600)
        if r.returncode == 0 and os.path.exists(carried) and os.path.getsize(carried) > 0:
            obs_for_hands = carried
            vs["carry_blinds"] = r.stdout.strip()
    except Exception as ex:
        vs["carry_blinds"] = "error " + repr(ex)
    prefix = os.path.join(XDIR, vid)
    r = subprocess.run([PY, "hands.py", obs_for_hands, prefix, "--style", q["style"], "--tier", q["tier"],
                        "--video-id", vid, "--title", q["title"]], capture_output=True, text=True, timeout=1800)
    if r.returncode != 0:
        vs["status"] = "failed"
        vs["error"] = "hands.py failed: " + (r.stderr or r.stdout)[-600:]
        log("HANDS FAILED", vid, vs["error"])
        save_state(st)
        return  # keep the video for inspection/retry
    try:
        vs["hands_exported"] = json.loads(r.stdout.strip().splitlines()[-1])["hands"]
    except Exception:
        pass
    if not outputs_ok(vid):
        vs["status"] = "failed"
        vs["error"] = "outputs missing or invalid after hands.py"
        log("OUTPUT VERIFY FAILED", vid)
        save_state(st)
        return
    # verified -> delete the video immediately
    clean_video_files(vid)
    vs["video_deleted"] = video_path(vid) is None
    cs = card_stats(vid, q["style"])
    vs.update({k: v for k, v in cs.items()})
    if q["style"] == "tch":
        log("TCH RANK CHECK", vid, json.dumps(cs.get("tch_rank_check")), "rank counts", json.dumps(cs.get("card_rank_counts")))
    vs["status"] = "done"
    vs["finished"] = now()
    vs.pop("error", None)
    save_state(st)
    log(f"DONE {vid} {q['channel']} hands={vs.get('hands_exported')} extract_s={vs['extract_seconds']} video_deleted={vs['video_deleted']}")
    try:
        from rollup_batch_2026 import rollup
        if DEFAULT_LAYOUT:
            s, copied = rollup()
        else:
            s, copied = rollup(queue_path=QUEUE, state_path=STATE, out_dir=XDIR, summary_name=SUMMARY_NAME, copy_store=False)
        log("ROLLUP", json.dumps({"streams_done": s["total_streams_done"], "hours": s["hours_scraped"],
                                  "hands_exported": s["hands_exported"], "hands_parsed": s["hands_parsed"],
                                  "dup": s["duplicate_card_count"], "store_copied": copied}))
    except Exception:
        log("ROLLUP ERROR", traceback.format_exc()[-800:])


def main():
    for d in (VDIR, ODIR, XDIR, LDIR):
        os.makedirs(d, exist_ok=True)
    lockf = open(PIDF, "a+")
    try:
        if fcntl is not None:
            fcntl.flock(lockf, fcntl.LOCK_EX | fcntl.LOCK_NB)
        else:
            lockf.seek(0)
            msvcrt.locking(lockf.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        lockf.seek(0)
        print("another run_batch_2026.py holds the lock:", lockf.read().strip(), flush=True)
        sys.exit(0)
    lockf.seek(0); lockf.truncate(); lockf.write(str(os.getpid())); lockf.flush()

    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)

    queue = json.load(open(QUEUE, encoding="utf-8"))["queue"]
    st = load_state(queue)
    byid = {q["video_id"]: q for q in queue}

    # Recovery after restart: finished outputs -> done; interrupted work -> re-queued.
    for q in queue:
        vid = q["video_id"]; vs = st["videos"][vid]
        if vs["status"] == "done" and outputs_ok(vid):
            clean_video_files(vid)
            continue
        if outputs_ok(vid) and vs["status"] in ("extracting", "done"):
            vs["status"] = "done"; clean_video_files(vid); continue
        if vs["status"] in ("downloading", "extracting", "done"):
            vs["status"] = "downloaded" if video_path(vid) else "pending"
        if vs["status"] == "downloaded" and not video_path(vid):
            vs["status"] = "pending"
    save_state(st)
    log(f"runner start pid={os.getpid()} queue={len(queue)} streams free_disk={free_gb():.1f} GB")

    dl = None            # active download job
    ex = None            # active extraction job
    retry_at = {}        # vid -> epoch when a backed-off download may restart
    cooldown_until = 0
    next_dl_ok = 0
    last_beat = 0

    def pending_downloads():
        t = time.time()
        for q in queue:
            vs = st["videos"][q["video_id"]]
            if vs["status"] == "pending" and retry_at.get(q["video_id"], 0) <= t:
                return q
        return None

    def downloaded_waiting():
        for q in queue:
            if st["videos"][q["video_id"]]["status"] == "downloaded" and video_path(q["video_id"]):
                return q
        return None

    while not STOP:
        # ---- extraction finished?
        if ex and ex["proc"].poll() is not None:
            finish_extract(ex, st)
            ex = None
        if ex and time.time() - ex["t0"] > EXTRACT_TIMEOUT_PER_HOUR * max(1.0, ex["q"]["hours"]):
            kill(ex["proc"]); ex["proc"].wait()
            st["videos"][ex["q"]["video_id"]].update({"status": "failed", "error": "extract timeout"})
            clean_video_files(ex["q"]["video_id"]); save_state(st); ex = None

        # ---- start extraction of a downloaded video
        if ex is None:
            q = downloaded_waiting()
            if q:
                vp = video_path(q["video_id"])
                ex = start_extract(q, vp)
                st["videos"][q["video_id"]].update({"status": "extracting", "extract_started": now(), "extract_pid": ex["proc"].pid})
                save_state(st)
                log(f"EXTRACT start {q['video_id']} {q['channel']} {q['style']} ({q['hours']}h)")

        # ---- download finished?
        if dl and dl["proc"].poll() is not None:
            q = dl["q"]; vid = q["video_id"]; vs = st["videos"][vid]
            rc = dl["proc"].returncode
            CHILDREN.discard(dl["proc"].pid); dl["lf"].close()
            vp = video_path(vid)
            dur = probe_duration(vp) if vp else 0.0
            expected = q["hours"] * 3600
            if rc == 0 and vp and dur >= 0.8 * expected:
                vs.update({"status": "downloaded", "download_seconds": round(time.time() - dl["t0"], 1),
                           "video_hours": round(dur / 3600, 3), "video_bytes": os.path.getsize(vp),
                           "height_format": FMT})
                vs.pop("error", None)
                log(f"DOWNLOAD done {vid} {q['channel']} {dur/3600:.2f}h in {vs['download_seconds']}s ({os.path.getsize(vp)/1e9:.2f} GB)")
                next_dl_ok = time.time() + random.uniform(15, 30)
            else:
                txt = tail(dl["log"], 4000)
                err = " | ".join(l.strip() for l in txt.splitlines() if "ERROR" in l)[-500:] or f"rc={rc} dur={dur:.0f}s expected={expected:.0f}s"
                clean_video_files(vid)
                blocked = is_block_error(txt)
                if is_unavailable(txt):
                    vs.update({"status": "skipped", "error": err}); log("SKIP unavailable", vid, err)
                elif dl["attempt"] <= DL_RETRIES:
                    wait = BACKOFF[min(dl["attempt"] - 1, len(BACKOFF) - 1)] if blocked else 120 * dl["attempt"]
                    retry_at[vid] = time.time() + wait
                    vs.update({"status": "pending", "error": err, "download_attempts": dl["attempt"],
                               "retry_after": datetime.datetime.fromtimestamp(retry_at[vid]).astimezone().isoformat(timespec="seconds")})
                    log(f"DOWNLOAD failed {vid} attempt {dl['attempt']} blocked={blocked}; retry in {wait}s: {err}")
                else:
                    vs.update({"status": "failed", "error": err, "download_attempts": dl["attempt"]})
                    log(f"DOWNLOAD FAILED permanently {vid}: {err}")
                    if blocked:
                        cooldown_until = time.time() + COOLDOWN_AFTER_BLOCK
                        log(f"bot-check persisted; cooling downloads for {COOLDOWN_AFTER_BLOCK}s")
                next_dl_ok = max(next_dl_ok, time.time() + random.uniform(15, 30))
            save_state(st)
            dl = None

        # ---- start next download
        if dl is None and time.time() >= max(next_dl_ok, cooldown_until):
            # don't pile up downloaded videos on disk: keep at most 2 finished downloads waiting/extracting
            waiting = sum(1 for q in queue if st["videos"][q["video_id"]]["status"] == "downloaded")
            if waiting < 2 and free_gb() > MIN_FREE_GB:
                q = pending_downloads()
                if q:
                    vid = q["video_id"]; vs = st["videos"][vid]
                    attempt = int(vs.get("download_attempts", 0)) + 1
                    vs["download_attempts"] = attempt
                    dl = start_download(q, attempt)
                    vs.update({"status": "downloading", "download_started": now(), "download_pid": dl["proc"].pid})
                    save_state(st)
                    log(f"DOWNLOAD start #{q['seq']} {vid} {q['channel']} ({q['hours']}h) attempt {attempt}")
            elif free_gb() <= MIN_FREE_GB:
                log(f"low disk {free_gb():.1f} GB; holding downloads")
                next_dl_ok = time.time() + 300

        # ---- termination check
        counts = collections.Counter(st["videos"][q["video_id"]]["status"] for q in queue)
        if dl is None and ex is None and not any(counts.get(s) for s in ("pending", "downloaded", "downloading", "extracting")):
            log("queue complete", dict(counts))
            break
        if dl is None and ex is None and counts.get("pending") and all(
                st["videos"][q["video_id"]]["status"] != "pending" or retry_at.get(q["video_id"], 0) > time.time()
                for q in queue):
            pass  # waiting on backoff timers

        if time.time() - last_beat > 300:
            prog = ""
            if dl:
                prog += " dl=" + (tail(dl["log"], 300).strip().splitlines() or [""])[-1][:120]
            st["heartbeat"] = {"at": now(), "counts": dict(counts), "free_gb": round(free_gb(), 1),
                               "downloading": dl["q"]["video_id"] if dl else None,
                               "extracting": ex["q"]["video_id"] if ex else None}
            save_state(st)
            log("heartbeat", dict(counts), f"free={free_gb():.1f}GB", prog)
            last_beat = time.time()
        time.sleep(5)

    if STOP:
        for job, label in ((dl, "downloading"), (ex, "extracting")):
            if job and job["proc"].poll() is None:
                kill(job["proc"]); job["proc"].wait()
                vid = job["q"]["video_id"]
                if label == "downloading":
                    clean_video_files(vid)
                    st["videos"][vid]["status"] = "pending"
                    st["videos"][vid]["download_attempts"] = max(0, int(st["videos"][vid].get("download_attempts", 1)) - 1)
                else:
                    st["videos"][vid]["status"] = "downloaded" if video_path(vid) else "pending"
        st["stopped"] = now()
        save_state(st)
        log("runner stopped cleanly")
    try:
        os.remove(PIDF)
    except OSError:
        pass


if __name__ == "__main__":
    main()
