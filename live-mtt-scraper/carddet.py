import cv2, numpy as np

def _ok_size(w,h,minw,maxw):
    return minw<=w<=maxw*1.4 and minw*0.6<=h<=maxw*1.6 and 0.55<=w/h<=1.7

def contour_cards(img,minw=34,maxw=95):
    g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY)
    e=cv2.Canny(g,15,50)
    e=cv2.dilate(e,np.ones((2,2),np.uint8))
    cnts,_=cv2.findContours(e,cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)
    out=[]
    for c in cnts:
        x,y,w,h=cv2.boundingRect(c)
        if not _ok_size(w,h,minw,maxw): continue
        peri=cv2.arcLength(c,True)
        ap=cv2.approxPolyDP(c,0.03*peri,True)
        if len(ap)>8: continue
        if cv2.contourArea(c) < 0.75*w*h: continue
        out.append((x,y,w,h))
    return out

def component_cards(img,minw=34,maxw=95):
    g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY)
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV)
    white=((g>225)&(hsv[...,1]<60)).astype(np.uint8)
    er=cv2.erode(white,np.ones((3,3),np.uint8),iterations=2)
    n,lab,st,cen=cv2.connectedComponentsWithStats(er)
    out=[]
    for i in range(1,n):
        x,y,w,h,a=st[i]
        x-=2;y-=2;w+=4;h+=4
        if not _ok_size(w,h,minw,maxw): continue
        sub=white[max(y,0):y+h, max(x,0):x+w]
        if sub.size and sub.mean()>0.5:
            out.append((int(x),int(y),int(w),int(h)))
    return out

def detect_cards(img, minw=34, maxw=95):
    cands=[(b,'contour') for b in contour_cards(img,minw,maxw)]+[(b,'comp') for b in component_cards(img,minw,maxw)]
    keep=[]
    for (x,y,w,h),src in cands:
        cx,cy=x+w/2,y+h/2
        dup=False
        for k in keep:
            kx,ky=k[0]+k[2]/2,k[1]+k[3]/2
            if abs(cx-kx)<0.4*w and abs(cy-ky)<0.4*h:
                dup=True; k[4].add(src); break
        if not dup:
            keep.append([int(x),int(y),int(w),int(h),{src}])
    return sorted([(k[0],k[1],k[2],k[3],'+'.join(sorted(k[4]))) for k in keep], key=lambda t:(t[1]//40,t[0]))

if __name__=="__main__":
    import sys
    for p in sys.argv[1:]:
        print(p, detect_cards(cv2.imread(p)))
