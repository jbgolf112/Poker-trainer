#!/usr/bin/env python3
"""
Parse Poker Hands MDA December 2026 MTT hand-history archives (PokerStars, WPN,
iPoker XML, CoinPoker) straight out of the zip files and compute empirical
population frequencies for the exploitative MTT trainer.

Usage: python3 parse_mda.py [--raw DIR] [--out JSON] [--procs N]
"""
import argparse, collections, glob, json, os, re, sys, zipfile
from multiprocessing import Pool

RAW = "/workspace/poker-trainer/mda-raw"
OUT = "/workspace/poker-trainer/data/mda-population-stats.json"

ROOM_KEYS = [("PokerStars", "PokerStars"), ("WPN", "WPN"), ("iPoker", "iPoker"), ("Coin", "CoinPoker")]
STACK_BUCKETS = ["<12bb", "12-18bb", "18-25bb", "25-35bb", "35-50bb", "50bb+"]
POS_ORDER = ["UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO", "BTN", "SB", "BB"]

def stack_buckets(bb):
    out = [stack_bucket(bb)]
    if 15 <= bb < 40: out.append("15-40bb")
    if bb < 18: out.append("<18bb")
    return out

def stack_bucket(bb):
    if bb < 12: return "<12bb"
    if bb < 18: return "12-18bb"
    if bb < 25: return "18-25bb"
    if bb < 35: return "25-35bb"
    if bb < 50: return "35-50bb"
    return "50bb+"

def num(s):
    return float(s.replace(",", ""))

# ---------------------------------------------------------------- text rooms
RE_SEAT = re.compile(r"^Seat (\d+): (.*) \(([\d.,]+)(?: in chips)?[^)]*\)(.*)$")
RE_TABLE = re.compile(r"^Table '.*?' (\d+)-max Seat #(\d+) is the button")
RE_BLINDS_PS = re.compile(r"Level [IVXLC]+ \(([\d.,]+)/([\d.,]+)\)")
RE_BLINDS_COIN = re.compile(r"\(([\d.,]+)/([\d.,]+)(?: - Ante ([\d.,]+)| ante ([\d.,]+) play)?\)")  # Dec+ format "- Ante X"; Jan-Mar 2026 format "ante X play"
RE_BLINDS_WPN = re.compile(r"Level \d+ \(([\d.,]+)/([\d.,]+)\)")
RE_PS_ACT = re.compile(r"^(.*?): (folds|checks|calls|bets|raises)\b(?: (-?[\d.,]+))?(?: to ([\d.,]+))?(.*)$")  # CoinPoker Jan-Mar 2026 occasionally logs a negative increment ("raises -1282 to 1918")
RE_WPN_ACT = re.compile(r"^(.*) (folds|checks|calls|bets|raises)\b(?: ([\d.,]+))?(?: to ([\d.,]+))?( and is all-in)?\s*$")

