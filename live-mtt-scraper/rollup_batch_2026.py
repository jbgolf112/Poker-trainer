#!/usr/bin/env python3
"""Incremental rollup of the 2026 live MTT batch.

Usage: python3 rollup_batch_2026.py
Reads batch_2026_queue.json + batch_2026_state.json, runs every completed
out_batch_2026/<video_id>.txt through parse_mda (same logic as verify_2026/stats.py),
and writes out_batch_2026/live_mtt_2026_summary.json, then copies it to the trainer store.
"""
import sys, os, re, json, collections, shutil, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
# parse_mda.py ships in this folder on the Claude worker branch; the box also keeps a copy one level up.
for _p in (HERE, os.path.join(HERE, "verify"), os.path.dirname(HERE), "/workspace/poker-trainer"):
    if os.path.exists(os.path.join(_p, "parse_mda.py")) and _p not in sys.path:
        sys.path.insert(0, _p)
sys.path.insert(0, os.path.join(HERE, "verify_2026"))
import parse_mda as M
from stats import run as stats_run

OUT = os.path.join(HERE, "out_batch_2026")
SUMMARY = os.path.join(OUT, "live_mtt_2026_summary.json")
STORE = "/cursor/stores/store-f2cd058f-5788-48ba-9821-547d0aba841f/trainer-data/live-mtt-2026-mda.json"


def atomic_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
        f.flush(); os.fsync(f.fileno())
    os.replace(tmp, path)


def pct(a, b):
    return round(100.0 * a / b, 1) if b else None


class Group:
    def __init__(self):
        self.streams = 0; self.hours = 0.0
        self.hands_exported = 0; self.hands_ok = 0; self.headers_ok = 0
        self.crashes = 0; self.dup = 0; self.btn0 = 0; self.placeholder = 0
        self.vpip_opp = 0; self.vpip = 0
        self.rfi_opp = 0; self.rfi = 0
        self.tb_opp = 0; self.tb = 0
        self.cb_opp = 0; self.cb = 0
        self.streets = collections.Counter()

    def add(self, s, hours):
        self.streams += 1; self.hours += hours
        self.hands_exported += s["hands_split"]
        self.hands_ok += s["hands_ok"]
        self.headers_ok += s["headers_ok"]
        self.crashes += len(s["parser_crashes"])
        self.dup += s["hands_with_duplicate_card"]
        self.btn0 += s["hands_with_button_seat_0"]
        self.placeholder += s["hands_with_placeholder_blind_seat"]
        self.vpip_opp += s["vpip"]["player_hands"]; self.vpip += s["vpip"]["vpip"]
        self.rfi_opp += s["rfi"]["opps"]; self.rfi += s["rfi"]["raises"]
        self.tb_opp += s["threebet_vs_rfi"]["opps"]; self.tb += s["threebet_vs_rfi"]["threebets"]
        self.cb_opp += s["flop_cbet"]["opps"]; self.cb += s["flop_cbet"]["cbets"]
        self.streets.update(s["streets"])

    def out(self):
        return {
            "streams_done": self.streams,
            "hours_scraped": round(self.hours, 2),
            "hands_exported": self.hands_exported,
            "hands_parsed_ok": self.hands_ok,
            "headers_ok": self.headers_ok,
            "parser_crashes": self.crashes,
            "hands_with_duplicate_cards": self.dup,
            "hands_with_button_seat_0": self.btn0,
            "hands_with_placeholder_blind_seat": self.placeholder,
            "hands_per_video_hour": round(self.hands_exported / self.hours, 2) if self.hours else None,
            "streets": dict(self.streets),
            "vpip": {"player_hands": self.vpip_opp, "vpip": self.vpip, "pct": pct(self.vpip, self.vpip_opp)},
            "rfi": {"opps": self.rfi_opp, "raises": self.rfi, "pct": pct(self.rfi, self.rfi_opp)},
            "threebet_vs_rfi": {"opps": self.tb_opp, "threebets": self.tb, "pct": pct(self.tb, self.tb_opp)},
            "flop_cbet": {"opps": self.cb_opp, "cbets": self.cb, "pct": pct(self.cb, self.cb_opp)},
        }


