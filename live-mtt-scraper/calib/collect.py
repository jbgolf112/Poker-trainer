import cv2, sys, subprocess, numpy as np
sys.path.insert(0,'.')
from glyphs import card_like, split_card, norm, level_card
from slots import LAYOUTS
style, video, out = sys.argv[1:4]
L=LAYOUTS[style]
boxes=[b for p in L['pods'] for b in p['cards']]+L['board']
cmd=["ffmpeg","-v","error","-i",video,"-vf","fps=1,scale=1920:1080:flags=lanczos","-f","rawvideo","-pix_fmt","bgr24","-"]
p=subprocess.Popen(cmd,stdout=subprocess.PIPE)
n=1920*1080*3; i=0
R=[];S=[];meta=[];crops=[]
while True:
    buf=p.stdout.read(n)
    if len(buf)<n: break
    im=np.frombuffer(buf,np.uint8).reshape(1080,1920,3)
    for bi,b in enumerate(boxes):
        x,y,w,h=b
        c=im[y:y+h,x:x+w]
        if style=='pokergo': c=level_card(c)
        if c is None or not card_like(c): continue
        sp=split_card(c)
        if sp is None: continue
        R.append(norm(sp[0])); S.append(norm(sp[1])); meta.append((i,bi,sp[2])); crops.append(cv2.resize(c,(80,90)))
    i+=1
np.savez(out, R=np.array(R), S=np.array(S), meta=np.array(meta), crops=np.array(crops))
print(len(R), 'glyphs from', i, 'frames')
