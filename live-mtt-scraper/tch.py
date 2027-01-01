"""TCH Live overlay reader. A chip-count panel before each hand lists every seat number, name and
exact stack; the pods carry position labels and the pot bar carries the hand number. Together they
give the same seat ring that the PokerGO ticker gives, so the hand logic in pokergo.py is reused."""
import os
import re
from collections import Counter, defaultdict
import cv2
import numpy as np
from champions import Reader, _name
from glyphs import ink_mask, level_card, norm
from pokergo import POSITIONS, _chips, _key, _maj, _match, _settled_pots, build_hands as _build
from reader import CardReader

POD_X, POD_W, POD_SHIFT = 32, 410, 30
POD_Y = [953, 823, 693, 563, 433, 303]  # top of the cards, bottom row first
HOLE = [(208, 0, 61, 51), (272, 0, 61, 51)]
BOARD = [(1558 + round(62.7 * i), 894, 59, 50) for i in range(5)]
LABELS = {"L": "LJ", "BTN": "BTN", "SB": "SB", "BB": "BB", "CO": "CO", "HJ": "HJ", "LJ": "LJ", "UTG": "UTG",
          "UTG1": "UTG+1", "UTG2": "UTG+2", "BTN/SB": "BTN", "D": "BTN", "UTGI": "UTG+1"}


def _bar(im, y0, y1, x0, x1, pad=0):
    """Share of columns x0..x1 that carry one flat, saturated bar colour, whatever the event's theme
    is, and the largest share of matching columns just outside it."""
    strip = im[y0:y1, max(0, x0 - pad):x1 + pad].astype(np.int16)
    lead = x0 - max(0, x0 - pad)
    core = strip[:, lead:lead + x1 - x0]
    c = np.median(core.reshape(-1, 3), axis=0)
    if c.max() < 55 or c.max() - c.min() < 0.5 * c.max():
        return 0.0, 1.0
    near = (np.abs(strip - c).max(axis=2) < 40).mean(axis=0) > 0.5
    edge = max((near[:lead - 5].mean() if lead > 5 else 0), near[lead + x1 - x0 + 5:].mean()) if pad else 0.0
    return float(near[lead:lead + x1 - x0].mean()), float(edge)


def _pod_x(im, y):
    """Left edge of the pod in this row, or None while it is absent, sliding or fading."""
    for x in (POD_X, POD_X + POD_SHIFT):
        if np.median(im[y + 1:y + 5, x + 8:x + 200].max(axis=2)) > 85:
            continue  # the name plate above the bar is near black
        a, out_a = _bar(im, y + 60, y + 64, x + 6, x + POD_W - 6, 22)
        b, out_b = _bar(im, y + 99, y + 103, x + 6, x + POD_W - 6, 22)
        if min(a, b) > 0.93 and min(out_a, out_b) < 0.5:
            return x
    return None


