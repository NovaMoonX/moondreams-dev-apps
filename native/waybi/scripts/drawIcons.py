# Draws the app icons from Pip's shapes (pip.svg holds the same owl as vector art).
# Needs Pillow; run from the app folder and it rewrites the four icon PNGs.
import sys
from PIL import Image, ImageDraw
def quad(p0,p1,p2,n=24):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0],(1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(n+1)]]
def draw_pip(d,ox,oy,s,small=False):
    T=lambda x,y:(ox+x*s,oy+y*s)
    def ell(cx,cy,rx,ry,fill): d.ellipse([T(cx-rx,cy-ry),T(cx+rx,cy+ry)],fill=fill)
    for p0,p1,p2 in [((58,54),(50,24),(78,38)),((142,54),(150,24),(122,38))]:
        pts=[T(*p) for p in quad(p0,p1,p2)]+[T(*p0)]
        d.polygon(pts,fill='#5E3F2C'); d.line(pts,fill='#5E3F2C',width=int(6*s),joint='curve')
    ell(100,112,62,70,'#8A5E40')
    if not small:
        ell(48,128,14,32,'#6E4A32'); ell(152,128,14,32,'#6E4A32')
    ell(100,142,38,34,'#F3E6D2')
    if not small:
        for x,y in [(86,134),(104,134),(95,148)]:
            d.line([T(*p) for p in quad((x,y),(x+5,y+5),(x+10,y))],fill='#C89A6E',width=max(1,int(3*s)),joint='curve')
    ell(78,90,27,27,'#EAD4B5'); ell(122,90,27,27,'#EAD4B5')
    if small:
        ell(78,90,16,16,'#241D30'); ell(122,90,16,16,'#241D30')
    else:
        ell(78,90,17,17,'#F2B544'); ell(122,90,17,17,'#F2B544')
        ell(79,91,10,10,'#241D30'); ell(121,91,10,10,'#241D30')
        ell(83,86,3.5,3.5,'#FFFFFF'); ell(125,86,3.5,3.5,'#FFFFFF')
    beak=[T(94,106),T(106,106),T(100,116)]
    d.polygon(beak,fill='#E59A3C'); d.line(beak+[beak[0]],fill='#E59A3C',width=int(4*s),joint='curve')
    if not small:
        ell(86,181,8,5,'#E59A3C'); ell(114,181,8,5,'#E59A3C')
def render(path,size,bg,owl_px,small=False,dy=0):
    SS=4; W=size*SS
    im=Image.new('RGBA',(W,W),bg if bg else (0,0,0,0)); d=ImageDraw.Draw(im)
    s=owl_px*SS/200; ox=(W-owl_px*SS)/2; oy=(W-owl_px*SS)/2+dy*SS
    draw_pip(d,ox,oy,s,small)
    im=im.resize((size,size),Image.LANCZOS)
    if bg: im=im.convert('RGB')
    im.save(path)
def mono(path):
    SS=4; size=1024; W=size*SS
    im=Image.new('RGBA',(W,W),(0,0,0,0)); d=ImageDraw.Draw(im)
    s=640*SS/200; ox=(W-640*SS)/2; oy=(W-640*SS)/2
    T=lambda x,y:(ox+x*s,oy+y*s)
    white=(255,255,255,255); clear=(0,0,0,0)
    for p0,p1,p2 in [((58,54),(50,24),(78,38)),((142,54),(150,24),(122,38))]:
        pts=[T(*p) for p in quad(p0,p1,p2)]+[T(*p0)]
        d.polygon(pts,fill=white); d.line(pts,fill=white,width=int(6*s),joint='curve')
    d.ellipse([T(38,42),T(162,182)],fill=white)
    for cx in (78,122): d.ellipse([T(cx-15,75),T(cx+15,105)],fill=clear)
    beak=[T(94,110),T(106,110),T(100,119)]; d.polygon(beak,fill=clear)
    im.resize((size,size),Image.LANCZOS).save(path)
def splash(path):
    # Pip on a dusk purple disc, clear around it, so the splash sits on the theme's own background in light and dark.
    SS=4; size=1024; W=size*SS
    im=Image.new('RGBA',(W,W),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse([0,0,W-1,W-1],fill='#B4A8CC')
    s=640*SS/200; o=(W-640*SS)/2
    draw_pip(d,o,o,s)
    im.resize((size,size),Image.LANCZOS).save(path)
out=sys.argv[1] if len(sys.argv) > 1 else 'assets'

render(f'{out}/icon.png', 1024, '#B4A8CC', 800)
render(f'{out}/icon-dark.png', 1024, None, 800)
render(f'{out}/adaptive-icon.png', 1024, None, 640)
mono(f'{out}/adaptive-monochrome.png')
splash(f'{out}/splash-icon.png')
