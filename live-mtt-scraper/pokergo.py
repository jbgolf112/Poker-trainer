"""PokerGO overlay reader: fixed player pods, a graphic board above the pot, and a seat ticker.

The ticker lists every seated player clockwise with stack and SB / BB / D badges, so seats,
positions and blinds come from it instead of being inferred.
"""
import re
import cv2
import numpy as np
from slots import LAYOUTS

L = LAYOUTS["pokergo"]
TICKER_X0, TICKER_PITCH = 220, 201.5
NAME_Y, STACK_Y = (97, 128), (129, 161)
POSITIONS = {
    2: ["SB", "BB"],
    3: ["BTN", "SB", "BB"],
    4: ["BTN", "SB", "BB", "CO"],
    5: ["BTN", "SB", "BB", "HJ", "CO"],
    6: ["BTN", "SB", "BB", "LJ", "HJ", "CO"],
    7: ["BTN", "SB", "BB", "UTG", "LJ", "HJ", "CO"],
    8: ["BTN", "SB", "BB", "UTG", "UTG+1", "LJ", "HJ", "CO"],
    9: ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO"],
}


class LineReader:
    """Recognition-only OCR on known single-line boxes, reused while the pixels hold still."""

    def __init__(self):
        from rapidocr_onnxruntime import RapidOCR
        self.ocr = RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1)
        self.memo = {}
        self.calls = self.hits = 0

    def __call__(self, key, im, box):
        x0, y0, x1, y1 = box
        c = im[y0:y1, x0:x1]
        if c.size == 0:
            return ""
        small = cv2.resize(cv2.cvtColor(c, cv2.COLOR_BGR2GRAY), (max(8, (x1 - x0) // 2), max(8, (y1 - y0) // 2)),
                           interpolation=cv2.INTER_AREA).astype(np.int16)
        for prev, txt in self.memo.get(key, []):
            d = np.abs(prev - small)
            if prev.shape == small.shape and d.mean() < 2.5 and np.percentile(d, 99) < 40:
                self.hits += 1
                return txt
        self.calls += 1
        res, _ = self.ocr(cv2.resize(c, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC), use_det=False, use_cls=False)
        txt = res[0][0].strip() if res and res[0][1] > 0.5 else ""
        self.memo[key] = ([(small, txt)] + self.memo.get(key, []))[:6]
        return txt


def _badge(im, x0):
    """Badges are 28 px discs on the left edge of a cell; the exact x differs between events."""
    hsv = cv2.cvtColor(im[114:145, x0 - 18:x0 + 26], cv2.COLOR_BGR2HSV)
    h, s, v = [hsv[..., i] for i in range(3)]
    masks = {"SB": (h > 15) & (h < 32) & (s > 150) & (v > 150),
             "BB": (h > 78) & (h < 98) & (s > 110) & (v > 80),
             "BTN": (s < 45) & (v > 200)}
    best = (0.0, None)
    for lab, m in masks.items():
        c = cv2.boxFilter(m.astype(np.float32), -1, (22, 22))[12:20, 11:33].max()
        if c > (0.47 if lab == "BTN" else 0.34) and c > best[0]:
            best = (float(c), lab)
    return best[1]


def _cell(im, x0):
    """True when a ticker cell is drawn: its stack plate is near black behind white digits."""
    g = cv2.cvtColor(im[132:158, x0 + 14:x0 + 190], cv2.COLOR_BGR2GRAY)
    return np.median(g) < 55 and (g > 180).mean() > 0.04


def _chips(txt):
    """Chip count, only when the thousands groups are intact: '1,250,00O' must not become 125000."""
    m = re.fullmatch(r"(\d{1,3}(?:[.,]\d{3})+|\d{3})(?:\s+\S)?", txt.strip())
    return int(re.sub(r"\D", "", m.group(1))) if m else None


def read_ticker(im, rd):
    seats = []
    for i in range(8):
        x0 = int(round(TICKER_X0 + i * TICKER_PITCH))
        if not _cell(im, x0):
            break
        stack = _chips(rd(("tstack", i), im, (x0 + 24, STACK_Y[0], x0 + 190, STACK_Y[1])))
        name = rd(("tname", i), im, (x0 + 22, NAME_Y[0], x0 + 192, NAME_Y[1]))
        named = len(re.sub(r"[^A-Za-z]", "", name)) >= 2
        if stack is None or not named:
            if stack is not None or named:
                return []  # a drawn seat that did not read: a short table would shift every position
            break
        seats.append({"name": name, "stack": stack, "badge": _badge(im, x0)})
    if seats and seats[0]["badge"] in [s["badge"] for s in seats[1:]]:
        seats[0]["badge"] = None  # the white sponsor logo beside seat 1 can pass for a dealer button
    return assign_positions(seats)


def assign_positions(seats):
    n = len(seats)
    idx = {s["badge"]: i for i, s in enumerate(seats) if s["badge"]}
    if n not in POSITIONS:
        return []
    if n > 2 and "BTN" in idx and "BB" in idx and (idx["BTN"] + 1) % n == idx["BB"]:
        order = ["BTN", "BB"] + POSITIONS[n + 1][3:] if n + 1 in POSITIONS else []
        if not order:
            return []
        return [{"name": s["name"], "stack": s["stack"], "pos": order[(i - idx["BTN"]) % n]} for i, s in enumerate(seats)]
    if n == 2:
        b = idx.get("BB")
        if b is None and ("SB" in idx or "BTN" in idx):
            b = 1 - idx.get("SB", idx.get("BTN"))
        if b is None:
            return []
        start = 1 - b
    elif "BTN" in idx:
        start = idx["BTN"]
    elif "SB" in idx:
        start = idx["SB"] - 1
    elif "BB" in idx:
        start = idx["BB"] - 2
    else:
        return []
    order = POSITIONS[n]
    for k in range(n):
        seats[(start + k) % n]["pos"] = order[k]
    if any(s["badge"] and s["badge"] != s["pos"] and n > 2 for s in seats):
        return []
    return [{"name": s["name"], "stack": s["stack"], "pos": s["pos"]} for s in seats]


def read_card(im, box, cards):
    from glyphs import level_card
    x, y, w, h = box
    c = level_card(im[y:y + h, x:x + w])
    r = cards.read(c) if c is not None else None
    return r["card"] if r and r["rank_dist"] < 30 and r["suit_dist"] < 30 else None


def _amt(tok):
    m = re.fullmatch(r"([\d.,]+)([KM]?)", tok)
    if not m:
        return None
    body, suf = m.groups()
    try:
        if suf:
            return int(round(float(body.replace(",", ".")) * {"K": 1e3, "M": 1e6}[suf]))
        return int(re.sub(r"[.,]", "", body))
    except ValueError:
        return None


def blinds_text(raw):
    """'30K / 60K - 60K (BBA)' -> 'BLINDS 30000/60000 BBA'; None unless the level is plausible."""
    m = re.match(r"\D*?([\d.,]+[KM]?)/([\d.,]+[KM]?)", raw.upper().replace(" ", ""))
    if not m:
        return None
    sb, bb = _amt(m.group(1)), _amt(m.group(2))
    if not sb or not bb or not 1.2 <= bb / sb <= 3.1:
        return None
    return f"BLINDS {sb}/{bb} BBA"


def _plate(im, y):
    """Dark name plate drawn under every live pod, including pods whose cards are not read yet."""
    p = cv2.cvtColor(im[y + 56:y + 92, 173:180], cv2.COLOR_BGR2GRAY)
    q = cv2.cvtColor(im[y + 98:y + 134, 173:179], cv2.COLOR_BGR2GRAY)
    return p.mean() < 95 and q.mean() < 70 and p.std() < 40


def _to_act(im, y):
    """The player to act has a yellow-green outline around the name plate."""
    p = cv2.cvtColor(np.vstack([im[y + 49:y + 57, 190:390], im[y + 91:y + 99, 190:390]]), cv2.COLOR_BGR2HSV)
    return bool(((p[..., 0] > 24) & (p[..., 0] < 40) & (p[..., 1] > 120) & (p[..., 2] > 140)).any(axis=0).mean() > 0.6)


def read_frame(im, cards, rd):
    pods = []
    for i, pod in enumerate(L["pods"]):
        cs = [read_card(im, b, cards) for b in pod["cards"]]
        text = []
        shown = all(cs)
        if shown or _plate(im, pod["cards"][0][1]):
            y = pod["cards"][0][1]
            text = [rd(("name", i), im, (178, y + 53, 402, y + 94)),
                    rd(("act", i), im, (176, y + 97, 405, y + 136)),
                    rd(("stack", i), im, (80, y + 97, 171, y + 136))]
        pods.append({"cards": cs, "text": text, "to_act": bool(text) and _to_act(im, pod["cards"][0][1])})
    board = [read_card(im, b, cards) for b in L["board"]]
    if not (any(board) or any(any(p["cards"]) for p in pods)):
        return {"pods": pods, "board": board, "info": [], "table": []}
    blinds = rd(("blinds",), im, (343, 60, 552, 92))
    level = blinds_text(blinds)
    return {"pods": pods, "board": board,
            "info": [level] if level else [],
            "pot": _chips(rd(("pot",), im, (1570, 876, 1832, 917))),
            "table": read_ticker(im, rd)}


# ---------------------------------------------------------------- hands
def _key(n):
    return re.sub(r"[^A-Z]", "", (n or "").upper())


def _sig(table):
    return (tuple(s["pos"] for s in table), tuple(s["stack"] for s in table))


def _same(a, b):
    if len(a[1]) != len(b[1]) or a[0] != b[0]:
        return False
    return sum(x != y for x, y in zip(a[1], b[1])) <= 1


def _cards(rows):
    return {tuple(p["cards"]) for r in rows for p in r["pods"] if all(p["cards"])}


def _players(rows):
    """Seated players, by the start of each name because endings are misread more often."""
    t = next(r["table"] for r in rows if r.get("table"))
    return [_key(s["name"])[:3] for s in t]


def _partial(table, full):
    names = [_key(s["name"]) for s in table]
    return len(table) < len(full) and names == [_key(s["name"]) for s in full][:len(names)]


def _segments(rows):
    """One segment per hand: the ticker keeps starting stacks and badges fixed during a hand."""
    tabled, full = [], []
    for k, r in enumerate(rows):
        t = r.get("table")
        if not t:
            continue
        ahead = [x["table"] for x in rows[k + 1:k + 6] if x.get("table")]
        if (full and _partial(t, full) and any(len(x) == len(full) for x in ahead)) or \
                (not full and any(_partial(t, x) for x in ahead)):
            continue
        full = t
        tabled.append((k, _sig(t)))
    starts, cur = [], None
    for k, (i, s) in enumerate(tabled):
        if cur is not None and _same(cur, s):
            continue
        if k + 1 < len(tabled) and not _same(s, tabled[k + 1][1]):
            continue  # one-frame misread
        starts.append(i)
        cur = s
    segs = [rows[a:b] for a, b in zip(starts, starts[1:] + [len(rows)])]
    out = []
    for g in segs:
        s = _sig(next(r["table"] for r in g if r.get("table")))
        at = next((k for k in range(len(out) - 1, -1, -1) if _same(out[k][0], s)), None)
        if at is None:
            out.append((s, g))
            continue
        old = out[at][1]
        shared = any(_cards(g) & _cards(o[1]) for o in out if _same(o[0], s))
        # Heads-up stacks often return to an earlier value two hands later. Another hand at the
        # same table in between means the earlier one is over.
        moved_on = any(_players(o[1]) == _players(g) for o in out[at + 1:])
        if (shared or not moved_on) and g[0]["t"] - old[-1]["t"] < 120:
            old.extend(g)
        elif _cards(g) and not shared:
            out.append((s, g))  # same stacks again but new cards: a new hand, not a replay
    segs = [g for _, g in out]
    # The ticker moves to the next hand a moment before the old pods clear.
    for a, b in zip(segs, segs[1:]):
        old = {(_key(p["text"][0]), tuple(p["cards"])) for r in a for p in r["pods"] if p["text"] and all(p["cards"])}
        while b:
            now = [(_key(p["text"][0]), tuple(p["cards"])) for p in b[0]["pods"] if p["text"] and all(p["cards"])]
            if not any(x in old for x in now):
                break
            a.append(b.pop(0))
    return [g for g in segs if any(r.get("table") for r in g)]


def _match(name, seats):
    from hands import _lev
    k = _key(name)
    if len(k) < 2:
        return None
    ks = [_key(s["name"]) for s in seats]
    d = sorted((_lev(k, x), i) for i, x in enumerate(ks))
    tied = len(d) > 1 and d[1][0] == d[0][0]
    if d[0][0] <= 1 and len(k) >= 4 and not tied:
        return d[0][1]
    clipped = [i for i, x in enumerate(ks) if len(x) >= 5 and x in k]
    if len(clipped) == 1:
        return clipped[0]
    if d[0][0] > max(1, len(k) // 4) or tied:
        return None
    return d[0][1]


def _maj(v):
    from collections import Counter
    v = [x for x in v if x]
    return Counter(v).most_common(1)[0][0] if v else None


def _seat_ring(rows):
    from collections import Counter
    tabs = [r["table"] for r in rows if r.get("table")]
    n = Counter(len(t) for t in tabs).most_common(1)[0][0]
    tabs = [t for t in tabs if len(t) == n]
    seats = [{"name": _maj(t[i]["name"] for t in tabs), "stack": _maj(t[i]["stack"] for t in tabs),
              "pos": _maj(t[i]["pos"] for t in tabs)} for i in range(n)]
    used = Counter()
    for s in seats:
        used[_key(s["name"])] += 1
        if used[_key(s["name"])] > 1:
            s["name"] += " " + "ABCDEFGHI"[used[_key(s["name"])]]
    return seats


def _settled_pots(rows):
    """Pot per frame, kept only when a neighbouring frame agrees, so a one-frame misread cannot stick."""
    reads = [(i, r["pot"]) for i, r in enumerate(rows) if r.get("pot")]
    out = [None] * len(rows)
    for k, (i, v) in enumerate(reads):
        if (k and reads[k - 1][1] == v) or (k + 1 < len(reads) and reads[k + 1][1] == v):
            out[i] = v
    return out


def _unify_names(hands):
    """One spelling per player across the video: merge clipped and one-letter OCR variants."""
    from collections import Counter
    from hands import _lev
    seen = Counter(p["name"].upper() for h in hands for p in h["players"])
    together = {frozenset((a["name"].upper(), b["name"].upper())) for h in hands
                for a in h["players"] for b in h["players"] if a is not b}
    groups = []  # [spelling to use, all spellings]
    for name, _ in seen.most_common():
        k = _key(name)
        for g in groups:
            c = _key(g[0])
            if min(len(k), len(c)) < 5 or any(frozenset((name, o)) in together for o in g[1]):
                continue
            if _lev(k, c) <= 1 or k in c or c in k:
                if c in k and len(k) >= len(c) + 2:
                    g[0] = name  # the longer form is the unclipped one
                g[1].append(name)
                break
        else:
            groups.append([name, [name]])
    alias = {n: g[0] for g in groups for n in g[1]}
    for h in hands:
        for p in h["players"]:
            p["name"] = alias[p["name"].upper()]


def _cut_off(old, new):
    """True when old is new with its tail missing: 150 for 150000, 1000000 for 1050000."""
    if not old or not new or new <= old:
        return False
    a, b = str(int(old)).rstrip("0"), str(int(new)).rstrip("0")
    return b.startswith(a) and (new / old >= 9 or len(b) > len(a))


def _collect(rows, seats, pot_lag=0):
    from hands import action_of
    n = len(seats)
    votes = [([], []) for _ in range(n)]
    pod_names = [[] for _ in range(n)]
    vis = [[] for _ in range(n)]
    board_votes = [[] for _ in range(5)]
    acts, last, bn = [], [None] * n, 0
    pot, actor, before, since, last_lit = None, None, None, 0, None
    for r, now in zip(rows, _settled_pots(rows)):
        b = 0
        while b < 5 and r["board"][b]:
            b += 1
        for i, c in enumerate(r["board"]):
            if c:
                board_votes[i].append(c)
        new_street = b >= 3 and b > bn
        if new_street:
            bn = b
            pot, actor = now or pot, None
            before = last_lit = None
        if now and pot and now < pot:
            now = None  # digits still fading in, or chips already pushed to the winner
        if now and pot and now > pot:
            acts.append({"t": r["t"] - 0.01, "seat": actor, "action": "pot", "amount": now - pot, "board_n": bn})
            if pot_lag and before is not None and r["t"] - since <= pot_lag:
                acts[-1]["seat"] = before  # the next player lights up before the pot catches up
            elif pot_lag and actor is None and last_lit != next(
                    (e["seat"] for e in reversed(acts[:-1]) if e["board_n"] == bn and
                     e["action"] in ("bets", "raises", "all-in")), None):
                acts[-1]["seat"] = last_lit  # a call that ends the hand turns straight into the result
        if now:
            pot = now
            actor = None
        lit = [p for p in r["pods"] if p.get("to_act") and p["text"] and p["text"][0]]
        if len(lit) > 1:
            lit = [p for p in lit if not p["text"][1]]
        if len(lit) == 1:
            now_lit = _match(lit[0]["text"][0], seats)
            if now_lit != last_lit:
                before, since, last_lit = last_lit, r["t"], now_lit
            actor = now_lit
        for p in r["pods"]:
            if not p["text"]:
                continue
            i = _match(p["text"][0], seats)
            if i is None:
                continue
            vis[i].append((r["t"], bn))
            pod_names[i].append(p["text"][0].upper())
            if all(p["cards"]):
                votes[i][0].append(p["cards"][0])
                votes[i][1].append(p["cards"][1])
            a, amt, _ = action_of([re.sub(r"^\d\s*-?\s*BET", "RAISE", x.upper()) for x in p["text"][1:2] if x])
            if a is None:
                if not new_street:
                    last[i] = None
                continue
            if amt and amt > 1.02 * seats[i]["stack"]:
                amt = None
            cur = (a, amt, bn)
            old = last[i]
            prev = next((e for e in reversed(acts) if e["seat"] == i and e["action"] != "pot"), None)
            if prev and prev["action"] == a and prev["board_n"] == bn and _cut_off(prev["amount"], amt) and r["t"] - prev["t"] <= 4 \
                    and not any(e["t"] >= prev["t"] and e["seat"] != i and e["amount"] and e["action"] != "pot" for e in acts):
                prev["amount"] = amt  # the first read caught the label while it was fading in
                last[i] = cur
                continue
            if old and old[0] == a and (new_street or old[2] == bn):
                grew = a in ("raises", "calls") and amt and old[1] and amt > 1.3 * old[1] and not new_street
                if not grew:
                    if amt and not old[1] and acts:
                        for e in reversed(acts):
                            if e["seat"] == i and e["action"] != "pot":
                                e["amount"] = e["amount"] or amt
                                break
                        last[i] = (a, amt, old[2])
                    continue  # label still on screen, or left over from the previous street
            if prev and prev["board_n"] == bn and prev["action"] == a and (not amt or not prev["amount"] or amt <= 1.3 * prev["amount"]):
                last[i] = cur
                continue
            if prev and prev["action"] in ("all-in", "folds"):
                continue
            acts.append({"t": r["t"], "seat": i, "action": a, "amount": amt, "board_n": bn})
            last[i] = cur
    # Each labelled bet or call accounts for one pot jump. A jump left over is an action whose
    # own label was never sampled, such as a snap call.
    keep, used = [], set()
    for e in acts:
        if e["action"] != "pot":
            keep.append(e)
            continue
        near = [x for x in acts if x["action"] in ("bets", "raises", "calls", "all-in") and id(x) not in used
                and x["board_n"] == e["board_n"] and abs(x["t"] - e["t"]) <= 6]
        if near:
            x = min(near, key=lambda x: abs(x["t"] - e["t"]))
            used.add(id(x))
            if x["seat"] == e["seat"] and x["action"] in ("bets", "raises") and not x["amount"]:
                x["pot_added"] = e["amount"]
        elif e["seat"] is not None:
            keep.append(e)
    for s, v in zip(seats, pod_names):
        # Long names are clipped by the ticker badge but complete on the pod.
        full = _maj(v)
        if full and v.count(full) >= 2 and not re.search(r" [A-I]$", s["name"]) and \
                _key(full) not in [_key(o["name"]) for o in seats if o is not s]:
            s["name"] = re.sub(r"\s+", " ", full).strip()
    return votes, vis, board_votes, keep


def _replay(seats, vis, acts, bb, sb, max_bn, antes):
    """Walk each street in seat order, filling folds / checks / calls the overlay skipped."""
    n = len(seats)
    pos = {s["pos"]: i for i, s in enumerate(seats)}
    live, allin = set(range(n)), set()
    end_t = max((t for v in vis for t, _ in v), default=0)
    out = []
    behind = [float(s["stack"] - antes[s["pos"]]) for s in seats]
    allin.update(i for i, b in enumerate(behind) if b <= 0)
    if len(live) < 2:
        return out
    for bn in [0] + [b for b in (3, 4, 5) if b <= max_bn]:
        put = [0.0] * n
        facing = 0.0
        if bn == 0:
            facing = bb
            put[pos["BB"]] = bb
            if "SB" in pos:
                put[pos["SB"]] = sb
            ptr = (pos["BB"] + 1) % n
        else:
            ptr = (pos["BB"] + (1 if n == 2 else 0)) % n if "SB" not in pos else pos["SB"]
            if n == 2:
                ptr = pos["BB"]
        need = {i for i in live if i not in allin}
        ev = sorted((e for e in acts if e["board_n"] == bn), key=lambda e: e["t"])

        def later(i, t):
            return any(b > bn or (b == bn and tt > t) for tt, b in vis[i])

        def fill(i, t):
            """Seat i was passed over: decide what it must have done, or None if unknown."""
            nonlocal facing
            owes = facing > put[i] + 0.5
            on_later_street = any(b > bn for _, b in vis[i])
            gone = not later(i, t)
            if on_later_street:
                a = "calls" if owes else "checks"
            elif owes and gone:
                a = "folds"
            elif not owes and (later(i, t) or max_bn > bn):
                a = "checks"
            else:
                return
            amt = None
            if a == "calls":
                amt = min(facing - put[i], behind[i] - put[i])
                put[i] += amt
            if a == "folds":
                live.discard(i)
            need.discard(i)
            out.append({"t": t, "seat": i, "action": a, "amount": amt, "board_n": bn, "inferred": True})

        while ev:
            t0 = ev[0]["t"]
            same = [e for e in ev if e["t"] == t0]
            e = min(same, key=lambda e: (e["seat"] - ptr) % n)
            ev.remove(e)
            i = e["seat"]
            if i not in live or i in allin:
                continue
            j = ptr
            while j != i:
                if j in need and j in live and len(live) > 1:
                    fill(j, e["t"])
                j = (j + 1) % n
            a, amt, ai = e["action"], e["amount"], False
            if a in ("bets", "raises") and not amt and e.get("pot_added"):
                amt = put[i] + e["pot_added"]
            if a == "pot":
                amt = put[i] + amt
                a = "calls" if amt <= facing * 1.02 else "raises"
            if a == "folds":
                if len(live) == 1 or facing <= put[i] + 0.5:
                    continue
                live.discard(i)
            elif a == "checks":
                if facing > put[i] + 0.5:
                    continue
            else:
                if a == "all-in":
                    total, ai = min(amt or behind[i], behind[i]), True
                    a = "calls" if total <= facing * 1.02 else ("raises" if facing else "bets")
                elif a == "calls":
                    if facing <= put[i] + 0.5:
                        if not amt:
                            continue
                        total = max(amt, put[i])
                    elif amt and amt > facing * 1.05:
                        total = put[i] + amt
                    else:
                        total = facing
                else:
                    if not amt:
                        e["incomplete"] = True
                        continue
                    total = amt
                    a = "raises" if facing else "bets"
                    if total <= facing * 1.02:
                        continue
                total = min(total, behind[i])
                ai = ai or total >= behind[i] * 0.995
                amt = total - put[i] if a == "calls" else total
                if a == "calls" and amt <= 0:
                    continue
                put[i] = total
                if total > facing + 0.5:
                    if a != "calls":
                        need = {k for k in live if k not in allin}
                    facing = total
            need.discard(i)
            if ai:
                allin.add(i)
            out.append({"t": e["t"], "seat": i, "action": a, "amount": amt, "board_n": bn, "allin": ai})
            ptr = (i + 1) % n
        t_end = max([o["t"] for o in out if o["board_n"] == bn] + [0])
        for k in range(n):
            j = (ptr + k) % n
            if j in need and j in live and len(live) > 1:
                done = len(out)
                fill(j, t_end)
                if len(out) == done:
                    break  # unknown decision, so nothing behind it can be inferred
        for i in range(n):
            behind[i] -= put[i]
        if len(live) < 2:
            break
    for k, o in enumerate(out):
        o["t"] = round(o["t"] + k * 1e-3, 4)
    return out


def _pot_agrees(rows, seats, order, dead, antes, sb, bb):
    """Compare recorded chips with the largest pot shown, to catch actions that were off screen."""
    start = min((o["t"] for o in order if not o.get("inferred")), default=0) - 1
    # Before the first action the previous hand's pot can still be on screen.
    shown = max((p for r, p in zip(rows, _settled_pots(rows)) if p and r["t"] >= start), default=0)
    if not shown:
        return True
    put, last = {}, 0
    for i, s in enumerate(seats):
        put[i, 0] = {"SB": sb, "BB": bb}.get(s["pos"], 0)
    for o in order:
        k = (o["seat"], o["board_n"])
        if o["amount"]:
            new = put.get(k, 0) + o["amount"] if o["action"] == "calls" else o["amount"]
            last, put[k] = new - put.get(k, 0), new
    total = sum(put.values()) + sum(antes.values()) + dead
    sums = [total, total - last]  # the final bet may have been on screen too briefly for its pot to settle
    if any(o.get("allin") and o["action"] == "calls" for o in order):
        # Chips an all-in caller could not match go back to the bettor and leave the shown pot.
        street = max(b for _, b in put)
        top = sorted((v for (_, b), v in put.items() if b == street), reverse=True)
        sums.append(total - (top[0] - top[1] if len(top) > 1 else 0))
    return min(abs(x - shown) for x in sums) <= max(0.01 * shown, 0.25 * bb)


def build_hands(rows, meta, segments=None, dead_sb=False, pot_lag=0):
    from collections import Counter
    from hands import parse_blinds
    hands, unread = [], 0
    for g in _segments(rows) if segments is None else segments:
        seats = _seat_ring(g)
        by = {s["pos"]: s for s in seats}
        levels = [parse_blinds(r["info"]) for r in g if r.get("info")]
        levels = Counter((b["sb"], b["bb"]) for b in levels if b and b["sb"] < b["bb"])
        if not levels or "BB" not in by:
            continue
        sb, bb = levels.most_common(1)[0][0]
        votes, vis, bv, acts = _collect(g, seats, pot_lag)
        modes = Counter(r["ante_each"] for r in g if r.get("ante_each") is not None)
        each = modes.most_common(1)[0][0] if modes else 0
        shown = Counter(r["bb_ante"] for r in g if r.get("bb_ante") is not None)
        # A clipped read of the level loses the ante, so one that was read twice beats any number of 0s.
        bb_ante = max(shown, key=lambda a: (a > 0 and shown[a] > 1, shown[a])) if shown else bb
        antes = {s["pos"]: min(each or (bb_ante if s["pos"] == "BB" else 0), s["stack"]) for s in seats}
        if not any(b == 0 for v in vis for _, b in v):
            continue  # joined after the flop: the preflop action was never on screen
        board = []
        for v in bv:
            c = _maj(v)
            if c is None:
                break
            board.append(c)
        if len(board) < 3:
            board = []
        max_bn = len(board)
        order = _replay(seats, vis, acts, bb, sb, max_bn, antes)
        if not order or any(a.get("incomplete") for a in acts):
            unread += bool(order)
            continue
        if not _pot_agrees(g, seats, order, sb if dead_sb and "SB" not in by else 0, antes, sb, bb):
            unread += 1
            continue
        used = Counter(board)
        players = []
        for i, s in enumerate(seats):
            hole = [_maj(votes[i][0]), _maj(votes[i][1])]
            players.append({"hole_cards": hole if all(hole) else [], "name": s["name"], "position": s["pos"],
                            "frames_seen": len(vis[i]), "stack": s["stack"],
                            "actions": [{k: v for k, v in o.items() if k != "seat"} for o in order if o["seat"] == i]})
            used.update(players[-1]["hole_cards"])
        dup = [c for c, k in used.items() if k > 1]
        flop_t = next((r["t"] for r in g if all(r["board"][:3])), None)
        seen_t = [t for v in vis for t, _ in v]
        hands.append({"hand_id": "", "video_id": meta["video_id"], "title": meta["title"], "style": meta["style"],
                      "tier": meta["tier"], "game": "NLH", "format": "MTT", "start_s": min(seen_t), "end_s": max(seen_t),
                      "blinds": {"sb": sb, "bb": bb, "ante": each or bb_ante, "raw": f"{sb}/{bb} BBA" if not each else f"{sb}/{bb} ante {each}",
                                 **({"ante_each": True} if each else {})}, "players": players,
                      "board": board, "duplicate_cards": dup, "n_frames": len(g), "flop_t": flop_t})
    kept = [h for h in hands if not h["duplicate_cards"]]
    _unify_names(kept)
    for i, h in enumerate(kept, 1):
        h["hand_id"] = f"{meta['video_id']}-{i:04d}"
    return kept, len(hands) - len(kept) + unread


def seat_order(h):
    """Clockwise order ending at the BB, with the real button / SB / BB from the ticker."""
    ps = [dict(p, _name=p["name"]) for p in h["players"]]
    at = {p["position"]: i for i, p in enumerate(ps)}
    ps = ps[at["BB"] + 1:] + ps[:at["BB"] + 1]
    by = {p["position"]: p for p in ps}
    if len(ps) == 2:
        return ps, by["SB"], by["SB"], by["BB"], []
    return ps, by.get("BTN"), by.get("SB"), by["BB"], [] if "SB" in by else ["dead_small_blind"]