def parse_text_hand(lines, room):
    h = {"seats": {}, "posts": [], "streets": {"pre": [], "flop": [], "turn": [], "river": []},
         "sb_poster": None, "bb_poster": None, "button": None, "max_seats": None, "ok": True}
    head = lines[0]
    m = re.search(r"Tournament #(\d+)", head)
    h["tournament"] = m.group(1) if m else None
    if room == "PokerStars":
        m = RE_BLINDS_PS.search(head)
    elif room == "CoinPoker":
        m = RE_BLINDS_COIN.search(head)
    else:
        m = RE_BLINDS_WPN.search(head)
    if not m:
        h["ok"] = False; return h
    h["sb"], h["bb"] = num(m.group(1)), num(m.group(2))
    street = None
    started = False
    for line in lines[1:]:
        if not line:
            continue
        if line.startswith("*** "):
            if line.startswith("*** HOLE CARDS"): street = "pre"; started = True
            elif line.startswith("*** FLOP"): street = "flop"
            elif line.startswith("*** TURN"): street = "turn"
            elif line.startswith("*** RIVER"): street = "river"
            else: street = None  # summary / showdown
            continue
        if street is None and not started:
            if line.startswith("Table '"):
                m = RE_TABLE.match(line)
                if m:
                    h["max_seats"], h["button"] = int(m.group(1)), int(m.group(2))
            elif line.startswith("Seat "):
                m = RE_SEAT.match(line)
                if m:
                    suffix = m.group(4)
                    if "out of hand" in suffix:
                        continue
                    h["seats"][int(m.group(1))] = [m.group(2), num(m.group(3))]
            elif room == "WPN":
                if " posts " in line:
                    nm, rest = line.split(" posts ", 1)
                    if rest.startswith("ante"):
                        h["posts"].append((nm, "ante", num(rest.split()[1]), "all-in" in rest))
                    elif rest.startswith("the small blind"):
                        h["sb_poster"] = nm; h["posts"].append((nm, "sb", num(rest.split()[3]), "all-in" in rest))
                    elif rest.startswith("the big blind"):
                        h["bb_poster"] = nm; h["posts"].append((nm, "bb", num(rest.split()[3]), "all-in" in rest))
                    else:
                        h["posts"].append((nm, "other", 0, False))
            elif ": posts " in line:
                nm, rest = line.split(": posts ", 1)
                if rest.startswith("the ante"):
                    h["posts"].append((nm, "ante", num(rest.split()[2]), "all-in" in rest))
                elif rest.startswith("small blind"):
                    h["sb_poster"] = nm; h["posts"].append((nm, "sb", num(rest.split()[2]), "all-in" in rest))
                elif rest.startswith("big blind"):
                    h["bb_poster"] = nm; h["posts"].append((nm, "bb", num(rest.split()[2]), "all-in" in rest))
                else:
                    h["posts"].append((nm, "other", 0, False))
            continue
        # action streets
        if room == "WPN":
            m = RE_WPN_ACT.match(line)
            if not m:
                continue
            nm, verb, a, to, ai = m.groups()
            ai = bool(ai)
        else:
            m = RE_PS_ACT.match(line)
            if not m:
                continue
            nm, verb, a, to, rest = m.groups()
            ai = "all-in" in rest
        if verb == "raises":
            h["streets"][street].append((nm, "raise", num(to), ai))
        elif verb == "bets":
            h["streets"][street].append((nm, "bet", num(a), ai))
        elif verb == "calls":
            h["streets"][street].append((nm, "call", num(a), ai))
        else:
            h["streets"][street].append((nm, verb, 0.0, False))
    return h

# ---------------------------------------------------------------- iPoker XML
RE_IP_PLAYER = re.compile(r'<player [^>]*dealer="(\d)"[^>]*chips="([\d.,]+)"[^>]*name="([^"]*)"[^>]*seat="(\d+)"')
RE_IP_ACTION = re.compile(r'<action no="\d+" sum="([\d.,]+)" player="([^"]*)" type="(\d+)"')