def rollup(queue_path=None, state_path=None, out_dir=None, summary_name="live_mtt_2026_summary.json", copy_store=True):
    queue_path = queue_path or os.path.join(HERE, "batch_2026_queue.json")
    out_dir = out_dir or OUT
    summary_path = os.path.join(out_dir, summary_name)
    queue = json.load(open(queue_path, encoding="utf-8"))["queue"]
    state_path = state_path or os.path.join(HERE, "batch_2026_state.json")
    state = json.load(open(state_path, encoding="utf-8")) if os.path.exists(state_path) else {"videos": {}}
    vids = state.get("videos", {})
    overall = Group()
    by_channel = collections.defaultdict(Group)
    by_tier = collections.defaultdict(Group)
    per_stream = []
    for q in queue:
        st = vids.get(q["video_id"], {})
        if st.get("status") != "done":
            continue
        txt = os.path.join(out_dir, q["video_id"] + ".txt")
        if not os.path.exists(txt):
            continue
        hours = float(st.get("video_hours") or q["hours"])
        s = stats_run(txt, hours if hours else 1.0)
        overall.add(s, hours)
        by_channel[q["channel"]].add(s, hours)
        by_tier[q["tier"]].add(s, hours)
        per_stream.append({
            "seq": q["seq"], "video_id": q["video_id"], "channel": q["channel"], "tier": q["tier"],
            "title": q["title"], "hours": round(hours, 2),
            "hands_exported": s["hands_split"], "hands_parsed_ok": s["hands_ok"],
            "parser_crashes": len(s["parser_crashes"]),
            "hands_with_duplicate_cards": s["hands_with_duplicate_card"],
            "vpip_pct": s["vpip"]["pct"], "rfi_pct": s["rfi"]["pct"],
            "threebet_pct": s["threebet_vs_rfi"]["pct"], "flop_cbet_pct": s["flop_cbet"]["pct"],
            "card_rank_counts": st.get("card_rank_counts"),
            "tch_rank_check": st.get("tch_rank_check"),
        })
    status_counts = collections.Counter(vids.get(q["video_id"], {}).get("status", "pending") for q in queue)
    summary = {
        "updated": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "batch": "2026 live NLH MTT, 5 calibrated channels",
        "queue_streams": len(queue),
        "queue_hours": round(sum(q["hours"] for q in queue), 2),
        "status_counts": dict(status_counts),
        "overall": overall.out(),
        "by_tier": {k: g.out() for k, g in sorted(by_tier.items())},
        "by_channel": {k: g.out() for k, g in sorted(by_channel.items())},
        "streams": per_stream,
        "failed": [{"video_id": q["video_id"], "channel": q["channel"], "error": vids.get(q["video_id"], {}).get("error")}
                   for q in queue if vids.get(q["video_id"], {}).get("status") == "failed"],
    }
    o = summary["overall"]
    summary.update({
        "total_streams_done": o["streams_done"], "hours_scraped": o["hours_scraped"],
        "hands_exported": o["hands_exported"], "hands_parsed": o["hands_parsed_ok"],
        "duplicate_card_count": o["hands_with_duplicate_cards"],
    })
    os.makedirs(out_dir, exist_ok=True)
    atomic_json(summary_path, summary)
    copied = False
    if not copy_store:
        return summary, copied
    try:
        os.makedirs(os.path.dirname(STORE), exist_ok=True)
        tmp = STORE + ".tmp"
        shutil.copyfile(SUMMARY, tmp)
        os.replace(tmp, STORE)
        copied = True
    except Exception as ex:
        summary["store_copy_error"] = repr(ex)
    return summary, copied


if __name__ == "__main__":
    s, copied = rollup()
    print(json.dumps({"streams_done": s["total_streams_done"], "hours": s["hours_scraped"],
                      "hands_exported": s["hands_exported"], "hands_parsed": s["hands_parsed"],
                      "dup": s["duplicate_card_count"], "store_copied": copied}))
