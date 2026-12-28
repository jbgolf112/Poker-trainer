import sys, os, re, collections, json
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

def cards_dup(chunk):
    cards=[]
    for line in chunk:
        m=re.match(r"^Dealt to .* \[(.*)\]", line)
        if m: cards += m.group(1).split()
        m=re.match(r"^Board \[(.*)\]", line)
        if m: cards += m.group(1).split()
    return [c for c,n in collections.Counter(cards).items() if n>1]

out={}
for f in sys.argv[1:]:
    chunks=split(open(f, encoding="utf-8").read())
    res=collections.Counter(); per=[]
    C=collections.Counter(); meta=collections.Counter()
    for c in chunks:
        hid=c[0].split('#')[1].split(':')[0]
        try:
            h=M.parse_text_hand(c,"PokerStars")
        except Exception as ex:
            res["crash"]+=1; per.append((hid,"crash",str(ex))); continue
        if not h["ok"]:
            res["bad_header"]+=1
        try:
            before=sum(v for k,v in C.items() if k[0]=="flop_cbet")
            M.analyze(h,"PokerStars","mid",C,meta)
            after=sum(v for k,v in C.items() if k[0]=="flop_cbet")
        except Exception as ex:
            res["crash"]+=1; per.append((hid,"crash",type(ex).__name__)); continue
        flop=any(l.startswith("*** FLOP") for l in c)
        btn=h.get("button")
        seat0 = btn==0
        unk = sum(1 for l in c if "UnknownSB" in l or "UnknownBB" in l)
        bare=[l for l in c if re.search(r": (bets|raises|calls)\s*$", l)]
        allin_rep = collections.Counter(re.match(r"^(.*?):", l).group(1) for l in c if "all-in" in l and ":" in l and not l.startswith("Seat"))
        dup=cards_dup(c)
        if dup: res["dup_card_hands"]+=1
        if seat0: res["seat0_button"]+=1
        if unk: res["placeholder_hands"]+=1
        if bare: res["bare_amount_lines"]+=len(bare)
        if flop: res["flop_hands"]+=1
        if after>before: res["flop_cbet_opps"]+=1
        res["hands"]+=1
        per.append((hid, "flop" if flop else "-", "cbet_opp" if after>before else "-", "btn0" if seat0 else f"btn{btn}", "placeholder" if unk else "-", f"dup={dup}" if dup else "", f"bare={bare}" if bare else ""))
    res["hands_ok"]=meta.get("hands_ok",0)
    for k,v in meta.items():
        if k.startswith("pos_err") or k.startswith("exception") or k in ("bad_header","actor_not_seated"):
            res[k]=v
    print(f, dict(res))
    for p in per: print("   ", p)
