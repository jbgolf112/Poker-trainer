#!/usr/bin/env python3
"""Extract per-frame overlay observations from a live NLH MTT RFID stream.

Usage: python3 extract.py VIDEO STYLE OUT.jsonl [--fps 0.5] [--start 0] [--dur 0] [--workers N] [--chunk 120]

STYLE: wsop | ept | triton | wpt | tch | pokergo | champions
Default sampling is 0.5 fps (one frame every 2 seconds). Frames with no visible cards
skip OCR entirely. --workers splits the requested span into chunks processed in parallel.
"""
import cv2, json, sys, argparse, subprocess, time, os
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from reader import CardReader
from slots import LAYOUTS

# Position-tag box on each WSOP pod, relative to the pod's first card box (x, y, w, h).
WSOP_POS_REL = (223, -4, 56, 28)  # card box starts at (205, 539); tag sits at x 428..484, y 535..563

def frames(video, fps, start, dur):
    cmd = ["ffmpeg", "-v", "error"]
    if start:
        cmd += ["-ss", str(start)]
    cmd += ["-i", video]
    if dur:
        cmd += ["-t", str(dur)]
    cmd += ["-vf", f"fps={fps},scale=1920:1080:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    n = 1920 * 1080 * 3
    i = 0
    while True:
        buf = p.stdout.read(n)
        if len(buf) < n:
            break
        yield start + i / fps, np.frombuffer(buf, np.uint8).reshape(1080, 1920, 3)
        i += 1
    p.wait()

def crop(im, b):
    x, y, w, h = b
    return im[y:y + h, x:x + w]

class OCR:
    def __init__(self):
        from rapidocr_onnxruntime import RapidOCR
        self.ocr = RapidOCR()
    def __call__(self, im, box, scale=2):
        x0, y0, x1, y1 = box
        c = im[y0:y1, x0:x1]
        if c.size == 0:
            return []
        c = cv2.resize(c, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        res, _ = self.ocr(c)
        return [t for _, t, _ in (res or [])]

class RegionCache:
    """Reuse OCR when a text region has not visibly changed."""
    def __init__(self, ocr):
        self.ocr = ocr
        self.prev = {}
        self.calls = 0
        self.hits = 0
    def __call__(self, key, im, box):
        x0, y0, x1, y1 = box
        g = cv2.cvtColor(im[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
        small = cv2.resize(g, (max(8, g.shape[1] // 4), max(8, g.shape[0] // 4)), interpolation=cv2.INTER_AREA)
        hit = self.prev.get(key)
        if hit is not None and hit[0].shape == small.shape and float(np.abs(hit[0].astype(np.int16) - small.astype(np.int16)).mean()) < 2.5:
            self.hits += 1
            return hit[1]
        self.calls += 1
        txt = self.ocr(im, box)
        self.prev[key] = (small, txt)
        return txt

def probe_duration(video):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video], capture_output=True, text=True).stdout.strip()
    try:
        return float(out)
    except ValueError:
        return 0.0


def tch_frame(im, rd):
    """TCH pods slide sideways and stack 2-3 rows, so locate cards by detection."""
    from carddet import detect_cards
    hits=[]
    for x,y,w,h,_ in detect_cards(im):
        if y < 650:
            continue
        hh = 53 if h < 46 else h
        x0=max(0,x); y0=max(0,y)
        r=rd.read(im[y0:y0+hh, x0:x0+w])
        if not r or r.get("rank_dist", 99) > 22:
            continue
        hits.append({"x": x, "y": y, "w": w, "h": hh, "card": r["card"]})
    board_hits=[c for c in hits if c["x"] > 1400 and c["y"] > 820]
    hole=[c for c in hits if c["x"] < 700]
    hole.sort(key=lambda c: (c["y"], c["x"]))
    rows=[]
    for c in hole:
        if rows and abs(c["y"] - rows[-1][0]["y"]) < 28:
            rows[-1].append(c)
        else:
            rows.append([c])
    pods=[]
    for row in rows:
        row.sort(key=lambda c: c["x"])
        i=0
        while i < len(row):
            a=row[i]
            b=row[i+1] if i+1 < len(row) and row[i+1]["x"] - (a["x"]+a["w"]) < 30 else None
            cards=[a["card"], b["card"] if b else None]
            x1=(b["x"]+b["w"]) if b else a["x"]+a["w"]
            y0=min(a["y"], b["y"] if b else a["y"])
            text_box=(max(0, a["x"]-250), max(0, y0-12), min(1920, x1+90), min(1080, y0+a["h"]+62))
            pods.append({"cards": cards, "text": [], "_pod": {"text": text_box, "cards": [(a["x"], a["y"], a["w"], a["h"])]}})
            i += 2 if b else 1
    board=[None]*5
    for c in sorted(board_hits, key=lambda c: c["x"]):
        slot=int(round((c["x"]-1558)/63))
        if 0 <= slot < 5:
            board[slot]=c["card"]
    return pods, board


def ocr_padded(im, box, scale=3, pad=24):
    """EPT blinds bar: padding stops OCR dropping the thousands separator."""
    global _OCR_ONCE
    if "_OCR_ONCE" not in globals() or _OCR_ONCE is None:
        _OCR_ONCE = OCR()
    x0,y0,x1,y1=box
    c=im[y0:y1,x0:x1]
    if c.size==0:
        return []
    c=cv2.copyMakeBorder(c, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(20,20,80))
    c=cv2.resize(c, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    res,_=_OCR_ONCE.ocr(c)
    return [t for _,t,_ in (res or [])]


_BLIND_PREV = {"small": None, "txt": []}
def blinds_cached(im, box):
    x0,y0,x1,y1=box
    g=cv2.cvtColor(im[y0:y1,x0:x1], cv2.COLOR_BGR2GRAY)
    small=cv2.resize(g, (max(8,g.shape[1]//4), max(8,g.shape[0]//4)), interpolation=cv2.INTER_AREA)
    prev=_BLIND_PREV["small"]
    if prev is not None and prev.shape==small.shape and float(np.abs(prev.astype(np.int16)-small.astype(np.int16)).mean()) < 2.5:
        return _BLIND_PREV["txt"]
    txt=ocr_padded(im, box)
    _BLIND_PREV["small"]=small
    _BLIND_PREV["txt"]=txt
    return txt

def run_span_pokergo(video, style, out, fps, start, dur):
    if style == "champions":
        from champions import Cards, Reader, read_frame
        cards, rd = Cards(), Reader()
    else:
        from pokergo import LineReader, read_frame
        cards, rd = CardReader(style), LineReader()
    cv2.setNumThreads(1)
    t0 = time.time(); n = 0; skipped = 0
    with open(out, "w", encoding="utf-8") as fo:
        for t, im in frames(video, fps, start, dur):
            r = read_frame(im, cards, rd)
            skipped += not r["table"]
            fo.write(json.dumps({"t": round(t, 2), **r}) + "\n")
            n += 1
    return {"frames": n, "seconds": round(time.time() - t0, 1), "no_card_frames_ocr_skipped": skipped,
            "ocr_calls": rd.calls, "ocr_cache_hits": rd.hits}

def run_span(video, style, out, fps, start, dur):
    if style in ("pokergo", "champions"):
        return run_span_pokergo(video, style, out, fps, start, dur)
    rd = CardReader(style)
    L = LAYOUTS[style]
    ocr = RegionCache(OCR())
    posr = None
    if style == "wsop":
        from posreader import PosReader
        posr = PosReader("wsop")
    t0 = time.time(); n = 0; skipped = 0
    with open(out, "w", encoding="utf-8") as fo:
        for t, im in frames(video, fps, start, dur):
            if style == "tch":
                pods, board = tch_frame(im, rd)
            else:
                pods = []
                for i, pod in enumerate(L["pods"]):
                    cards = [(rd.read(crop(im, b)) or {}).get("card") for b in pod["cards"]]
                    pods.append({"cards": cards, "text": [], "_pod": pod})
                board = [(rd.read(crop(im, b)) or {}).get("card") for b in L["board"]]
            any_cards = any(board) or any(any(p["cards"]) for p in pods)
            if not any_cards:
                skipped += 1
            for i, p in enumerate(pods):
                pod = p.pop("_pod")
                if any(p["cards"]):
                    p["text"] = ocr(("pod", i), im, pod["text"])
                    if posr is not None:
                        x, y, w, h = pod["cards"][0]
                        dx, dy, pw, ph = WSOP_POS_REL
                        p["pos"] = posr.read(im[y + dy:y + dy + ph, x + dx:x + dx + pw])
            info = ocr(("info",), im, L["info"]) if any_cards else []
            if "blinds" in L:
                btxt = blinds_cached(im, L["blinds"]) if style == "ept" else ocr(("blinds",), im, L["blinds"])
                joined = " ".join(btxt).upper()
                if any(k in joined for k in ("BLIND", "SB/BB", "ANTE")) and any(ch.isdigit() for ch in joined):
                    run_span.last_blinds = list(btxt)
                if getattr(run_span, "last_blinds", None):
                    info = list(info) + list(run_span.last_blinds)
            fo.write(json.dumps({"t": round(t, 2), "pods": pods, "board": board, "info": info}) + "\n")
            n += 1
    el = time.time() - t0
    return {"frames": n, "seconds": round(el, 1), "no_card_frames_ocr_skipped": skipped, "ocr_calls": ocr.calls, "ocr_cache_hits": ocr.hits}

def _worker(args):
    return run_span(*args)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("style"); ap.add_argument("out")
    ap.add_argument("--fps", type=float, default=0.5)
    ap.add_argument("--start", type=float, default=0)
    ap.add_argument("--dur", type=float, default=0)
    ap.add_argument("--workers", type=int, default=1)
    ap.add_argument("--chunk", type=float, default=120, help="seconds of video per parallel chunk")
    a = ap.parse_args()
    t0 = time.time()
    total = a.dur or max(0.0, probe_duration(a.video) - a.start)
    if a.workers <= 1 or total <= a.chunk:
        stats = run_span(a.video, a.style, a.out, a.fps, a.start, a.dur)
    else:
        jobs = []
        s = a.start
        end = a.start + total
        k = 0
        while s < end - 1e-6:
            d = min(a.chunk, end - s)
            jobs.append((a.video, a.style, f"{a.out}.part{k:03d}", a.fps, s, d))
            s += d
            k += 1
        with ProcessPoolExecutor(max_workers=a.workers) as ex:
            parts = list(ex.map(_worker, jobs))
        stats = {"frames": 0, "no_card_frames_ocr_skipped": 0, "ocr_calls": 0, "ocr_cache_hits": 0, "chunks": len(jobs), "workers": a.workers}
        with open(a.out, "w", encoding="utf-8") as fo:
            for job in jobs:
                with open(job[2], encoding="utf-8") as fi:
                    for line in fi:
                        fo.write(line)
                os.remove(job[2])
        for p in parts:
            for key in ("frames", "no_card_frames_ocr_skipped", "ocr_calls", "ocr_cache_hits"):
                stats[key] += p[key]
    el = time.time() - t0
    stats["seconds"] = round(el, 1)
    stats["video_seconds"] = round(total, 1)
    stats["fps_processed"] = round(stats["frames"] / el, 2) if el else None
    stats["processing_minutes_per_video_hour"] = round((el / total) * 60, 2) if total else None
    print(json.dumps(stats))

if __name__ == "__main__":
    main()
