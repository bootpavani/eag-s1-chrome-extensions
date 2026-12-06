# Builds the video frames from the captures in ./cap. Fonts: Poppins Bold + Inter Medium (change the paths below if needed).
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os, sys
C='cap'; F='frames'; os.makedirs(F,exist_ok=True)
W,H=1920,1080; WX,WY,WW,WH=160,40,1600,900; TB=56   # browser window
bold=ImageFont.truetype('/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf',40)
med=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Medium.otf',24)
small=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Medium.otf',22)

def bg():
    im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im)
    for y in range(H):
        t=y/H; c=(int(30+20*t),int(27+10*t),int(75+30*t)); d.line([(0,y),(W,y)],fill=c)
    return im

def shadow(im,box,r,blur=30,off=14,alpha=110):
    sh=Image.new('RGBA',(W,H),(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle((box[0],box[1]+off,box[2],box[3]+off),r,fill=(0,0,0,alpha))
    im.paste(sh.filter(ImageFilter.GaussianBlur(blur)),(0,0),sh.filter(ImageFilter.GaussianBlur(blur)))

def cursor(d,x,y,s=1.6):
    pts=[(0,0),(0,26),(7,20),(12,31),(17,29),(12,18),(21,18)]
    p=[(x+a*s,y+b*s) for a,b in pts]; d.polygon(p,fill='white',outline='black',width=2)

def frame(site, popup=None, caption=None, cur=None, popcur=None, name='f'):
    im=bg().convert('RGBA')
    shadow(im,(WX,WY,WX+WW,WY+TB+WH),18)
    mask=Image.new('L',(WW,TB+WH),0); ImageDraw.Draw(mask).rounded_rectangle((0,0,WW,TB+WH),18,fill=255)
    win=Image.new('RGBA',(WW,TB+WH),(241,243,244,255)); d=ImageDraw.Draw(win)
    for i,c in enumerate([(255,95,87),(254,188,46),(40,200,64)]): d.ellipse((20+i*26,20,36+i*26,36),fill=c)
    d.rounded_rectangle((120,11,WW-120,45),17,fill='white'); d.text((146,15),'fungames.example',font=med,fill=(60,64,67))
    ic=Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../play-break-buddy/icons/icon48.png')).convert('RGBA').resize((30,30)); win.paste(ic,(WW-82,13),ic)
    [d.ellipse((WW-33,17+k*8,WW-28,22+k*8),fill=(95,99,104)) for k in range(3)]
    s=Image.open(f'{C}/{site}.jpg').convert('RGB').resize((WW,WH),Image.LANCZOS); win.paste(s,(0,TB))
    im.paste(win,(WX,WY),mask)
    if popup:
        p=Image.open(f'{C}/{popup}.png').convert('RGB')
        if p.height>WH-30: p=p.crop((0,p.height-(WH-30),p.width,p.height))
        sc=1.0; p=p.resize((int(p.width*sc),int(p.height*sc)),Image.LANCZOS)
        px=WX+WW-30-p.width; py=WY+TB+4
        shadow(im,(px,py,px+p.width,py+p.height),12,20,8,140)
        m=Image.new('L',p.size,0); ImageDraw.Draw(m).rounded_rectangle((0,0,*p.size),12,fill=255); im.paste(p,(px,py),m)
        if popcur: cursor(ImageDraw.Draw(im),px+popcur[0]*sc,py+popcur[1]*sc)
    d=ImageDraw.Draw(im)
    if cur: cursor(d,WX+cur[0]*1.25,WY+TB+cur[1]*1.25)
    if caption:
        tw=d.textlength(caption,font=bold); bx0=(W-tw)/2-44; bx1=(W+tw)/2+44
        shadow(im,(bx0,955,bx1,1045),45,16,6,120); d=ImageDraw.Draw(im)
        d.rounded_rectangle((bx0,955,bx1,1045),45,fill=(17,24,39,240)); d.ellipse((bx0+26,992,bx0+42,1008),fill=(74,222,128))
        d.text((W/2+10,1000),caption,font=bold,fill='white',anchor='mm')
    im.convert('RGB').save(f'{F}/{name}.jpg',quality=92)

def card(n,name): Image.open(f'{C}/card_{n}.jpg').convert('RGB').save(f'{F}/{name}.jpg',quality=92)

# (name, seconds, fade_in, fade_out)
plan=[]
def add(name,sec,fi=False,fo=False): plan.append((name,sec,fi,fo))
card('title','s01'); add('s01',4.5,True,True)
card('problem','s02'); add('s02',5,True,True)
frame('site','pop_idle','Buddy quietly counts active screen time',name='s03a'); add('s03a',3.5,True)
frame('site','pop_idle','Or start a play break any time with one click',popcur=(250,400),name='s03b'); add('s03b',2.5,False,True)
for i in range(7):
    frame(f'break_{i}',None,"Time's up! A full-screen play break with a real challenge",name=f's04_{i}'); add(f's04_{i}',1.0,i==0)
frame('break_6','pop_break','Videos pause and the countdown shows in the popup',name='s05'); add('s05',4,False,True)
frame('checkin',None,'Back from playing? Tell Buddy what you did',name='s06a'); add('s06a',3,True)
frame('checkin_friend',None,'Played with a friend? That earns double stars',cur=(500,540),name='s06b'); add('s06b',2.2)
frame('checkin_hover',None,'Played with a friend? That earns double stars',cur=(579,370),name='s06c'); add('s06c',1.3)
frame('reward',None,'Stars and a daily streak make playing fun',name='s06d'); add('s06d',3,False,True)
frame('site_after','pop_stars','Stars, streaks and breaks today, all in the popup',name='s07'); add('s07',4.5,True,True)
for i in range(4):
    frame(f'little_{i}',None,'Little kid mode: big pictures, short words, read aloud',name=f's08_{i}'); add(f's08_{i}',1.0,i==0)
frame('little_pin',None,'Grown-ups can end a break early with their PIN',cur=(690,545),name='s08p'); add('s08p',3,False,True)
frame('site_end','pop_settings','Parents set screen time and break length for each child',name='s09'); add('s09',5.5,True,True)
card('outro','s10'); add('s10',5.5,True,True)
with open('plan.txt','w') as f:
    for n,s,a,b in plan: f.write(f'{n} {s} {int(a)} {int(b)}\n')
print(sum(p[1] for p in plan),'seconds,',len(plan),'shots')
