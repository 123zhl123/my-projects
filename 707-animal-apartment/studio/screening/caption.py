"""中国公寓竖屏版。对白、画外提示与片名分层。"""
import csv, sys, subprocess as sp
from pathlib import Path as P
d=P('screening')/sys.argv[1]
out=d/'707-trial.mp4'
ff='lab/boards/ffmpeg-kit/imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-v7.1'
rows=list(csv.DictReader(open('screening/dialogue.csv',encoding='utf-8-sig')))
def stamp(t,ass=False):
    h,m=divmod(t,3600000);m,s=divmod(m,60000);s,ms=divmod(s,1000)
    return f'{h}:{m:02}:{s:02}.{ms//10:02}' if ass else f'{h:02}:{m:02}:{s:02},{ms:03}'
header="""[Script Info]
Title: 等电梯
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.601
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cat,PingFang SC,43,&H00F8FCFF,&H00FFFFFF,&H1A15111B,&H70130C09,-1,0,0,0,100,100,0,0,1,3.3,1.6,2,38,38,227,1
Style: Dog,PingFang SC,43,&H009FE6FF,&H00FFFFFF,&H1A15111B,&H70130C09,-1,0,0,0,100,100,0,0,1,3.3,1.6,2,38,38,227,1
Style: Brand,PingFang SC,24,&H21ECF4FF,&H00FFFFFF,&H800F0906,&H70130C09,-1,0,0,0,100,100,1,0,1,1.3,1,7,39,39,67,1
Style: Info,PingFang SC,30,&H00F1FBFF,&H00FFFFFF,&H631D1006,&H7917120C,-1,0,0,0,100,100,2,0,1,2,1.3,5,42,42,42,1
Style: Title,Songti SC,88,&H00DCF4FF,&H00FFFFFF,&H7B191009,&H6A17120C,-1,0,0,0,100,100,10,0,1,1.5,2,5,40,40,42,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
srt='';events=[]
def add(a,b,style,s):
    events.append(f'Dialogue: 0,{stamp(a,1)},{stamp(b,1)},{style},,0,0,0,,{s}\n')
last=0
for i,r in enumerate(rows,1):
    a,b=int(r['in_ms']),int(r['out_ms'])
    assert last<=a<b<=123000
    srt+=f"{i}\n{stamp(a)} --> {stamp(b)}\n{r['text']}\n\n"
    add(a,b,'Cat' if '猫' in r['role'] else 'Dog',r'{\fad(35,55)}'+r['text'])
    last=b
add(0,119700,'Brand',r'{\fad(120,280)}707  动物合租屋{\fs19\alpha&H40&}   /   AI 试片')
add(0,866,'Info',r'{\pos(360,325)\fs57\fad(55,90)}23:30')
add(9100,10880,'Info',r'{\pos(360,1023)\fad(95,95)}楼下发来的录音')
add(119680,122775,'Title',r'{\pos(365,961)\fad(450,360)}等电梯')
add(119850,122775,'Info',r'{\pos(360,1050)\fs23\alpha&H20&\fad(450,360)}707 动物合租屋   /   AI 试片')
(d/'707.srt').write_text(srt,encoding='utf-8')
(d/'707.ass').write_text(header+''.join(events),encoding='utf-8')
vf='scale=720:1280:flags=lanczos,unsharp=5:5:0.38:3:3:0,ass='+str(d/'707.ass')+',format=yuv420p'
with (d/'burn.log').open('w') as f:
    sp.run([ff,'-v','info','-nostdin','-i',str(d/'clean.mp4'),'-vf',vf,'-c:v','libx264','-preset','fast','-threads','4','-crf','16','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart','-metadata','title=707 动物合租屋 · 等电梯｜内部动态试片',str(out)],stderr=f,check=True)
print(out)
