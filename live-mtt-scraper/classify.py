import re,glob,json,sys
CASH=re.compile(r"cash|\$\s?\d[\d,.]*\s?[-/]\s?\$?\d|\b\d+/\d+\b|high stakes poker|straddle|cash game|the game\b|hustler|lodge live.*cash|ambience",re.I)
NONNLH=re.compile(r"plo|omaha|short deck|stud|razz|horse|8-game|mixed|big.?o|dealers choice|2-7|badugi",re.I)
NOTSTREAM=re.compile(r"highlight|podcast|vlog|interview|recap|reaction|explained|strategy|trailer|preview|compilation|top \d+|best hands|duel|heads-up",re.I)
out={}
for f in sorted(glob.glob("live_*.txt"))+sorted(glob.glob("chan_*.txt")):
    ch=f.split("_",1)[1][:-4]
    for line in open(f,encoding="utf8"):
        p=line.rstrip("\n").split(" | ")
        if len(p)<3: continue
        vid=p[0]; dur=p[-1]; title=" | ".join(p[1:-1])
        try: d=float(dur)
        except: continue
        if d<3600: continue
        k=(ch,vid)
        out[k]=dict(channel=ch,id=vid,title=title,hours=round(d/3600,2),cash=bool(CASH.search(title)),nonnlh=bool(NONNLH.search(title)),notstream=bool(NOTSTREAM.search(title)))
json.dump(list(out.values()),open("../candidates_raw.json","w"),indent=1,ensure_ascii=False)
from collections import defaultdict
agg=defaultdict(lambda:[0,0,0,0])
for v in out.values():
    a=agg[v["channel"]]; a[0]+=1
    if not(v["cash"] or v["nonnlh"] or v["notstream"]): a[1]+=1; a[2]+=v["hours"]
    if v["cash"]: a[3]+=1
for c,a in agg.items(): print(c, "long",a[0],"mtt_candidates",a[1],"hours",round(a[2]),"cash",a[3])