def parse_ipoker_file(text):
    out = []
    for chunk in text.split("<root>")[1:]:
        h = {"seats": {}, "posts": [], "streets": {"pre": [], "flop": [], "turn": [], "river": []},
             "sb_poster": None, "bb_poster": None, "button": None, "max_seats": None, "ok": True}
        m = re.search(r"<tournamentcode>(\d+)</tournamentcode>", chunk)
        h["tournament"] = m.group(1) if m else None
        m = re.search(r"<tablesize>(\d+)</tablesize>", chunk)
        h["max_seats"] = int(m.group(1)) if m else None
        m = re.search(r"<smallblind>([\d.,]+)</smallblind>", chunk); h["sb"] = num(m.group(1)) if m else 0
        m = re.search(r"<bigblind>([\d.,]+)</bigblind>", chunk); h["bb"] = num(m.group(1)) if m else 0
        dealer_seat = None
        for d, chips, name, seat in RE_IP_PLAYER.findall(chunk):
            h["seats"][int(seat)] = [name, num(chips)]
            if d == "1": dealer_seat = int(seat)
        h["button"] = dealer_seat
        rounds = re.split(r'<round no="(\d+)">', chunk)
        # rounds: [before, '0', body0, '1', body1, ...]
        raw = {}
        for i in range(1, len(rounds) - 1, 2):
            raw[int(rounds[i])] = RE_IP_ACTION.findall(rounds[i + 1])
        ante = collections.Counter()
        for s, nm, t in raw.get(0, []):
            s = num(s)
            if t == "15":
                ante[nm] += s; h["posts"].append((nm, "ante", s, False))
            elif t == "1":
                h["sb_poster"] = nm; h["posts"].append((nm, "sb", s, False))
            elif t == "2":
                h["bb_poster"] = nm; h["posts"].append((nm, "bb", s, False))
            else:
                h["posts"].append((nm, "other", s, False))
        stacks = {v[0]: v[1] for v in h["seats"].values()}
        invested = collections.Counter()
        for nm, a in ante.items(): invested[nm] += a
        for nm, kind, s, ai in h["posts"]:
            if kind in ("sb", "bb"): invested[nm] += s
        for rno, st in ((1, "pre"), (2, "flop"), (3, "turn"), (4, "river")):
            street_inv = collections.Counter()
            if rno == 1:
                for nm, kind, s, ai in h["posts"]:
                    if kind in ("sb", "bb"): street_inv[nm] += s
            cur = h["bb"] if rno == 1 else 0.0
            for s, nm, t in raw.get(rno, []):
                s = num(s)
                allin = t == "7" or (nm in stacks and invested[nm] + s >= stacks[nm] - 1e-9)
                if t == "0":
                    h["streets"][st].append((nm, "folds", 0.0, False)); continue
                if t == "4":
                    h["streets"][st].append((nm, "checks", 0.0, False)); continue
                if t == "3":
                    h["streets"][st].append((nm, "call", s, allin))
                elif t == "5":
                    h["streets"][st].append((nm, "bet", s, allin)); cur = max(cur, street_inv[nm] + s)
                elif t == "23":
                    street_inv[nm] += s; invested[nm] += s
                    h["streets"][st].append((nm, "raise", street_inv[nm], allin)); cur = max(cur, street_inv[nm])
                    continue
                elif t == "7":
                    total = street_inv[nm] + s
                    if total > cur + 1e-9:
                        verb = "raise" if (cur > 0 or rno == 1) else "bet"
                        h["streets"][st].append((nm, verb, total, True)); cur = total
                    else:
                        h["streets"][st].append((nm, "call", s, True))
                else:
                    h["unknown_action"] = t
                    continue
                street_inv[nm] += s; invested[nm] += s
        out.append(h)
    return out

# ---------------------------------------------------------------- positions
def assign_positions(h):
    seats = h["seats"]
    name2seat = {v[0]: k for k, v in seats.items()}
    if len(name2seat) != len(seats):
        return None, "dup_names"
    bb_name = h["bb_poster"]; sb_name = h["sb_poster"]
    if bb_name not in name2seat:
        return None, "no_bb"
    order = sorted(seats)
    n = len(order)
    if n < 2:
        return None, "lt2"
    bb_seat = name2seat[bb_name]
    bi = order.index(bb_seat)
    # clockwise list starting at BB, going backwards: BB, SB?, BTN?, CO...
    back = [order[(bi - k) % n] for k in range(n)]
    pos = {}
    pos[bb_name] = "BB"
    idx = 1
    if sb_name is not None:
        if sb_name not in name2seat: return None, "sb_not_seated"
        if n == 2:
            pos[sb_name] = "SB"
            return pos, None
        if back[1] != name2seat[sb_name]:
            return None, "sb_not_right_of_bb"
        pos[sb_name] = "SB"; idx = 2
    else:
        if n == 2: return None, "hu_no_sb"
    rest = back[idx:]  # from BTN backwards
    btn = h["button"]
    if rest:
        if btn in seats and rest[0] == btn:
            pos[seats[rest[0]][0]] = "BTN"; rest = rest[1:]
        elif btn in seats and sb_name is not None and n > 2 and btn == name2seat.get(sb_name):
            return None, "btn_is_sb"
        # else dead button: no BTN label
    labels_back = ["CO", "HJ", "LJ", "UTG+2", "UTG+1"]
    m = len(rest)
    for j, s in enumerate(rest):
        if j < 3:
            lab = labels_back[j]
        elif j == m - 1:
            lab = "UTG"
        elif j == m - 2 and m >= 5:
            lab = "UTG+1"
        else:
            lab = "UTG+2"
        pos[seats[s][0]] = lab
    return pos, None

