import sys, os, re, collections, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
for _p in (ROOT, HERE, os.path.dirname(ROOT), "/workspace/poker-trainer"):
    if os.path.exists(os.path.join(_p, "parse_mda.py")) and _p not in sys.path:
        sys.path.insert(0, _p)
import parse_mda as M
total = collections.Counter()
for f in sys.argv[1:]:
    text = open(f, encoding="utf-8").read()
    chunks=[]; cur=None
    for line in text.splitlines():
        if re.match(r"^(PokerStars Hand|CoinPoker Hand|Game Hand) #", line):
            if cur is not None: chunks.append(cur)
            cur=[line]
        elif cur is not None:
            cur.append(line)
    if cur is not None: chunks.append(cur)
    meta = collections.Counter()
    parsed_ok = 0
    rows=[]
    for c in chunks:
        h = M.parse_text_hand(c, "PokerStars")
        if h["ok"]: parsed_ok += 1
        C = collections.Counter()
        err=None
        try:
            M.analyze(h, "PokerStars", "mid", C, meta)
        except Exception as ex:
            err = type(ex).__name__ + ": " + str(ex)
            meta["exception_" + type(ex).__name__] += 1
        acts = sum(len(v) for v in h["streets"].values())
        rows.append((c[0][:40], "header_ok" if h["ok"] else "bad_header", "sb/bb=%s/%s" % (h.get("sb"), h.get("bb")), "seats=%d" % len(h["seats"]), "actions_read=%d" % acts, "posts=%d" % len(h["posts"]), err or ""))
    print(f, "hands_split:", len(chunks), "headers_parsed:", parsed_ok, "meta:", dict(meta))
    for r in rows: print("   ", r)
