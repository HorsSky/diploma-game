from PIL import Image, ImageDraw, ImageFont, ImageFilter
CAP = {
 'ru': ['Тапай и расти по карьерной лестнице','Акции, недвижимость и бизнес','Вклады и кредиты. Следи за рейтингом','Учись и открывай новые должности','Миссии и награды каждый день','Обгони богатейших людей страны'],
 'uk': ['Тапай і зростай кар’єрними сходами','Акції, нерухомість і бізнес','Вклади та кредити. Стеж за рейтингом','Вчись і відкривай нові посади','Місії та нагороди щодня','Обжени найбагатших людей країни'],
 'en': ['Tap to climb the career ladder','Stocks, real estate and business','Deposits and loans. Watch your credit','Study and unlock better jobs','Missions and rewards every day','Overtake your country’s richest'],
 'es': ['Toca y asciende en tu carrera','Acciones, inmuebles y negocios','Depósitos y préstamos al día','Estudia y logra mejores empleos','Misiones y recompensas diarias','Supera a los más ricos del país'],
 'zh': ['点击赚钱，晋升职场','股票、房产与生意','存款与贷款，信用在线','学习技能，解锁好职位','每日任务，奖励不断','超越全国首富'],
}
names=['1-work','2-invest','3-bank','4-skills','5-goals','6-stats']
def font(lang,size):
    if lang=='zh': return ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',size,index=2)
    return ImageFont.truetype('/usr/share/fonts/opentype/inter/InterDisplay-ExtraBold.otf',size)
def bg(W,H):
    im=Image.new('RGB',(W,H)); px=im.load()
    top=(12,98,70); bot=(8,40,72)
    g=Image.linear_gradient('L').resize((W,H))
    return Image.composite(Image.new('RGB',(W,H),bot),Image.new('RGB',(W,H),top),g)
def wrap(d,t,f,maxw):
    if ' ' not in t: # CJK: split in chars
        lines=[];cur=''
        for ch in t:
            if d.textlength(cur+ch,font=f)>maxw: lines.append(cur);cur=ch
            else: cur+=ch
        return lines+[cur]
    words=t.split();lines=[];cur=''
    for w in words:
        c=(cur+' '+w).strip()
        if d.textlength(c,font=f)>maxw and cur: lines.append(cur);cur=w
        else: cur=c
    return lines+[cur]
def make(lang,dev,i):
    W,H,sw,y0,fs,capy=((1320,2868,1130,430,92,120) if dev=='iphone' else (2064,2752,1900,430,120,100))
    img=bg(W,H); d=ImageDraw.Draw(img)
    f=font(lang,fs)
    lines=wrap(d,CAP[lang][i],f,W-160)
    y=capy
    for ln in lines:
        w=d.textlength(ln,font=f); d.text(((W-w)/2,y),ln,font=f,fill='white'); y+=int(fs*1.18)
    shot=Image.open(f'{lang}-{dev}-{names[i]}.png').convert('RGB')
    sh=int(shot.height*sw/shot.width); shot=shot.resize((sw,sh),Image.LANCZOS)
    r=int(sw*0.06)
    mask=Image.new('L',(sw,sh),0); ImageDraw.Draw(mask).rounded_rectangle((0,0,sw-1,sh-1+r*2),r,fill=255)
    x=(W-sw)//2
    shadow=Image.new('RGBA',(W,H),(0,0,0,0)); ImageDraw.Draw(shadow).rounded_rectangle((x,y0+20,x+sw,y0+sh+20+r),r,fill=(0,0,0,120))
    img=Image.alpha_composite(img.convert('RGBA'),shadow.filter(ImageFilter.GaussianBlur(30))).convert('RGB')
    ImageDraw.Draw(img).rounded_rectangle((x-4,y0-4,x+sw+4,y0+sh+r+4),r+4,fill=((240,200,90) if dev=='iphone' else (255,255,255)))
    img.paste(shot,(x,y0),mask)
    img.save(f'out/{lang}-{dev}-{i+1}.png',optimize=False)
for l in CAP:
    for dev in ('iphone','ipad'):
        for i in range(6): make(l,dev,i)