# ---------------------------------------------------------------- analysis
def analyze(h, room, tier, C, meta):
    if not h["ok"] or not h["bb"]:
        meta["bad_header"] += 1; return
    pos, err = assign_positions(h)
    if err:
        meta["pos_err_" + err] += 1; return
    bb = h["bb"]
    stacks = {v[0]: v[1] for v in h["seats"].values()}
    ante = collections.Counter()
    for nm, kind, s, ai in h["posts"]:
        if kind == "ante": ante[nm] += s
        if kind == "other": meta["other_post"] += 1
    # remaining stack after antes (chips behind available for betting)
    behind0 = {p: stacks[p] - ante[p] for p in stacks}
    players = set(stacks)
    pre = [a for a in h["streets"]["pre"] if a[0] in players]
    if len(pre) != len(h["streets"]["pre"]):
        meta["actor_not_seated"] += 1

    n_players = len(players)
    meta["hands_ok"] += 1
    meta["tablesize_%d" % n_players] += 1

    invested = collections.Counter()  # street investment preflop incl blinds
    for nm, kind, s, ai in h["posts"]:
        if kind in ("sb", "bb"): invested[nm] += s
    cur_bet = bb
    raises = 0
    limpers = 0
    callers_since_raise = 0
    opener = None
    threebettor = None
    folded = set()
    allin = set()
    acted_since_raise = set()
    open_to = None
    # record preflop events for later
    pfr_aggressor = None
    sb_name = h["sb_poster"]; bb_name = h["bb_poster"]
    sb_first_action = None
    bb_after_sb_limp = None
    folded_to_sb = True
    preflop_callers_total = 0

    def eff(p, q):
        return min(behind0[p], behind0[q]) / bb

    for (p, verb, amt, ai) in pre:
        if p in folded:
            meta["acted_after_fold"] += 1
        rem = behind0[p] - invested[p]
        is_allin = ai or (verb in ("raise", "call") and rem - (amt - invested[p] if verb == "raise" else amt) <= 1e-6)
        # ---------- SB vs BB unopened
        if p == sb_name and n_players >= 2 and raises == 0 and limpers == 0 and sb_first_action is None and folded_to_sb:
            e = eff(sb_name, bb_name) if bb_name in behind0 else behind0[sb_name] / bb
            if verb == "folds": a = "fold"
            elif verb == "call": a = "shove" if is_allin else "limp"
            elif verb == "raise": a = "shove" if is_allin else "raise"
            else: a = None
            sb_first_action = a
            if a:
                for _b in stack_buckets(e):
                    C[("sb_unopened", _b, pos.get(p, "SB"), a)] += 1
                if a == "raise":
                    sz = "raise_min_small" if amt <= 2.5 * bb + 1e-9 else "raise_large"
                    for _b in stack_buckets(e):
                        C[("sb_unopened", _b, pos.get(p, "SB"), sz)] += 1
                    C[("sb_open_size_x100", stack_bucket(e), int(round(amt / bb * 100)))] += 1
        elif p != sb_name and sb_first_action is None and verb != "folds":
            folded_to_sb = False
        # ---------- BB vs SB limp
        if p == bb_name and sb_first_action == "limp" and raises == 0 and limpers == 1 and bb_after_sb_limp is None:
            e = eff(sb_name, bb_name)
            if verb == "checks": a = "check"
            elif verb == "raise": a = "iso_shove" if is_allin else "iso_raise"
            elif verb == "folds": a = "fold"
            else: a = None
            bb_after_sb_limp = a
            if a:
                for _b in stack_buckets(e):
                    C[("bb_vs_sb_limp", _b, a)] += 1

        # ---------- RFI (unopened)
        if raises == 0 and limpers == 0 and p != bb_name:
            e = behind0[p] / bb
            if verb == "folds": a = "fold"
            elif verb == "call": a = "shove" if is_allin else "limp"
            elif verb == "raise": a = "shove" if is_allin else "raise"
            else: a = None
            if a:
                for _b in stack_buckets(e):
                    C[("rfi", _b, pos[p], a)] += 1
                if a == "raise":
                    sz = "raise_min_small" if amt <= 2.5 * bb + 1e-9 else "raise_large"
                    for _b in stack_buckets(e):
                        C[("rfi", _b, pos[p], sz)] += 1
                    C[("rfi_open_size_x100", stack_bucket(e), pos[p], int(round(amt / bb * 100)))] += 1
        # ---------- facing 1 RFI
        if raises == 1 and limpers == 0 and p != opener:
            e = eff(p, opener)
            if verb == "folds": a = "fold"
            elif verb == "call": a = "call"
            elif verb == "raise": a = "3bet_shove" if is_allin else "3bet"
            else: a = None
            if a:
                kind = "face_rfi" if callers_since_raise == 0 else "face_rfi_plus_callers"
                for _b in stack_buckets(e):
                    C[(kind, _b, pos[p], pos[opener], a)] += 1
        # ---------- facing limpers (first raise over limps = iso)
        if raises == 0 and limpers >= 1 and p != bb_name or (raises == 0 and limpers >= 1 and p == bb_name):
            if not (p == bb_name and sb_first_action == "limp" and limpers == 1):
                e = behind0[p] / bb
                if verb == "folds": a = "fold"
                elif verb == "call": a = "overlimp"
                elif verb == "checks": a = "check"
                elif verb == "raise": a = "iso_shove" if is_allin else "iso_raise"
                else: a = None
                if a: C[("face_limpers", stack_bucket(e), pos[p], a)] += 1
        # ---------- opener facing 3bet
        if raises == 2 and p == opener and p not in acted_since_raise:
            e = eff(opener, threebettor)
            if verb == "folds": a = "fold"
            elif verb == "call": a = "call"
            elif verb == "raise": a = "4bet_shove" if is_allin else "4bet"
            else: a = None
            if a:
                kind = "face_3bet" if callers_since_raise == 0 else "face_3bet_plus_callers"
                for _b in stack_buckets(e):
                    C[(kind, _b, pos[opener], pos[threebettor], a)] += 1

        # ---------- update state
        if verb == "folds":
            folded.add(p)
        elif verb == "call":
            if raises == 0:
                limpers += 1
            else:
                callers_since_raise += 1
            invested[p] += amt
            if is_allin: allin.add(p)
        elif verb == "raise":
            raises += 1
            if raises == 1: opener = p; open_to = amt
            elif raises == 2: threebettor = p
            callers_since_raise = 0
            acted_since_raise = set()
            invested[p] = amt
            cur_bet = max(cur_bet, amt)
            pfr_aggressor = p
            if is_allin: allin.add(p)
        acted_since_raise.add(p)

    # ---------------- postflop
    if raises not in (1, 2):
        return
    pot_type = "SRP" if raises == 1 else "3BP"
    flop = h["streets"]["flop"]
    if not flop and not any(s in ("flop",) for s in []):
        pass
    saw_flop = [p for p in players if p not in folded]
    if len(saw_flop) != 2 or not flop:
        return
    pfa = pfr_aggressor
    if pfa not in saw_flop:
        return
    dfd = [p for p in saw_flop if p != pfa][0]
    # postflop order: from SB seat clockwise; last = IP
    seats = h["seats"]; name2seat = {v[0]: k for k, v in seats.items()}
    order = sorted(seats); n = len(order)
    bb_seat = name2seat[bb_name]
    bi = order.index(bb_seat)
    if n_players == 2:
        start = order[(bi - 1) % n]  # SB/button acts first postflop
        cw = [order[(order.index(start) + k) % n] for k in range(n)]
    else:
        sb_seat = name2seat.get(sb_name) if sb_name else None
        if sb_seat is None:
            # dead SB: first seat after button
            b = h["button"]
            startpos = (order.index(b) + 1) % n if b in order else (bi) % n
        else:
            startpos = order.index(sb_seat)
        cw = [order[(startpos + k) % n] for k in range(n)]
    cw_names = [seats[s][0] for s in cw]
    ip_player = max(saw_flop, key=lambda p: cw_names.index(p))
    pfa_ip = (ip_player == pfa)
    e = min(behind0[pfa] - invested[pfa], behind0[dfd] - invested[dfd]) / bb
    sbk = stack_bucket(e)
    pfa_pos = "IP" if pfa_ip else "OOP"
    dfd_pos = "OOP" if pfa_ip else "IP"

    def street_stats(actions):
        return [(a[0], a[1], a[3]) for a in actions if a[0] in saw_flop]

    F = street_stats(flop)
    # check-raise opportunities (any player) on flop
    checked = set(); bet_faced_after_check = {}
    bets_seen = 0
    for i, (p, verb, ai) in enumerate(F):
        if verb == "checks":
            checked.add(p)
        elif verb in ("bet",):
            bets_seen += 1
        elif verb == "raise":
            if p in checked and bets_seen >= 1 and p not in bet_faced_after_check:
                bet_faced_after_check[p] = "raise"
            bets_seen += 1
        elif verb in ("call", "folds"):
            if p in checked and bets_seen >= 1 and p not in bet_faced_after_check:
                bet_faced_after_check[p] = "call" if verb == "call" else "fold"
    for p, r in bet_faced_after_check.items():
        role = "pfa" if p == pfa else "defender"
        for _b in stack_buckets(e):
            C[("flop_xr", pot_type, _b, role, "IP" if p == ip_player else "OOP", "xr" if r == "raise" else "no_xr")] += 1

    # c-bet
    cbet = None  # True/False
    cbet_called = False
    cbet_raised = False
    idx_resp = None
    for i, (p, verb, ai) in enumerate(F):
        if p == pfa:
            if any(v in ("bet", "raise") for (q, v, a) in F[:i]):
                cbet = None  # donk / already bet: no cbet opportunity
            else:
                cbet = verb in ("bet", "raise")
            idx_resp = i
            break
    if cbet is None:
        return
    for _b in stack_buckets(e):
        C[("flop_cbet", pot_type, _b, pfa_pos, "cbet" if cbet else "check")] += 1
    if not cbet:
        # delayed lines: PFA checked flop. Track turn/river bets by PFA when checked to
        T = street_stats(h["streets"]["turn"]); R = street_stats(h["streets"]["river"])
        if T and not any(v == "folds" for (q, v, a) in F):
            for i, (p, verb, ai) in enumerate(T):
                if p == pfa:
                    if not any(v in ("bet", "raise") for (q, v, a) in T[:i]):
                        delayed = verb in ("bet", "raise")
                        for _b in stack_buckets(e):
                            C[("turn_delayed_cbet", pot_type, _b, pfa_pos, "bet" if delayed else "check")] += 1
                        if delayed:
                            for (q, v, a) in T[i + 1:]:
                                if q == dfd:
                                    for _b in stack_buckets(e):
                                        C[("fold_to_turn_delayed_cbet", pot_type, _b, dfd_pos, "fold" if v == "folds" else "continue")] += 1
                                    break
                    break
        return
    # defender response to cbet
    resp = None
    for (q, v, a) in F[idx_resp + 1:]:
        if q == dfd:
            resp = v; break
    if resp is None:
        return
    for _b in stack_buckets(e):
        C[("fold_to_flop_cbet", pot_type, _b, dfd_pos, "fold" if resp == "folds" else ("raise" if resp == "raise" else "call"))] += 1
    if resp != "call":
        return
    T = street_stats(h["streets"]["turn"])
    if not T:
        return
    barrel = None; tidx = None
    for i, (p, verb, ai) in enumerate(T):
        if p == pfa:
            if not any(v in ("bet", "raise") for (q, v, a) in T[:i]):
                barrel = verb in ("bet", "raise")
            tidx = i
            break
    if barrel is None:
        return
    for _b in stack_buckets(e):
        C[("turn_barrel", pot_type, _b, pfa_pos, "barrel" if barrel else "check")] += 1
    if not barrel:
        return
    tresp = None
    for (q, v, a) in T[tidx + 1:]:
        if q == dfd:
            tresp = v; break
    if tresp is None:
        return
    for _b in stack_buckets(e):
        C[("fold_to_turn_barrel", pot_type, _b, dfd_pos, "fold" if tresp == "folds" else ("raise" if tresp == "raise" else "call"))] += 1
    if tresp != "call":
        return
    R = street_stats(h["streets"]["river"])
    if not R:
        return
    triple = None; ridx = None
    for i, (p, verb, ai) in enumerate(R):
        if p == pfa:
            if not any(v in ("bet", "raise") for (q, v, a) in R[:i]):
                triple = verb in ("bet", "raise")
            ridx = i
            break
    if triple is None:
        return
    for _b in stack_buckets(e):
        C[("river_triple_barrel", pot_type, _b, pfa_pos, "bet" if triple else "check")] += 1
    if not triple:
        return
    for (q, v, a) in R[ridx + 1:]:
        if q == dfd:
            for _b in stack_buckets(e):
                C[("fold_to_river_triple_barrel", pot_type, _b, dfd_pos, "fold" if v == "folds" else ("raise" if v == "raise" else "call"))] += 1
            break

