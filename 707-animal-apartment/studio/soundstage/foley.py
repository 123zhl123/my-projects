"""《等电梯》排演用音效。各触点以画面帧标记，允许逐条重定位。"""
from pathlib import Path
import csv, argparse, hashlib, json, math, subprocess, re
import numpy as np
import soundfile as sf

BASE = Path(__file__).resolve().parents[1]
p = argparse.ArgumentParser()
p.add_argument('out', type=Path)
p.add_argument('--retime', type=Path, help='CSV with event_id and frame, in global timeline frames')
p.add_argument('--edits', type=Path, help='Optional JSON containing mute and gain_db event maps for screening')
args = p.parse_args()
edits = json.loads(args.edits.read_text()) if args.edits else {}
D = args.out.resolve()
D.mkdir(parents=True, exist_ok=False)
def csvin(f):
    with open(f,encoding='utf-8-sig') as stream:
        return list(csv.DictReader(stream))
shots = csvin(BASE/'preprod/shotplan.csv')
N = int(shots[-1]['out_frame'])*1600
SR = 48000
TAU = math.tau
voice, rate = sf.read(BASE/'lab/table-read-v2.wav',dtype='float32')
assert rate==SR and voice.shape==(N,)
adjust = {}
if args.retime:
    for row in csvin(args.retime):
        key = row['event_id']
        assert key not in adjust
        adjust[key] = int(row['frame'])
rng = np.random.default_rng(707)
events = []
bus = np.zeros(N, dtype='float64')
def axis(d):
    return np.arange(round(d*SR))/SR
def unit(x):
    return x / max(np.max(abs(x)),1e-9)
def noise(t,band):
    spacing = max(1,round(SR/(2*band)))
    grid = np.arange(0,len(t)+spacing,spacing)
    return unit(np.interp(np.arange(len(t)),grid,rng.normal(size=len(grid))))
def add(t0,name,x,peak,reflections=1):
    i = f'FX{len(events)+1:03d}'
    peak += edits.get('gain_db',{}).get(i,0)
    orig = round(30*t0)
    frame = adjust.pop(i,orig)
    k = frame*1600
    x = unit(x)*10**(peak/20)
    assert k>=0 and k+len(x)<=N,(name,frame)
    shot = next(r['shot_id'] for r in shots if int(r['in_frame'])<=frame<int(r['out_frame']))
    events.append([i,shot,name,orig,frame,'%.4f'%(frame/30),peak,frame-orig])
    if i in edits.get('mute',[]): return
    for shift,gain in [(0,1),(659,.13*reflections),(1043,.072*reflections),(1591,.045*reflections),(2401,.023*reflections)]:
        a=k+shift
        if a<N:
            bus[a:a+len(x)] += x[:N-a]*gain
def modes(t,hz,decay,weights):
    return sum(w*np.sin(TAU*f*t)*np.exp(-t/d) for f,d,w in zip(hz,decay,weights))
def hit(at,kind,db,pitch=1):
    if kind=='软垫':
        t=axis(.38)
        env=(1-np.exp(-t/.012))*np.exp(-t/.052)
        cloth=noise(t,1230)+.36*noise(t,4180)+1.1*noise(t,324)
        x=cloth*env+.088*np.sin(TAU*106*t*pitch)*env
        add(at,kind,x,db,.45)
        return
    f,d,w,cut,rasp = {
        '木板':([108,188,326,534],[.081,.063,.041,.021],[.78,.84,.69,.24],4300,.72),
        '录音':([188,326,534,1070],[.063,.036,.029,.014],[.16,.72,.58,.19],3200,.51),
        '落爪':([126,240,315],[.041,.028,.015],[.45,.5,.3],4200,1.3),
        '人脚步':([77,144,225],[.09,.08,.039],[1,.6,.32],1200,.37),
        '球':([266,472,754],[.04,.022,.013],[.63,.83,.27],3800,.55),
        '柜门':([156,285,570],[.054,.043,.014],[.76,.68,.48],4600,.8),
        '滚筒':([80,130,238,716],[.084,.087,.09,.061],[.61,.92,.47,.15],1430,.65),
        '门闩':([208,540,1210],[.052,.03,.018],[.31,.46,.32],7750,1.15)
    }[kind]
    t=axis(.46)
    x=modes(t*pitch,f,d,w)
    x += rasp*noise(t,cut)*np.exp(-t/(.049 if kind=='软垫' else .015))
    x += .55*noise(t,cut/3)*np.exp(-t/.046)
    add(at,kind,x*(-np.expm1(-t/.0009)),db)
def triple(frame,kind,db):
    for off,v,pitch in [(0,0,1),(8,-1.8,.971),(21,.3,1.022)]:
        hit((frame+off)/30,kind,db+v,pitch)
