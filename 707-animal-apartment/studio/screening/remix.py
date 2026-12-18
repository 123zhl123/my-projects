from pathlib import Path as P
import numpy as np,soundfile as sf,csv
from score import make
def wav(p):
    samples,rate=sf.read(p)
    assert rate==48000 and len(samples)==5904000
    return samples
d=P('screening')
make(d)
x=wav('lab/table-read-v2.wav')
# Shift the cat's line after she releases the cushion, preserving cut positions.
a=109*48000;b=111*48000;shift=33*1600
segment=x[a:b].copy()
assert max(abs(x[b:b+shift]))<.0001
x[a:b]=0
x[a+shift:b+shift]=segment
sf.write(d/'dialogue.wav',x,48000,subtype='PCM_24')
lines=list(csv.DictReader(open('preprod/lines-v2.csv',encoding='utf-8-sig')))
for row in lines:
    if row['cue_id']=='S33':
        for k in ('in_ms','out_ms'):row[k]=int(row[k])+1100
with (d/'dialogue.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,fieldnames=lines[0].keys());w.writeheader();w.writerows(lines)
mix=.9*(x+wav(d/'sound02/foley.wav')+wav(d/'sound02/room.wav'))+.92*wav(d/'music.wav')
assert max(abs(mix))<.89
sf.write(d/'print.wav',mix,48000,subtype='PCM_24')
print('peak',abs(mix).max())
