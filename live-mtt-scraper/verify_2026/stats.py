#!/usr/bin/env python3
"""Run exported live-MTT PokerStars text through parse_mda and compute initial live stats."""
import sys, os, re, json, collections
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
for _p in (ROOT, HERE, os.path.dirname(ROOT), "/workspace/poker-trainer"):
    if os.path.exists(os.path.join(_p, "parse_mda.py")) and _p not in sys.path:
        sys.path.insert(0, _p)
import parse_mda as M

def split(text):
    chunks=[]; cur=None
    for line in text.splitlines():
        if re.match(r"^(PokerStars Hand|CoinPoker Hand|Game Hand) #", line):
            if cur is not None: chunks.append(cur)
            cur=[line]
        elif cur is not None:
            cur.append(line)
    if cur is not None: chunks.append(cur)
    return chunks

def headers_ok(chunks):
    n = 0
    for c in chunks:
        try:
            n += 1 if M.parse_text_hand(c, "PokerStars")["ok"] else 0
        except Exception:
            pass
    return n

def run(path, video_hours):
    chunks = split(open(path, encoding="utf-8").read())
    meta = collections.Counter(); C = collections.Counter()
    streets = collections.Counter(); dealt = 0; players_total = 0
    vpip_opp = 0; vpip_yes = 0
    placeholders = 0; dup_cards = 0; unknown_stacks = 0
    issues = collections.Counter()
    per_hand = []
    crashes = []
    real_players = []
    btn0 = 0
    for c in chunks:
        try:
            h = M.parse_text_hand(c, "PokerStars")
        except Exception as ex:
            crashes.append((c[0][:34], "parse_text_hand", type(ex).__name__ + ": " + str(ex)))
            bad = [l for l in c if re.match(r"^.*: (bets|calls|raises)$", l)]
            crashes[-1] = crashes[-1] + ("lines: " + " | ".join(bad),)
            continue
        before = meta["hands_ok"]
        try:
            M.analyze(h, "PokerStars", "mid", C, meta)
        except Exception as ex:
            meta["exception_" + type(ex).__name__] += 1
        ok = meta["hands_ok"] > before
        txt = "\n".join(c)
        if "UnknownSB" in txt or "UnknownBB" in txt: placeholders += 1
        if "Seat #0 is the button" in txt: btn0 += 1
        # duplicate cards within a hand (hole + board)
        cards = []
        for line in c:
            if line.startswith("Dealt to"):
                m = re.search(r"\[(.*?)\]", line)
                if m: cards += m.group(1).split()
            if line.startswith("*** FLOP"):
                m = re.search(r"\[(.*?)\]", line); cards += m.group(1).split() if m else []
            if line.startswith("*** TURN") or line.startswith("*** RIVER"):
                ms = re.findall(r"\[(.*?)\]", line)
                if ms: cards += ms[-1].split()
        if len(cards) != len(set(cards)): dup_cards += 1
        for line in c:
            if re.match(r"^Seat \d+: .* \(0 in chips\)", line): unknown_stacks += 1
        npl = len(h["seats"])
        if ok:
            players_total += npl
            real_players.append(npl - sum(1 for v in h["seats"].values() if v[0] in ("UnknownSB", "UnknownBB")))
            if any(l.startswith("*** FLOP") for l in c): streets["flop"] += 1
            if any(l.startswith("*** TURN") for l in c): streets["turn"] += 1
            if any(l.startswith("*** RIVER") for l in c): streets["river"] += 1
            streets["preflop_only"] += 0 if any(l.startswith("*** FLOP") for l in c) else 1
            # VPIP: player voluntarily calls/raises/bets preflop (posts excluded). BB check not voluntary.
            vol = set()
            for nm, verb, amt, ai in h["streets"]["pre"]:
                if verb in ("call", "raise", "bet"):
                    vol.add(nm)
            seated = {v[0] for v in h["seats"].values()}
            vpip_opp += len(seated)
            vpip_yes += len(vol & seated)
        per_hand.append(ok)
    def agg(prefix, acts):
        cnt = collections.Counter()
        for k, v in C.items():
            if k[0] == prefix and k[1] in M.STACK_BUCKETS:
                cnt[k[-1]] += v
        return cnt
    rfi = agg("rfi", None); sb_un = agg("sb_unopened", None)
    face = collections.Counter(); face_nc = collections.Counter()
    for k, v in C.items():
        if k[0] in ("face_rfi", "face_rfi_plus_callers") and k[1] in M.STACK_BUCKETS:
            face[k[-1]] += v
        if k[0] == "face_rfi" and k[1] in M.STACK_BUCKETS:
            face_nc[k[-1]] += v
    cb = collections.Counter()
    for k, v in C.items():
        if k[0] == "flop_cbet":
            cb[k[-1]] += v
    def pct(a, b): return round(100.0 * a / b, 1) if b else None
    rfi_n = sum(v for k, v in rfi.items() if k in ("fold", "limp", "raise", "shove") or k.startswith("raise"))
    rfi_raise = sum(v for k, v in rfi.items() if k == "raise" or k.startswith("raise_"))
    face_n = sum(face.values())
    threeb = face.get("3bet", 0) + face.get("3bet_shove", 0)
    cb_n = sum(cb.values())
    n_ok = meta["hands_ok"]
    out = {
        "file": path,
        "hands_split": len(chunks),
        "parser_crashes": crashes,
        "hands_with_button_seat_0": btn0,
        "avg_real_players_excl_placeholders": round(sum(real_players) / len(real_players), 2) if real_players else None,
        "headers_ok": headers_ok(chunks),
        "hands_ok": n_ok,
        "meta": dict(meta),
        "hands_with_placeholder_blind_seat": placeholders,
        "hands_with_duplicate_card": dup_cards,
        "seats_with_zero_stack": unknown_stacks,
        "streets": dict(streets),
        "avg_players_dealt": round(players_total / n_ok, 2) if n_ok else None,
        "hands_per_video_hour": round(len(chunks) / video_hours, 1),
        "hands_ok_per_video_hour": round(n_ok / video_hours, 1),
        "vpip": {"player_hands": vpip_opp, "vpip": vpip_yes, "pct": pct(vpip_yes, vpip_opp)},
        "rfi": {"counts": dict(rfi), "opps": rfi_n, "raises": rfi_raise, "pct": pct(rfi_raise, rfi_n)},
        "sb_unopened": dict(sb_un),
        "threebet_vs_rfi": {"counts": dict(face), "opps": face_n, "threebets": threeb, "pct": pct(threeb, face_n)},
        "threebet_vs_rfi_no_callers": {"counts": dict(face_nc), "opps": sum(face_nc.values()), "threebets": face_nc.get("3bet", 0) + face_nc.get("3bet_shove", 0), "pct": pct(face_nc.get("3bet", 0) + face_nc.get("3bet_shove", 0), sum(face_nc.values()))},
        "flop_cbet": {"counts": dict(cb), "opps": cb_n, "cbets": cb.get("cbet", 0), "pct": pct(cb.get("cbet", 0), cb_n)},
    }
    return out

if __name__ == "__main__":
    res = [run(p, float(sys.argv[1])) for p in sys.argv[2:]]
    print(json.dumps(res, indent=1))