def ring(at,kind,base,db):
    t=axis(1.48 if kind=='电梯' else .56)
    if kind=='电梯':
        x=modes(t,np.array([1,2.005,2.49,4.11])*base,[.29,.25,.13,.092],[1,.25,.19,.044])
    else:
        x=modes(t,np.array([1,1.72,2.33,3.055])*base,[.085,.113,.11,.046],[1,.66,.22,.11])
        x += .54*noise(t,8000)*np.exp(-t/.009)
    add(at,kind,x*(-np.expm1(-t/.002))*(1-np.exp((t-len(t)/SR)/.03)),db,1.4)
def rustle(at,kind,dur,db,cut=2500):
    t=axis(dur)
    x=(.9*noise(t,cut)+noise(t,cut/4)+.31*noise(t,5900))
    env=np.sin(np.pi*t/dur)**1.2*(.78+.65*noise(t,15))
    add(at,kind,x*env,db)
def walk(start,offsets,db,far=False):
    for j,dt in enumerate(offsets):
        hit(start+dt,'人脚步' if far else '落爪',db[j],rng.uniform(.87,1.17))
        if not far and j%2==0:
            rustle(start+dt+.042,'爪尖轻擦',.086,db[j]-6,6500)
def bell(at,db):
    ring(at,'电梯',831,db)
    ring(at+.405,'电梯',659,db-1)
def tag(at,db):
    t=axis(.34)
    for shift,level in [(0,0),(.083,-3.5)]:
        pitch=1.025 if shift else 1
        x=modes(t*pitch,[1727,2357,3624,4917],[.031,.049,.036,.016],[.33,.27,.39,.24])
        x+=noise(t,8280)*np.exp(-t/.012)*2.6
        add(at+shift,'铜牌',x*(-np.expm1(-t/.0005)),db+level+1)
def floor():
    x=np.zeros(N)
    for rate,amt in [(75,.47),(240,.77),(870,.49),(2400,.31),(9400,.18)]:
        for k in range(0,N,SR):
            v=noise(axis(1),rate)
            if k: v[:800]=np.linspace(0,1,800)*v[:800]+(1-np.linspace(0,1,800))*prev
            prev=v[-1]
            x[k:k+SR]+=amt*v
    t=np.arange(N)/SR
    x*=.8+.1*np.sin(TAU*t/13)+.11*np.sin(TAU*t/34.1)
    x+=.052*np.sin(TAU*t*100+.042*np.sin(t*1.74))
    x*=np.minimum(1,t/.055)*np.minimum(1,(N/SR-t)/.67)
    return x*(10**(-49/20)/np.std(x))
# 声音线索第一次从木板下传来，第二次由手机播放
triple(2,'木板',-10.5)
walk(.98,[0,.31,.65,.99],[-27,-30,-28,-32])
tag(1.66,-37)
rustle(3.35,'领巾',.39,-33)
hit(4.88,'落爪',-24)
tag(7.04,-38)
triple(282,'录音',-16)
ring(10.43,'手机',943,-33)
rustle(11.14,'拖鞋',.42,-28)
hit(13.95,'落爪',-25)
walk(16.56,[0,.18,.39,.56,.75,.94],[-25,-23,-23,-25,-27,-32])
rustle(18.44,'柜门轻擦',.61,-28,1040)
hit(19.36,'柜门',-22)
ring(19.68,'瓷碗',1102,-28)
rustle(22.05,'球滚',1.63,-26,910)
for j,(a,db) in enumerate([(22.19,-22),(22.54,-25),(22.78,-29),(22.95,-34),(24.09,-27)]):
    hit(a,'球',db,1+j*.032)
walk(25.08,[0,.10],[-20,-25])
rustle(28.42,'鼻息',.49,-32,1670)
walk(29.02,[0,.25],[-27,-30])
rustle(31.45,'呵欠换气',.93,-30,1410)
hit(33.24,'落爪',-29)
rustle(33.31,'球滚',.73,-28,800)
hit(34.04,'球',-15)
triple(1050,'录音',-18)
hit(36.22,'落爪',-27)
# 洗衣机逐渐降速，机身撞击和筒声同时减弱
t=axis(7.68)
turn=TAU*(2.8*t-.167*t**2)
motor=(.18*np.sin(40*turn)+.08*np.sin(77*turn)+noise(t,600))*(.69+.26*np.cos(turn))
add(39.01,'洗衣机降速',motor*np.sin(np.pi*t/7.68)**.56,-29)
for at,db in [(39.25,-16),(39.92,-18),(42.22,-25),(43.14,-28),(44.23,-31),(45.49,-34)]:
    hit(at,'滚筒',db,.8+(.05*(45-at)))
