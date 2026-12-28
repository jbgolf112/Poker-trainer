import cv2, numpy as np

def ink_mask(c):
    g=cv2.cvtColor(c,cv2.COLOR_BGR2GRAY)
    hsv=cv2.cvtColor(c,cv2.COLOR_BGR2HSV)
    return ((g<150)|(hsv[...,1]>80)).astype(np.uint8)

def card_like(c):
    if c is None or c.size==0: return False
    g=cv2.cvtColor(c,cv2.COLOR_BGR2GRAY)
    hsv=cv2.cvtColor(c,cv2.COLOR_BGR2HSV)
    white=((g>200)&(hsv[...,1]<80)).mean()
    ink=ink_mask(c).mean()
    return white>0.45 and 0.08<ink<0.6

def components(c):
    m=ink_mask(c)
    m=m.copy()
    m[:2,:]=0; m[-2:,:]=0; m[:,:2]=0; m[:,-2:]=0
    n,lab,st,cen=cv2.connectedComponentsWithStats(m)
    out=[]
    for i in range(1,n):
        x,y,w,h,a=st[i]
        if a<10: continue
        out.append(dict(x=int(x),y=int(y),w=int(w),h=int(h),a=int(a),mask=(lab[y:y+h,x:x+w]==i).astype(np.uint8)))
    return out

def split_card(c):
    """Return (rank_mask, suit_mask, color) or None."""
    comps=components(c)
    if len(comps)<2: return None
    H,W=c.shape[:2]
    portrait = H > W*1.15
    if portrait:
        top=[k for k in comps if k['y']+k['h']/2 < H*0.48]
        bot=[k for k in comps if k['y']+k['h']/2 >= H*0.48]
        if not top or not bot: return None
        rank=top
        # suit: largest bottom component that is not the small corner suit? use largest
        suit=[max(bot,key=lambda k:k['a'])]
    else:
        comps_sorted=sorted(comps,key=lambda k:k['x'])
        # suit is rightmost large component
        suit=[max(comps,key=lambda k:k['x']+k['w'])]
        rank=[k for k in comps if k is not suit[0]]
        if not rank: return None
    def merge(ks):
        x0=min(k['x'] for k in ks); y0=min(k['y'] for k in ks)
        x1=max(k['x']+k['w'] for k in ks); y1=max(k['y']+k['h'] for k in ks)
        m=np.zeros((y1-y0,x1-x0),np.uint8)
        for k in ks:
            m[k['y']-y0:k['y']-y0+k['h'], k['x']-x0:k['x']-x0+k['w']] |= k['mask']
        return m
    rm=merge(rank); sm=merge(suit)
    # color from suit pixels
    s=suit[0]
    patch=c[s['y']:s['y']+s['h'], s['x']:s['x']+s['w']]
    px=patch[s['mask']>0]
    b,g,r=[float(px[:,i].mean()) for i in range(3)]
    if r>g+40 and r>b+40:
        color='r'
    elif b>r+40 and b>g+40:
        color='u'   # blue (WPT diamonds)
    elif g>r+40 and g>b+40:
        color='g'   # green (WPT clubs)
    else:
        color='k' if max(r,g,b)<90 else 'b'
    return rm, sm, color

def norm(m, size=32):
    h,w=m.shape
    s=size-4
    sc=s/max(h,w)
    nh,nw=max(1,int(round(h*sc))),max(1,int(round(w*sc)))
    r=cv2.resize(m*255,(nw,nh),interpolation=cv2.INTER_AREA)
    out=np.zeros((size,size),np.uint8)
    y=(size-nh)//2; x=(size-nw)//2
    out[y:y+nh,x:x+nw]=r
    return out

def level_card(c):
    """PokerGO cards are light grey, and grey-black once dimmed at showdown. Scale the card
    face to white so card_like / split_card thresholds hold. None if there is no flat face."""
    if c is None or c.size==0: return None
    g=cv2.cvtColor(c,cv2.COLOR_BGR2GRAY)
    sat=cv2.cvtColor(c,cv2.COLOR_BGR2HSV)[...,1]
    face=g[(sat<45)&(g>70)]
    if face.size < 0.4*g.size: return None
    bg=float(np.median(face))
    if (np.abs(face.astype(np.float32)-bg)<0.14*bg).mean() < 0.7: return None
    return np.clip(c.astype(np.float32)*(235.0/bg),0,255).astype(np.uint8)