def split_card(c):
    """Rank and suit masks, cut at the emptiest column: hearts start left of where a '10' ends."""
    c = level_card(c)
    if c is None:
        return None
    m = ink_mask(c)
    m[:2, :] = m[-2:, :] = 0
    m[:, :1] = m[:, -1:] = 0
    if not 0.08 < m.mean() < 0.6 or (cv2.cvtColor(c, cv2.COLOR_BGR2GRAY) > 190).mean() < 0.4:
        return None
    w = m.shape[1]
    lo, hi = int(0.42 * w), int(0.62 * w)
    ink = m[:, lo:hi].sum(axis=0)
    gap = np.flatnonzero(ink == ink.min())
    x = lo + int(gap[len(gap) // 2])
    parts = []
    for part in (m[:, :x], m[:, x:]):
        n, lab, st, _ = cv2.connectedComponentsWithStats(part)
        # A tall sliver is the card's own edge, seen when the pod sits a pixel or two off.
        keep = [i for i in range(1, n) if st[i][4] >= 0.02 * part.size
                and not (st[i][2] <= 4 and st[i][3] > 0.75 * part.shape[0])]
        if not keep:
            return None
        ys, xs = np.nonzero(np.isin(lab, keep))
        parts.append(np.isin(lab, keep).astype(np.uint8)[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    px = c[:, x:][m[:, x:] > 0].astype(float).mean(axis=0)
    return parts[0], parts[1], "r" if px[2] > px[1] + 40 else "b"


class Cards:
    def __init__(self):
        z = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "templates", "tch_live.npz"))
        self.ranks, self.suits = [[(k[1], z[k].astype(np.float32)) for k in z.files if k[0] == p] for p in "rs"]

    def read(self, im, x, y, w, h):
        s = split_card(im[y:y + h, x:x + w])
        if s is None:
            return None
        r, rd, r2 = CardReader._best(norm(s[0]), self.ranks)
        u, sd, _ = CardReader._best(norm(s[1]), [t for t in self.suits if (t[0] in "hd") == (s[2] == "r")])
        return r + u if rd < 20 and sd < 22 and r2 - rd > 3 else None


def action(txt):
    """Canonical action label, '' when there is nothing to record, None when it was cut or misread."""
    t = re.sub(r"\s", "", txt.upper())
    if not re.search(r"[A-Z]{2}", t) or t.startswith("WIN"):
        return ""
    if t in ("CHECK", "FOLD"):
        return t
    m = re.fullmatch(r"(RAISE|\d-?BET|BET|CALL|ALL-?IN|ALLN)(?:TO)?(\d.*)", t)
    n = _chips(m.group(2)) if m else None
    if not n:
        return None
    verb = {"B": "BET", "C": "CALL", "A": "ALL IN"}.get(m.group(1)[0], "RAISE TO")
    return f"{verb} {n:,}"


def level(txt):
    """(sb, bb, ante) from 'BLINDS 150,000 / 300,000 / 300,000'; ante is 0 when it is not shown."""
    m = re.fullmatch(r"\D*?([\d,.]+)/([\d,.]+)(?:/([\d,.]+))?", re.sub(r"\s", "", txt.upper()))
    if not m:
        return None
    sb, bb, ante = _chips(m.group(1)), _chips(m.group(2)), _chips(m.group(3)) if m.group(3) else 0
    if not sb or not bb or ante is None or not 1.2 <= bb / sb <= 3.1:
        return None
    return sb, bb, ante


def _hand_no(txt):
    m = re.search(r"HAND\D{0,2}(\d{1,3})$", re.sub(r"\s", "", txt.upper()))
    return int(m.group(1)) if m else None


def _dark_box(im, x0, x1, y):
    """Columns of the black HAND box inside a red bar."""
    p = im[y:y + 3, x0:x1]
    dark = ((p.max(axis=2) < 78) & (np.ptp(p, axis=2) < 25)).mean(axis=0) > 0.6
    xs = np.flatnonzero(dark)
    return (x0 + int(xs[0]), x0 + int(xs[-1])) if len(xs) > 60 and xs[-1] - xs[0] < 140 else None


def _stack(txt):
    """Panel stack: '8,470,000', or '8.47M' / '660K' on events that round it. '847M' has lost its point."""
    m = re.fullmatch(r"(\d{1,2}[.,]\d{1,2}|\d{1,2})M|(\d{1,3}(?:[.,]\d)?)K", txt.strip().upper().replace(" ", ""))
    if not m:
        return _chips(txt)
    return round(float((m.group(1) or m.group(2)).replace(",", ".")) * (1_000_000 if m.group(1) else 1_000))


def read_counts(im, rd):
    """The chip-count panel: (hand number, one [seat, name, stack] per cell) or None. Long names
    scroll inside their cell, so a single frame may show only part of one."""
    if _bar(im, 866, 872, 60, 300)[0] < 0.9:
        return None
    box = _dark_box(im, 190, 345, 884)
    no = _hand_no(rd(("cc_hand",), im, (box[0] + 4, 880, box[1] - 2, 914))) if box else None
    out = []
    for i in range(9):
        x = 30 + 206 * i
        if _bar(im, 1036, 1040, x + 8, x + 182)[0] < 0.8:
            out.append(None)  # past the last seat, or hidden behind a wipe
            continue
        m = re.match(r"\s*(\d{1,2})(?!\d)[\s.]*(.*)$", rd(("cc_name", i), im, (x + 4, 990, x + 188, 1028)))
        stack = _stack(rd.until(_stack, ("cc_stack", i), im, (x + 6, 1036, x + 184, 1070)))
        out.append([int(m.group(1)) if m else None, _name(m.group(2)) if m else "", stack])
    return no, out


def read_frame(im, cards, rd):
    pods = []
    for i, y in enumerate(POD_Y):
        x = _pod_x(im, y)
        if x is None:
            pods.append({"cards": [None, None], "text": [], "to_act": False})
            continue
        cs = [cards.read(im, x + dx, y + dy, w, h) for dx, dy, w, h in HOLE]
        text = [_name(rd(("name", i, x), im, (x + 6, y + 3, x + 205, y + 48))),
                action(rd.until(lambda t: action(t) is not None, ("act", i, x), im, (x + 6, y + 62, x + 221, y + 102))) or "",
                rd(("stack", i, x), im, (x + 222, y + 62, x + 326, y + 102)),
                re.sub(r"\s", "", rd(("pos", i, x), im, (x + 330, y + 62, x + 406, y + 102)).upper())]
        pods.append({"cards": cs, "text": text, "to_act": x > POD_X})
    board = [cards.read(im, x, y, w, h) for x, y, w, h in BOARD]
    out = {"pods": pods, "board": board, "info": [], "table": []}
    counts = read_counts(im, rd)
    if counts:
        out["hand"], out["counts"] = counts
    elif _bar(im, 948, 956, 1550, 1870)[0] > 0.9:
        box = _dark_box(im, 1740, 1884, 970)
        if box:
            out["hand"] = _hand_no(rd(("hand",), im, (box[0] + 4, 966, box[1] - 2, 1002)))
            out["pot"] = _chips(rd.until(_chips, ("pot",), im, (1541, 958, box[0], 1006)))
    if out.get("hand"):
        txt = rd.until(level, ("blinds",), im, (1440, 8, 1908, 44))
        lv = level(txt)
        if lv:
            out["info"] = [f"BLINDS {lv[0]}/{lv[1]} BBA"]
            out["bb_ante"] = lv[2]
    return out


# ---------------------------------------------------------------- hands
def _hand_segments(rows):
    """Rows of one hand share a hand number. A number that no neighbour repeats is a misread."""
    nos = [r.get("hand") for r in rows]
    seen = [(i, n) for i, n in enumerate(nos) if n]
    good = {i: n for k, (i, n) in enumerate(seen)
            if any(0 <= j < len(seen) and seen[j][1] == n for j in (k - 1, k + 1))}
    segs, cur, t_last = [], None, None
    for i, r in enumerate(rows):
        n = good.get(i)
        if n and (n != cur or r["t"] - t_last > 600):
            segs.append([])
            cur = n
        if n:
            t_last = r["t"]
        if segs and (n or any(p["text"] for p in r["pods"])):
            segs[-1].append(r)
    return [(next(r["hand"] for r in g if r.get("hand")), g) for g in segs]


def _counts(g):
    """Seats as the panel showed them, voted cell by cell: a wipe can hide cells and names scroll."""
    lists = [r["counts"] for r in g if r.get("counts")]
    seats = []
    for i in range(9):
        cells = [c[i] for c in lists if len(c) > i and c[i] and any(c[i])]
        stack = _maj(c[2] for c in cells)
        seat = _maj(c[0] for c in cells)
        if not stack or not seat:
            if len(cells) >= max(3, 0.2 * len(lists)) or \
                    sum(any(x and x[0] and x[2] for x in c[i + 1:]) for c in lists) >= max(3, 0.2 * len(lists)):
                return None  # a seat is there but did not read: a short table would shift every position
            break
        names = Counter(c[1] for c in cells if c[0] == seat and _key(c[1]))
        # The whole name is the longest one read; prefer it unless it was seen only once by chance.
        top = max(names, key=lambda n: (names[n] >= 2, len(_key(n)), names[n])) if names else ""
        seats.append({"seat": seat, "name": top or f"UNREAD {'ABCDEFGHI'[i]}", "stack": stack})
    if len(seats) < 2 or len({s["seat"] for s in seats}) < len(seats):
        return None
    return sorted(seats, key=lambda s: s["seat"])


def _steady_board(g):
    """Board cards never leave once dealt, so carry each one forward over frames where it did not read."""
    card, first = [], []
    for i in range(5):
        seen = [(k, r["board"][i]) for k, r in enumerate(g) if r["board"][i]]
        c = _maj(c for _, c in seen)
        if sum(x == c for _, x in seen) < 2:
            break
        card.append(c)
        # Dealt when any card first held for two reads: the operator may have corrected it later.
        first.append(next((a[0] for a, b in zip(seen, seen[1:]) if a[1] == b[1]),
                          next(k for k, x in seen if x == c)))
    if len(card) < 3:
        card = []
    for i, c in enumerate(card):
        start = min(first[:3]) if i < 3 else min(first[i:])
        for r in g[start:]:
            r["board"][i] = c
    for r in g:
        for i in range(len(card), 5):
            r["board"][i] = None


def _drop_stale_labels(g):
    """An action label can stay up after the next card is dealt, mostly once players are all in."""
    bn, held = 0, {}
    for r in g:
        b = next((i for i, c in enumerate(r["board"]) if not c), 5)
        bn = max(bn, b if b >= 3 else 0)
        for p in r["pods"]:
            if not p["text"]:
                continue
            k, lab = _key(p["text"][0]), p["text"][1]
            if held.get(k, ("", 0))[0] != lab:
                held[k] = (lab, bn)
            elif lab and held[k][1] != bn:
                p["text"][1] = ""


def _corrected(g):
    """True when the pot went down mid-hand: the operator took back an action that was entered wrong.
    One last drop with a player all in is only the chips nobody could match going back."""
    pots = [p for p in _settled_pots(g) if p]
    drops = [k for k in range(1, len(pots)) if pots[k] < pots[k - 1]]
    if not drops:
        return False
    allin = any(p["text"] and p["text"][1].startswith("ALL IN") for r in g for p in r["pods"])
    return len(drops) > 1 or not allin or max(pots[drops[0]:]) > pots[drops[0]]


def _orders(n):
    """Every way n seats can carry positions: each button seat, with and without a small blind."""
    base = [POSITIONS[n]] if n in POSITIONS else []
    if n >= 3 and n + 1 in POSITIONS:
        base.append(["BTN", "BB"] + POSITIONS[n + 1][3:])
    return [[o[(i - b) % n] for i in range(n)] for o in base for b in range(n)]


def _ring(g, seats):
    """Give each seat its position from the labels on the pods, or None when they do not settle it."""
    n = len(seats)
    pods = Counter()
    for r in g:
        for p in r["pods"]:
            if p["text"] and len(_key(p["text"][0])) >= 2:
                lab = LABELS.get(p["text"][3])
                pods[p["text"][0], "SB" if n == 2 and lab == "BTN" else lab] += 1
    votes, unknown = defaultdict(Counter), Counter()
    for (name, lab), k in pods.items():
        i = _match(name, seats)
        if i is None:
            unknown[name, lab] += k
        elif lab:
            votes[i][lab] += k
    def fits(o):
        # The first seat after the big blind is labelled UTG at every table size.
        return sum(v[o[i]] + (v["UTG"] if o[i] != "UTG" and o[i - 1] == "BB" else 0) for i, v in votes.items())

    scored = sorted(((fits(o), -k, o) for k, o in enumerate(_orders(n))), reverse=True)
    total = sum(sum(v.values()) for v in votes.values())
    if not total or not scored or scored[0][0] < 0.8 * total or (len(scored) > 1 and scored[1][0] == scored[0][0]):
        return None
    order = scored[0][2]
    table = [{"name": s["name"], "stack": s["stack"], "pos": p} for s, p in zip(seats, order)]
    # A pod whose name matched no seat names the seat in its position: that name scrolls on the panel.
    renamed = defaultdict(Counter)
    free = {o: i for i, o in enumerate(order) if i not in votes}
    if n != 9 and order[(order.index("BB") + 1) % n] in free:
        free.setdefault("UTG", free[order[(order.index("BB") + 1) % n]])
    reads = Counter()
    for (name, lab), k in unknown.items():
        reads[name, "free" if lab in free else "taken" if lab else "none"] += k
    placed = {name for name, _ in unknown if reads[name, "free"] > reads[name, "taken"]}
    for (name, lab), k in unknown.items():
        if lab in free and name in placed:
            renamed[free[lab]][name] += k
        elif k >= 5 and name not in placed:
            return None  # a player who is not on the list, so the list is not this hand's
    for i, v in renamed.items():
        table[i]["name"] = v.most_common(1)[0][0]
    return table


def build_hands(rows, meta):
    segs, lost = [], 0
    for no, g in _hand_segments(rows):
        if not any(p["text"] for r in g for p in r["pods"]):
            continue
        seats = _counts(g)
        table = _ring(g, seats) if seats and not _corrected(g) else None
        if not table:
            lost += 1
            continue
        for r in g:
            r["table"] = table
        _steady_board(g)
        _drop_stale_labels(g)
        segs.append(g)
    hands, dropped = _build(rows, meta, segs, dead_sb=True, pot_lag=2)
    return hands, dropped + lost