walk(41.37,[0,.15,.31,.59,.81],[-27,-23,-23,-25,-32])
hit(46.5,'门闩',-26)
tag(47.29,-34)
rustle(50.59,'领巾',.51,-35)
walk(55.9,[0,.34,.67,.95,1.3],[-31,-31,-27,-29,-32])
tag(57.48,-33)
hit(58.48,'门闩',-23)
rustle(58.52,'开门',.65,-27,1140)
hit(59.24,'柜门',-20,.75)
hit(59.32,'门闩',-28)
rustle(61.32,'趴下',.94,-25,1170)
hit(62.11,'落爪',-23,.78)
# 先走过一位邻居，然后听到与片头同音色的铜牌
bell(63.55,-24)
rustle(64.21,'电梯门',1.06,-29,1060)
rustle(64.56,'抬头',.39,-32)
walk(65.39,[0,.49,.99,1.49,2.01,2.52,3.05,3.58],[-31,-26,-23,-22,-24,-27,-31,-35],True)
rustle(68.87,'放下鼻子',.60,-27,1300)
hit(69.42,'落爪',-28,.81)
tag(70.87,-27)
tag(71.55,-24)
rustle(71.79,'侧头',.52,-28)
hit(72.73,'落爪',-30)
triple(2242,'木板',-10.5)
hit(78.07,'门闩',-23)
rustle(78.12,'门推开',.59,-25,1340)
tag(78.61,-29)
rustle(81.28,'左右张望',.55,-29)
walk(84.09,[0,.31,.56],[-29,-26,-28])
tag(85.93,-35)
rustle(87.17,'回头',.44,-28,1400)
hit(88.26,'木板',-16)
tag(90.58,-33)
rustle(94.07,'前爪掩鼻',.45,-25,1700)
walk(96.32,[0,.36,.69],[-29,-27,-30])
rustle(100.49,'嗅闻',.25,-29)
rustle(100.85,'嗅闻',.20,-32)
rustle(101.36,'埋头',.46,-28)
# 最后一轮让同节奏的布声完整露出，再进对白
rustle(104.34,'叼垫角',.64,-25,2470)
for at,d,db in [(104.97,.72,-28),(105.57,1.19,-26),(107.13,.86,-25),(107.91,.46,-28),(108.50,.42,-31)]:
    rustle(at,'拖垫子',d,db,1420)
    hit(at+.03,'落爪',db-1)
rustle(110.98,'推平垫角',.63,-26)
triple(3382,'软垫',-20)
rustle(116.42,'蜷身',1.02,-28)
tag(117.15,-35)
hit(117.54,'软垫',-28)
bell(120.14,-28)
rustle(120.63,'耳尖',.27,-36)
t=axis(3.76)
phase=TAU*(24*t+.38*np.sin(TAU*.73*t))
purr=(np.sin(phase*4)+.61*np.sin(phase*5)+.36*np.sin(phase*7)+noise(t,627))
purr*=.72+.25*np.sin(t*3.6)+.18*noise(t,8)
add(119.2,'呼噜',purr*np.sin(np.pi*t/3.76)**.72,-32)
assert not adjust,adjust
room=floor()
mix=bus+room+voice
assert abs(mix).max()<1
with (D/'events.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f)
    w.writerow(['event_id','shot','event','plan','frame','seconds','dry_peak_dBFS','shift_frames'])
    w.writerows(sorted((e for e in events if e[0] not in edits.get('mute',[])),key=lambda x:x[4]))
report={'rate':SR,'frames':N//1600,'samples':N,'events':len(events),'source':'lab/table-read-v2.wav','music':False,'files':{}}
if args.edits:
    report['events']-=sum(e[0] in edits.get('mute',[]) for e in events)
    report['edits']=edits
for label,x in [('room',room),('foley',bus),('mix',mix)]:
    dst=D/(label+'.wav')
    sf.write(dst,x,SR,subtype='PCM_24')
    report['files'][dst.name]={'sha256':hashlib.sha256(dst.read_bytes()).hexdigest(),'peak':round(20*math.log10(abs(x).max()),2)}
def run(cmd):
    return subprocess.run(['ffmpeg','-nostats','-hide_banner','-nostdin']+list(map(str,cmd)),capture_output=True,text=True,check=True).stderr
run(['-i',D/'mix.wav','-c:a','aac','-b:a','160k','-movflags','+faststart','-metadata','title=707 等电梯 · 声音预演，非定稿',D/'707-radio.m4a'])
for src in ['mix.wav','707-radio.m4a']:
    log=run(['-i',D/src,'-af','ebur128=peak=true','-f','null','-']).split('Summary:')[-1]
    m=float(re.search(r'I:\s+(-?[.0-9]+) LUFS',log)[1])
    peak=float(re.search(r'Peak:\s+(-?[.0-9]+) dBFS',log)[1])
    report[src]={'LUFS':m,'dBTP':peak}
    if not (-20<=m<=-12 and peak<=-1):
        raise ValueError(log)
# 顺序为木板、手机、揭晓、软垫，剪掉无关场次，保留各段原始响度
a=np.concatenate([bus[round(i*SR):round(j*SR)] for i,j in [(0,.96),(9.12,10.26),(74.4,76.7),(112.4,114.2)]])
sf.write(D/'motif.wav',a,SR)
(D/'qc.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
print(report)
