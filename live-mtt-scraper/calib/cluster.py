import cv2, numpy as np, sys
src, key, out = sys.argv[1:4]
z=np.load(src)
G=z[key]
clusters=[]
for i,g in enumerate(G):
    gf=g.astype(np.float32)
    best=None
    for ci,c in enumerate(clusters):
        d=float(np.abs(c['rep']-gf).mean())
        if best is None or d<best[0]: best=(d,ci)
    if best and best[0]<14:
        clusters[best[1]]['idx'].append(i)
    else:
        clusters.append({'rep':gf,'idx':[i]})
clusters.sort(key=lambda c:-len(c['idx']))
tiles=[]
for ci,c in enumerate(clusters):
    t=cv2.cvtColor(cv2.resize(c['rep'].astype(np.uint8),(96,96),interpolation=cv2.INTER_NEAREST),cv2.COLOR_GRAY2BGR)
    cv2.putText(t,f"{ci}:{len(c['idx'])}",(2,14),0,0.45,(0,0,255),1)
    tiles.append(t)
cols=12
while len(tiles)%cols: tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite(out, np.vstack([np.hstack(tiles[i:i+cols]) for i in range(0,len(tiles),cols)]))
np.savez(out+'.npz', reps=np.array([c['rep'] for c in clusters]), counts=np.array([len(c['idx']) for c in clusters]))
print(len(clusters),'clusters')
