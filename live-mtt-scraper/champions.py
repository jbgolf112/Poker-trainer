"""Champions Club Texas overlay on PokerGO: the seat ticker and hand logic of pokergo.py with
another skin. Pods stack upward from the bottom left, and the pod to act slides right."""
import os
import re
import cv2
import numpy as np
from glyphs import ink_mask, level_card, norm
from pokergo import LineReader, _amt, _chips, assign_positions, blinds_text
from reader import CardReader

HERE = os.path.dirname(os.path.abspath(__file__))
POD_X, POD_SHIFT = 134, 77
POD_Y = [879, 715, 551, 388, 224]
HOLE = [(1, 1, 60, 45), (67, 1, 60, 45)]
BOARD = [(1457 + round(83.7 * i), 829, 77, 57) for i in range(5)]
LOWERED = 12  # losing board cards sink behind the pot bar at showdown, which hides their bottom
TICKER_X0 = 42
TICKER_LAYOUTS = [  # pitch, cell width, seats, name rows, stack rows, badge row
    (204.0, 196, 9, (56, 88), (89, 118), 88),
    (231.0, 221, 8, (57, 89), (93, 126), 92),
]


def split(c, low=False):
    """Rank and suit masks. The '10' touches a club, so split by column instead of by component."""
    c = level_card(c)
    if c is None:
        return None
    g = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY)
    m = ink_mask(c)
    m[:2, :] = 0
    m[:, :1] = m[:, -1:] = 0
    if not low:
        m[-2:, :] = 0
    if not 0.08 < m.mean() < 0.6 or (g > 190).mean() < 0.4:
        return None
    x = int(round(0.53 * m.shape[1]))
    out = []
    for part in (m[:, :x], m[:, x:]):
        n, lab, st, _ = cv2.connectedComponentsWithStats(part)
        keep = [i for i in range(1, n) if st[i][4] >= 0.02 * part.size]
        if not keep:
            return None
        k = np.isin(lab, keep).astype(np.uint8)
        ys, xs = np.nonzero(k)
        out.append(k[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    x0 = m.shape[1] - x
    px = c[:, x:][m[:, x:] > 0].astype(float).mean(axis=0)
    return out[0], out[1], "r" if px[2] > px[1] + 40 else "b"


class Cards:
    def __init__(self):
        z = np.load(os.path.join(HERE, "templates", "champions.npz"))
        self.sets = {k: ([(n[1], z[n].astype(np.float32)) for n in z.files if n[0] == "r" and n.endswith("_" + k)],
                         [(n[1], z[n].astype(np.float32)) for n in z.files if n[0] == "s" and n.endswith("_" + k)])
                     for k in ("b", "h", "low")}

    def read(self, im, x, y, w, h, kind):
        s = split(im[y:y + h, x:x + w], low=kind == "low")
        if s is None:
            return None
        ranks, suits = self.sets[kind]
        r, rd, _ = CardReader._best(norm(s[0]), ranks)
        u, sd, _ = CardReader._best(norm(s[1]), [t for t in suits if (t[0] in "hd") == (s[2] == "r")])
        return r + u if rd < 22 and sd < 24 else None


def _gold(im):
    h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    return (h[..., 0] > 12) & (h[..., 0] < 36) & (h[..., 1] > 130) & (h[..., 2] > 60)


def cells(im):
    """Seat cells of the ticker, or None unless one known spacing fits the name bars."""
    band = im[59:63].astype(np.int16)
    for pitch, width, most, names, stacks, badge in TICKER_LAYOUTS:
        xs = [int(round(TICKER_X0 + i * pitch)) for i in range(most)]
        # The bar colour is flat along a row; take it from the first cell while the graphic fades in.
        ref = np.median(band[:, xs[0] + 16:xs[0] + width - 16], axis=1, keepdims=True)
        if not _gold(ref.astype(np.uint8)).all():
            continue
        same = (np.abs(band - ref).max(axis=2) < 26).mean(axis=0) > 0.5
        n = 0
        while n < most and same[xs[n] + 16:xs[n] + width - 16].mean() > 0.93:
            n += 1
        if n < 2 or (most == 9) != (n == 9):
            continue
        # A gold wall can hide the gaps between name bars; the grey stack plates still show them.
        y = stacks[0] + 6
        plate = im[y:y + 8].astype(np.int16)
        grey = np.median(plate[:, xs[0] + 20:xs[0] + width - 20].reshape(-1, 3), axis=0)
        off = (np.abs(plate - grey).max(axis=2) > 26).mean(axis=0) > 0.5
        gaps = [same[x - 9:x + 3].mean() < 0.7 or off[x - 8:x].any() for x in xs[1:n]]
        if sum(gaps) >= 0.7 * (n - 1):
            return [(x, width, names, stacks, badge) for x in xs[:n]]
    return None


def _tight(c):
    """Crop to the white lettering: a short name in a wide box loses its first letter ('VO' -> 'O')."""
    on = (c.min(axis=2) > 165).sum(axis=0) >= 3
    xs = np.flatnonzero(on)
    return c[:, max(0, xs[0] - 14):xs[-1] + 15] if len(xs) else c


class Reader(LineReader):
    def __init__(self):
        super().__init__()
        ocr = self.ocr
        self.ocr = lambda c, **kw: ocr(_tight(c), **kw)

    def __call__(self, key, im, box, stretch=1.0):
        x0, y0, x1, y1 = box
        if stretch != 1.0:
            c = cv2.resize(im[y0:y1, x0:x1], None, fx=stretch, fy=1, interpolation=cv2.INTER_CUBIC)
            im, x0, y0, x1, y1 = c, 0, 0, c.shape[1], c.shape[0]
        return super().__call__((key, x1 - x0, y1 - y0), im, (x0, y0, x1, y1))

    def until(self, ok, key, im, box):
        """The recognizer drops repeated digits ('4,500,00'); other widths of the same text recover them."""
        for stretch in (1.0, 1.4, 1.2, 1.7):
            txt = self(key, im, box, stretch)
            if ok(txt):
                break
        return txt


def _name(txt):
    return txt.upper().replace("0", "O").strip(" .,-'·")


def _badge(im, x, y, rd, key):
    c = cv2.cvtColor(im[y - 11:y + 12, x:x + 23], cv2.COLOR_BGR2GRAY)
    if (c > 185).mean() > 0.42:
        return "BTN"
    if (c < 70).mean() < 0.3:
        return None
    txt = rd(key, im, (x - 10, y - 16, x + 26, y + 20)).upper().strip()
    return txt if txt in ("SB", "BB") else None


def read_ticker(im, rd):
    seats = []
    for i, (x, w, names, stacks, by) in enumerate(cells(im) or []):
        stack = _chips(rd.until(_chips, ("tstack", i), im, (x + 24, stacks[0], x + w - 8, stacks[1])))
        name = _name(rd(("tname", i), im, (x + 8, names[0], x + w - 4, names[1])))
        if stack is None or len(re.sub(r"[^A-Za-z]", "", name)) < 2:
            return []
        seats.append({"name": name, "stack": stack, "badge": _badge(im, x, by, rd, ("badge", i))})
    return assign_positions(seats) if seats else []


def _pod_x(im, y):
    """Left card edge of the pod in this row, or None while it is absent or still sliding."""
    best = (0.85, None)
    for x in (POD_X, POD_X + POD_SHIFT):
        bar = _gold(im[y + 52:y + 57, x - 6:x + 200]).mean()
        left = _gold(im[y + 60:y + 86, x - 22:x - 13]).mean()
        plate = cv2.cvtColor(im[y + 94:y + 98, x - 6:x + 200], cv2.COLOR_BGR2HSV)
        if bar > best[0] and left < 0.5 and np.median(plate[..., 1]) < 70 and plate[..., 2].std() < 30:
            best = (bar, x)
    return best[1]


def _to_act(im, x, y):
    """The player to act has a yellow-green outline around the name bar."""
    p = cv2.cvtColor(np.vstack([im[y + 44:y + 52, x:x + 190], im[y + 86:y + 94, x:x + 190]]), cv2.COLOR_BGR2HSV)
    lit = (p[..., 0] > 26) & (p[..., 0] < 42) & (p[..., 1] > 120) & (p[..., 2] > 170)
    return bool(lit.any(axis=0).mean() > 0.6)


def action(txt):
    """Canonical action label. '' for prompts such as '2,000 TO CALL' or 'OPTION' and for winnings;
    None when a label was cut or misread, so it can be read again."""
    t = re.sub(r"\s", "", txt.upper()).replace("RAISET0", "RAISETO")
    if not t or re.fullmatch(r"OPTION|\+?\d[\d.,]*(T[O0].*)?|ALL-?INT.*", t):
        return ""
    if t in ("CHECK", "FOLD"):
        return t
    m = re.fullmatch(r"(RAISETO|\d-?BET|BET|CALL|ALL-?IN)(\d.*)", t)
    n = _chips(m.group(2)) if m else None
    if not n:
        return None
    verb = {"R": "RAISE TO", "B": "BET", "C": "CALL", "A": "ALL IN"}.get(m.group(1)[0], "RAISE TO")
    return f"{verb} {n:,}"


def ante_each(raw):
    """Per-seat ante: 600 for '300 / 600 - 600', 0 for '300 / 600 - 600 (BB)', a big blind ante,
    None when the end of the line did not read."""
    t = re.sub(r"\s", "", raw.upper())
    if "B" in t:
        return 0
    m = re.search(r"/[\d.,]+[KM]?-([\d.,]+[KM]?)$", t)
    return _amt(m.group(1)) if m else None


def read_frame(im, cards, rd):
    pods = []
    for i, y in enumerate(POD_Y):
        x = _pod_x(im, y)
        if x is None:
            pods.append({"cards": [None, None], "text": [], "to_act": False})
            continue
        cs = [cards.read(im, x + dx, y + dy, w, h, "h") for dx, dy, w, h in HOLE]
        text = [_name(rd(("name", i, x), im, (x - 5, y + 51, x + 212, y + 89))),
                action(rd.until(lambda t: t and action(t) is not None, ("act", i, x), im, (x - 5, y + 95, x + 214, y + 135))) or "",
                rd(("stack", i, x), im, (x - 90, y + 100, x - 12, y + 131))]
        pods.append({"cards": cs, "text": text, "to_act": _to_act(im, x, y)})
    board = []
    for x, y, w, h in BOARD:
        board.append(cards.read(im, x, y, w, h, "b") or cards.read(im, x, y + LOWERED, w, h - LOWERED, "low"))
    if not (any(board) or any(p["text"] for p in pods)):
        return {"pods": pods, "board": board, "info": [], "table": []}
    blinds = rd(("blinds",), im, (1548, 943, 1846, 982))
    level = blinds_text(blinds)
    return {"pods": pods, "board": board, "info": [level] if level else [],
            "ante_each": ante_each(blinds) if level else None,
            "pot": _chips(rd.until(_chips, ("pot",), im, (1545, 893, 1738, 930))),
            "hand": rd(("hand",), im, (1800, 893, 1870, 930)), "table": read_ticker(im, rd)}