# ---------------------------------------------------------------- file worker
def room_of(zipname):
    for k, r in ROOM_KEYS:
        if k in zipname: return r
    raise ValueError(zipname)

def buyin_of(fname):
    base = fname.split("/")[-1]
    m = re.search(r"BI[^\d_]*([\d.]+)", base)
    if not m:
        m = re.search(r"Coin__[^\d]*([\d.]+)", base)
    return float(m.group(1)) if m else None

def tier_of(b):
    if b is None: return "unknown"
    return "micro_low" if b <= 11 else "mid"

def process_file(args):
    zpath, fname = args
    room = room_of(os.path.basename(zpath))
    buyin = buyin_of(fname)
    tier = tier_of(buyin)
    with zipfile.ZipFile(zpath) as zf:
        text = zf.read(fname).decode("utf-8", "replace")
    meta = collections.Counter()
    counters = collections.defaultdict(collections.Counter)
    tournaments = set()
    if fname.endswith(".xml"):
        hands = parse_ipoker_file(text)
    else:
        lines = text.splitlines()
        chunks = []; cur = None
        for line in lines:
            if re.match(r"^(PokerStars Hand|CoinPoker Hand|Game Hand) #", line):
                if cur is not None: chunks.append(cur)
                cur = [line]
            elif cur is not None:
                cur.append(line)
        if cur is not None: chunks.append(cur)
        hands = [parse_text_hand(c, room) for c in chunks]
    meta["hands_seen"] = len(hands)
    for h in hands:
        if h.get("tournament"): tournaments.add(h["tournament"])
        for scope in ("overall", "room:" + room, "tier:" + tier, "room_tier:%s|%s" % (room, tier)):
            pass
        before = meta["hands_ok"]
        C = collections.Counter()
        try:
            analyze(h, room, tier, C, meta)
        except Exception as ex:
            meta["exception_" + type(ex).__name__] += 1
            continue
        if C:
            for scope in ("overall", "room:" + room, "tier:" + tier, "room_tier:%s|%s" % (room, tier)):
                counters[scope].update(C)
    return room, fname, buyin, tier, len(tournaments), meta, dict(counters)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=RAW)
    ap.add_argument("--out", default=OUT)
    ap.add_argument("--procs", type=int, default=os.cpu_count())
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    jobs = []
    for z in sorted(glob.glob(os.path.join(a.raw, "*.zip"))):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if n.endswith(("/",)): continue
                jobs.append((z, n))
    if a.limit: jobs = jobs[:a.limit]
    results = []
    with Pool(a.procs) as pool:
        for r in pool.imap_unordered(process_file, jobs):
            results.append(r)
    import pickle
    with open(a.out + ".raw.pkl", "wb") as f:
        pickle.dump(results, f)
    print("files", len(results))

if __name__ == "__main__":
    main()
