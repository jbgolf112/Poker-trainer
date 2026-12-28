import json, sys
sys.path.insert(0,'.')
from hands import parse_blinds
src, dst = sys.argv[1:3]
rows=[json.loads(l) for l in open(src, encoding="utf-8")]
known=[]
for i,r in enumerate(rows):
    b=parse_blinds(r.get('info'))
    if b and b['sb'] and b['bb'] and b['sb'] < b['bb']:
        known.append((i,b))
if not known:
    open(dst,'w', encoding="utf-8").write(''.join(json.dumps(r)+'\n' for r in rows))
    print('no blinds found'); raise SystemExit
for i,r in enumerate(rows):
    b=parse_blinds(r.get('info'))
    if b and b['sb'] and b['bb'] and b['sb'] < b['bb']:
        continue
    j=min(known, key=lambda kv: abs(kv[0]-i))[1]
    ante=f" / {j['ante']}" if j.get('ante') else ''
    r['info']=list(r.get('info') or [])+[f"BLINDS {j['sb']}/{j['bb']}{ante}"]
with open(dst,'w', encoding="utf-8") as fo:
    for r in rows:
        fo.write(json.dumps(r)+'\n')
print('carried from', len(known), 'blind reads')
