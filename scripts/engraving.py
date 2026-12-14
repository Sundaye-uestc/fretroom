"""Engrave a single line of guitar TAB in downward page coordinates."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics as met
from reportlab.lib.colors import HexColor
import itertools, math

# Only built-in PDF fonts are needed for the example. Override the aliases
# with registered TrueType fonts for other writing systems.
FONTS = dict(D='Helvetica-Bold', T='Times-Roman', TB='Times-Bold',
             SI='Times-BoldItalic', C='Helvetica', N='Courier')

def size(e,s):return 18 if e["fx"] in ("tie","r") and dict(e["ns"])[s]<10 else 24 if e["fx"] in ("tie","r") else 9 if e['fx']=='x' or dict(e['ns'])[s]<10 else 17.5
def isleg(e):return e['fx'].startswith(('h','p'))
def isbend(e):return e['fx'].startswith('b')
def fstring(e):return min(dict(e['ns']))
def y(st):return 158+(st-1)*32
class Ink:
    def __init__(self,c,white=False):
        self.c=c;self.white=white
        self.bg,self.ink,self.staff,self.dim,self.tag,self.high,self.band,self.mint,self.gold=(['#ffffff','#142536','#758191','#384562','#305274','#201614','#edf3fa','#235274','#863616'] if white else ['#0c2228','#fcfbef','#8aabad','#d1e5e4','#8af1d0','#fcfbef','#163940','#8af1d0','#ffb47a'])
        c.setLineCap(1);c.setLineJoin(1)
    def text(self,x,y,s,sz,key='D',col=None,side='m'):
        key=FONTS.get(key,key)
        c=self.c;c.setFillColor(HexColor(col or self.ink));c.setFont(key,sz)
        dx={'l':0,'m':.5,'r':1}[side]*met.stringWidth(s,key,sz)
        c.drawString(x-dx,-y-sz*(.36 if key!=FONTS['C'] else .33),s)
    def rect(self,x,y,w,h,col=None,r=0):
        c=self.c;c.setFillColor(HexColor(col or self.bg))
        if r:c.roundRect(x,-y-h,w,h,r,stroke=0,fill=1)
        else:c.rect(x,-y-h,w,h,stroke=0,fill=1)
    def line(self,x1,y1,x2,y2,w=2,col=None,knock=False):
        c=self.c
        if knock:self.line(x1,y1,x2,y2,w+3,self.bg)
        c.setStrokeColor(HexColor(col or self.ink));c.setLineWidth(w);c.line(x1,-y1,x2,-y2)
    def cubic(self,x1,y1,x2,y2,x3,y3,x4,y4,w=2.3,col=None,knock=True):
        c=self.c
        if knock:self.cubic(x1,y1,x2,y2,x3,y3,x4,y4,w+3,self.bg,False)
        c.setLineWidth(w);c.setStrokeColor(HexColor(col or self.high));c.bezier(x1,-y1,x2,-y2,x3,-y3,x4,-y4)
    def arrow(self,x,y,down=False,col=None):
        c=self.c;v=-1 if down else 1
        for h,w,clr in [(16,7.6,self.bg),(13,5.7,col or self.high)]:
            p=c.beginPath();p.moveTo(x,-y+(3 if h==16 else 0)*v)
            p.lineTo(x-w,-y-h*v);p.lineTo(x,-y-(h-2.5)*v);p.lineTo(x+w,-y-h*v);p.close()
            c.setFillColor(HexColor(clr));c.drawPath(p,stroke=0,fill=1)
    def wave(self,x,z,y0,w=3.1):
        count=max(2,round((z-x)/17));step=(z-x)/count
        for k in range(count):
            a=x+k*step
            self.cubic(a,y0,a+step*.28,y0-13,a+step*.72,y0+13,a+step,y0,w,self.high,False)
def stems(g,E):
    Y=371
    def stem(e):
        if e['fx']=='rest':return
        x=e['x']; k=e['k'];bot=y(max(dict(e['ns'])))+16
        if k>=0:g.line(x,bot,x,Y,1.85)
        elif k==-1:g.line(x,bot,x,Y-18,2)
        else:pass
        if e['dot']:
            gy=Y-42 if k>1 else Y-28
            g.c.setFillColor(HexColor(g.ink));g.c.circle(x+10,-gy,2.9,fill=1,stroke=0)
    def flags(e):
        for p in range(e['k']):
            x=e['x'];z=Y-p*9
            g.cubic(x,z,x+9,z-6,x+17,z-8,x+16,z-20,2.7,g.ink,False)
    for e in E:stem(e)
    # Keep beams within the local pulse, split at a real gap.
    prev=-5;parts=[]; beats=[]
    for j,e in enumerate(E):
        q=math.floor(e['time']+.06) if e['triplet'] is None else -100-e['triplet']
        if e['k']<=0 or e['fx']=='rest':
            prev=None;continue
        if q!=prev or e['t']-E[j-1]['stop']>.06 or not parts:
            parts.append([])
        parts[-1].append(e);prev=q
    for group in parts:
        if len(group)==1:flags(group[0]);continue
        if group[0]['triplet']!=None:
            g.text((group[0]['x']+group[-1]['x'])/2,Y+10.7,'3',15,'TB',g.tag)
        for p in range(max(e['k'] for e in group)):
            ids=[j for j,e in enumerate(group) if e['k']>p]
            for _,run in itertools.groupby(enumerate(ids),lambda pair:pair[1]-pair[0]):
                idx=[v[1] for v in run]
                x0=group[idx[0]]['x'];x1=group[idx[-1]]['x']
                if x0==x1:
                    direction=1 if idx[0]==0 else -1
                    x1=x0+direction*16
                g.rect(min(x0,x1)-.7,Y-p*9-4.5,abs(x1-x0)+1.4,5.6,g.ink)
    for e,n in zip(E,E[1:]):
        if n['t']-e['stop']>.23 and n['x']-e['xend']>53:
            x=(n['x']+e['xend'])/2
            if n['t']-e['stop']>.8:g.rect(x-10,Y-17,20,6,g.dim)
            else:
                g.c.setFillColor(HexColor(g.dim));g.c.circle(x-6,-Y+24,3.8,fill=1,stroke=0)
                g.cubic(x-6,Y-23,x-5,Y-16,x+6,Y-21,x+7,Y-26,2,g.dim,False)
                g.line(x+7,Y-26,x-2,Y-1,2,g.dim)
def legato(g,E,j):
    e=E[j]; prev=E[j-1] if j else e['prev']
    st=min(set(dict(e['ns'])).intersection(dict(prev['ns'])) or dict(e['ns']))
    x=e['x'];x0=prev['x'] if j else x-66
    if not j:
        g.rect(x0-22,y(st)-14,44,28,g.bg)
        g.text(x0,y(st),'('+str(dict(prev['ns']).get(st,'·'))+')',19,'N',g.dim)
    predB=isbend(prev) or prev['fx'].startswith('r')
    if predB:
        xb=prev.get('returnx',x0+15)+7;xe=x-6
    else:xb=x0+5;xe=x-5
    cy=y(st)-16
    if not predB and (len(prev['ns'])>1 or len(e['ns'])>1 or (not j and st>1)):
        xb=x0+size(prev,st)+2 if j and st in dict(prev['ns']) else x0+15
        xe=x-12
    if xe-xb<20:xb=xe-20
    h=max(9,min(20,(xe-xb)*.185))
    # Place links above their source and destination. Keep technique letters above the entire staff.
    g.cubic(xb,cy,xb+(xe-xb)*.25,cy-h*1.30,xe-(xe-xb)*.25,cy-h*1.30,xe,cy,2.25,g.high)
    mx=(xb+xe)*.5
    ty=cy-h-15 if st==1 else y(1)-34
    if st>1 and not predB and j and fstring(prev)==1 and x-x0<65:mx+=5
    if st>1 and not predB and j and fstring(prev)>1 and fstring(e)>1 and (xe-xb)>45:ty=y(1)-34
    g.rect(mx-11,ty-11,22,22,g.bg,3)
    g.text(mx,ty,e['fx'][0].upper(),21,'TB',g.tag)

def bend_label(fx):
    return '¾' if 'b¾' in fx else '2' if 'b2' in fx else '1½' if 'b1½' in fx else 'full' if '1' in fx else '½' if '½' in fx else '¼'
def bends(g,E,j,i):
    e=E[j]; x=e['x'];fx=e['fx']; nx=e['next'];dest=E[j+1] if j+1<len(E) else None
    st=e['ns'][0][0]; oy=y(st)
    start=x+size(e,st)+2
    pull=dest and isleg(dest) and j+1<len(E)
    right=nx-(size(dest,fstring(dest))+7 if dest else 1)
    if pull:right=nx-max(52, (nx-x)*.44)
    if dest and dest['fx'].startswith(('/','↓')):
        right=min(right, x+max(47,(nx-x)*.5))
    h=87 if '1' in fx or '2' in fx else 91 if '¾' in fx else 96 if '½' in fx else 103
    if fx.startswith('r'):
        right=min(start+47,right)
        baseH=(98 if j and '¾' in E[j-1]['fx'] else 103 if j and 'b½' in E[j-1]['fx'] else 110 if j and '¼' in E[j-1]['fx'] else 94)
        if fx.startswith('rb'):baseH=103 if 'b½' in fx else 110 if '¼' in fx else 94
        if fx.startswith('rb') and e.get('pre'):
            # The string is already under tension at the first attack. Draw
            # a plumb arrow on the actual fret, then its curved release.
            g.line(x,oy-16,x,baseH+6,2.8,g.high,True)
            label=bend_label(fx)
            g.text(x,baseH-22,label,22 if label=='full' else 25,'T',g.high)
            last=max(x+40,min(x+89,x+(nx-x)*.54,right-2))
            if dest and dest['fx'].startswith(('/','↓')):last=min(last,x+58)
            ghost=(last-x>=55 and nx-last>52 and not (dest and dest['fx'].startswith(('/','↓'))))
            target_y=oy-17 if ghost else oy-2
            g.cubic(x+1,baseH,x+(last-x)*.62,baseH,last,target_y-37,last,target_y-7,2.55,g.high)
            g.arrow(x,baseH-2)
            g.arrow(last,target_y,True)
            if ghost:
                fret=e['ns'][0][1]
                wide=18 if fret<10 else 24
                g.rect(last-wide,oy-13,2*wide,26,g.bg)
                g.text(last,oy,f'({fret})',20,'D',g.dim)
                a=x+size(e,st)+2;b=last-wide+3
                g.cubic(a,oy+8,a+6,oy+22,b-6,oy+22,b,oy+8,1.8,g.high)
            return last+wide if ghost else last
        g.cubic(x,baseH,x+19,baseH,right,oy-40,right,oy-9)
        if fx.startswith('rb'):
            g.text(x+12,baseH-22,'pick',17,'C',g.gold)
            g.line(x-8,baseH,x+1,baseH,2.3,g.high)
        elif not j:g.line(x-17,baseH,x+2,baseH,2.2,g.high)
        g.arrow(right,oy-2,True)
        return right
    width=max(33,right-start)
    take=('r' in fx)
    starty=oy-3
    peak=start+min(93,width*(.55 if take else .9))
    if take:peak=min(peak,right-14)
    if 'b2' in fx and peak-start>=42:
        a=start+(peak-start)*.41
        g.cubic(start,starty,a-7,starty,a,h+40,a+3,h+38,2.5)
        g.cubic(a+3,h+38,peak-4,h+36,peak,h+24,peak,h+9,2.5)
    else:g.cubic(start,starty,peak-5,starty,peak,h+34,peak,h+9,2.6)
    if take:
        xhold=max(peak,right-min(60,width*.43))
        if xhold>peak+2:g.line(peak,h+6,xhold,h+6,2.1,g.high)
        g.cubic(xhold,h+6,right-3,h+7,right,oy-29,right,oy-9,2.5)
        if xhold>peak+2:g.line(peak+1,h+6,xhold+2,h+6,2.4,g.high)
        g.arrow(right,oy-1,True)
    if 'hold_until' in e:
        until=next(z for z in E if z['index']==e['hold_until'])
        far=until['x']
        if until['fx']=='rb½' and fx=='b1':
            g.line(peak,h+7,far-80,h+7,2.1,g.high)
            g.cubic(far-80,h+7,far-57,h+7,far-36,103,far-11,103,2.1,g.high,False)
        else:g.line(peak,h+7,far,h+7,2.1,g.high)
    elif dest and (dest['fx']=='top' or dest['fx']=='r'):g.line(peak,h+7,nx,h+7,2.2,g.high)
    g.arrow(peak,h-1)
    sym=bend_label(fx)
    g.text(peak,h-17,sym,21 if sym=='full' else 23,'T',g.high)
    return right if take else peak

def slide(g,E,j):
    """A slur, diagonal and italic sl. identify a single picked, fretted slide."""
    e=E[j];fx=e['fx'].rstrip('~');x=e['x']
    if fx in ('/','↓') and j:
        prev=E[j-1];a0=prev['x']
        pairs=[st for st,f in e['ns'] if st in dict(prev['ns']) and dict(prev['ns'])[st]!=f]
        assert pairs, (e['t'],prev['ns'],e['ns'])
        sign=1 if fx=='/' else -1
        for st in pairs:
            start=a0+size(prev,st)+2
            if prev['fx'].startswith('r') or isbend(prev):start=min(x-size(e,st)-18,max(start,prev.get('returnx',start)+5))
            end=x-size(e,st)-2
            assert end-start>=14,(prev['t'],e['t'])
            # A very large space can occur across a held note. Keep the slope legible.
            start=max(start,end-77)
            g.line(start,y(st)+sign*8.7,end,y(st)-sign*8.7,3.5,g.high,True)
        # Arcs above the topmost moving voice, technique in the lane above the staff.
        a=a0+5; b=x-5
        if prev['fx'].startswith(('b','r')):
            a=min(b-36,max(a,prev.get('returnx',a)+6))
        span=b-a
        high=min(pairs)
        if len(prev['ns'])>1 or len(e['ns'])>1:
            high=min(high,fstring(e),fstring(prev))
        cy=y(high)-16
        rise=max(11,min(22,span*.215))
        g.cubic(a,cy,a+.225*span,cy-1.31*rise,b-.225*span,cy-1.31*rise,b,cy,2.5,g.high)
        tx=(a+b)/2;ty=cy-rise-16 if high==1 else 122
        g.rect(tx-16,ty-12,32,24,g.bg,3)
        g.text(tx,ty,'sl.',22,'SI',g.tag)
        return
    for s,f in e['ns']:
        yy=y(s)
        if fx.startswith(('↗','↙')):
            side=1 if fx.startswith('↗') else -1
            b=x-size(e,s)-3
            a=max(69,b-32, E[j-1]['x']+size(E[j-1],s)+2 if j and s in dict(E[j-1]['ns']) else 0)
            g.line(a,yy+10*side,b,yy-7*side,3.4,g.high,True)
        else:
            a=x+size(e,s)+2
            b=min(1245,a+32,e['next']-size(E[j+1],s)-3 if j+1<len(E) and s in dict(E[j+1]['ns']) else 1245)
            g.line(a,yy-7,b,yy+10,3.4,g.high,True)
        if s==fstring(e):
            tx=(a+b)*.5;ty=123 if not fx.startswith(('h','p')) else 111
            if not isbend(e):g.text(tx,ty,'sl.',19,'SI',g.tag)
