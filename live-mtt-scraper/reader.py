import cv2, numpy as np, os
from glyphs import card_like, split_card, norm

HERE=os.path.dirname(os.path.abspath(__file__))

class CardReader:
    def __init__(self, style):
        z=np.load(os.path.join(HERE,"templates",f"{style}.npz"))
        self.ranks=[(k[1], z[k].astype(np.float32)) for k in z.files if k.startswith("r")]
        self.suits=[(k[1], z[k].astype(np.float32)) for k in z.files if k.startswith("s")]
        self.style=style

    @staticmethod
    def _dist(v, t, rad=2):
        """Mean abs diff, minimized over small translations (decode jitter)."""
        best=float(np.abs(t-v).mean())
        H,W=v.shape
        for dy in range(-rad, rad+1):
            for dx in range(-rad, rad+1):
                if dx==0 and dy==0:
                    continue
                y0s=max(0,-dy); y1s=min(H, H-dy)
                x0s=max(0,-dx); x1s=min(W, W-dx)
                shifted=np.zeros_like(v)
                shifted[y0s+dy:y1s+dy, x0s+dx:x1s+dx]=v[y0s:y1s, x0s:x1s]
                d=float(np.abs(t-shifted).mean())
                if d<best:
                    best=d
        return best

    @staticmethod
    def _best(v, templates):
        v=v.astype(np.float32)
        scores={}
        for lab,t in templates:
            d=CardReader._dist(v, t)
            if lab not in scores or d<scores[lab]:
                scores[lab]=d
        order=sorted(scores.items(), key=lambda kv: kv[1])
        return order[0][0], order[0][1], (order[1][1] if len(order)>1 else 999)

    def read(self, crop):
        if not card_like(crop):
            return None
        sp=split_card(crop)
        if sp is None:
            return None
        rm,sm,color=sp
        r,rd,r2=self._best(norm(rm), self.ranks)
        s,sd,s2=self._best(norm(sm), self.suits)
        # suit color consistency
        if color=='r' and s in 'cs':
            return None
        if color=='b' and s in 'hd':
            return None
        # WPT draws diamonds blue and clubs green.
        if color=='u' and s != 'd':
            return None
        if color=='g' and s != 'c':
            return None
        if self.style=='wpt' and color=='k' and s != 's':
            return None
        if rd>45 or sd>45:
            return None
        return dict(card=r+s, rank_dist=round(rd,1), suit_dist=round(sd,1), rank_margin=round(r2-rd,1), suit_margin=round(s2-sd,1))
