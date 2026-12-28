import cv2, numpy as np, os
from glyphs import norm

HERE = os.path.dirname(os.path.abspath(__file__))

def label_mask(c):
    """White text mask of the position tag only (drops the equity % printed under it
    and the bright pod border that sometimes falls inside the crop)."""
    if c is None or c.size == 0:
        return None
    g = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY)
    m = (g > 165).astype(np.uint8)
    if m.sum() < 8:
        return None
    H, W = m.shape
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    comps = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 4:
            continue
        # pod border: a tall thin bright strip touching the top or bottom edge
        if h >= 0.8 * H and w <= 4:
            continue
        if w >= 0.8 * W and h <= 4:
            continue
        comps.append(i)
    if not comps:
        return None
    top = min(st[i][1] for i in comps)
    keep = [i for i in comps if st[i][1] <= top + 6]
    mm = np.zeros_like(m)
    for i in keep:
        mm[lab == i] = 1
    ys, xs = np.nonzero(mm)
    mm = mm[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    if mm.shape[0] < 8 or mm.shape[1] < 3:
        return None
    # a position tag is wider than it is tall only for multi-letter tags; single glyphs like
    # D or +1 are fine. Reject masks that are mostly a horizontal bar.
    return mm

class PosReader:
    """Reads the small position tag (BB, SB, D, CO, HJ, LJ, UTG, +1, +2, +3) printed on a WSOP player pod."""
    def __init__(self, style="wsop"):
        p = os.path.join(HERE, "templates", f"pos_{style}.npz")
        self.t = []
        if os.path.exists(p):
            z = np.load(p)
            self.t = [(k[1:].split("_")[0], z[k].astype(np.float32)) for k in z.files]

    def read(self, c):
        if not self.t or c is None or c.size == 0:
            return None
        m = label_mask(c)
        if m is None:
            return None
        v = norm(m).astype(np.float32)
        best = {}
        for lab, t in self.t:
            d = min(float(np.abs(np.roll(np.roll(t, dy, 0), dx, 1) - v).mean()) for dy in range(-2, 3) for dx in range(-2, 3))
            if lab not in best or d < best[lab]:
                best[lab] = d
        order = sorted(best.items(), key=lambda kv: kv[1])
        if order[0][1] > 40:
            return None
        # reject ambiguous reads (two labels nearly equally close)
        if len(order) > 1 and order[1][1] - order[0][1] < 3:
            return None
        return order[0][0]
