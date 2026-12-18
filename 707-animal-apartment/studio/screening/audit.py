"""Audit a screening print, timing, non-overlapping source frames, cost log and short holds."""
import hashlib, csv, json, re, subprocess as sp, sys
import numpy as np, soundfile as sf
from pathlib import Path as P
from collections import Counter
def sha(p):return hashlib.sha256(P(p).read_bytes()).hexdigest()
def read(p):
    with open(p,encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def save(p,rows):
    with open(p,'w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def probe(p):
    return json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(p)]))['streams']
def real(p):return float(re.search(r'([\d.]+) real',P(p).read_text())[1])
d=P('screening')/sys.argv[1]
timeline=read(d/'timeline.csv')
movie=d/'707-trial.mp4'
log=(d/'qc.log').read_text()
hold=[list(map(float,l)) for l in re.findall(r'freeze_start: ([\d.]+)[^\n]*\n[^\n]+freeze_duration: ([\d.]+)[^\n]*\n[^\n]+freeze_end: ([\d.]+)',log)]
assert len(hold)==log.count('freeze_start:')
def where(t):
    return next(r['shot'] for r in timeline if int(r['start_30'])<=round(t*30)<int(r['end_30']))
save(d/'holds.csv',[dict(shot=where(t),start_s=t,span_s=length,end_s=b) for t,length,b in hold])
print(len(hold),max(i[1] for i in hold))
assert 'black_start:' not in log
I=float(re.findall(r'I:\s+([-\d.]+) LUFS',log)[-1])
peak=float(re.findall(r'Peak:\s+([-\d.]+) dBFS',log)[-1])
assert -20<=I<=-12 and peak<=-1
budget=Counter()
usage=Counter()
for r in timeline:
    budget[r['review']]+=int(r['end_30'])-int(r['start_30'])
    usage[r['original_hash']]+=int(r['end_30'])-int(r['start_30'])
assert sum(budget.values())==3690
assert set('S%02d'%i for i in range(1,37))=={r['shot'][:3] for r in timeline}
for p in (movie,d/'clean.mp4'):
    v,a=probe(p)
    assert v['avg_frame_rate']=='30/1' and int(v['nb_read_frames'])==3690
    assert a['sample_rate']=='48000'
    assert all(abs(float(c['start_time']))<.001 and abs(float(c['duration'])-123)<.001 for c in [v,a])
    pts=np.array([float(j.split(',')[0]) for j in sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','frame=best_effort_timestamp_time','-of','csv=p=0',str(p)],text=True).splitlines() if re.match(r'^\d',j)])
    assert len(pts)==3690 and max(abs(pts-np.arange(3690)/30))<.001
ot=(d/'otio-check.txt').read_text()
assert ot.count('IN BOUNDS')==ot.count('MEDIA EXISTS')==len(timeline)+4
fx=sf.read(d/'拟音.wav')[0].reshape(3690,1600)
mix=sf.read('screening/print.wav')[0]
stems=sum(sf.read(d/(s+'.wav'))[0] for s in ('角色','拟音','配乐','环境'))
assert abs(stems-mix).max()<1e-6
aac=np.frombuffer(sp.check_output(['ffmpeg','-v','error','-i',str(movie),'-map','0:a','-ar','48000','-ac','1','-f','f32le','-']),dtype='<f4')[:len(mix)]
corr=np.corrcoef(aac,mix)[0,1]
assert corr>.98
checks=[]
for hit in [2262,2285,2317,3364,3387,3419]:
    assert abs(fx[hit]).max()>.06 and abs(fx[hit-1]).max()<.005
    data=aac.reshape(-1,1600)
    hit_aac=next(f for f in range(hit-1,hit+2) if np.max(abs(data[f]))>.048)
    checks.append(dict(picture_frame=hit,foley_frame=hit,aac_frame=hit_aac,offset=hit_aac-hit))
save(d/'hits.csv',checks)
media=P('local-media')
records=[]
def item(part,p,enc,run):
    meta=probe(p)[0]
    assert meta['avg_frame_rate']=='24/1' and int(meta['nb_read_frames'])>0
    key=sha(p)
    records.append(dict(part=part,file=str(p),frames24=int(meta['nb_read_frames']),encode_sec=enc,render_sec=run,used_frames30=usage.get(key,0),sha256=key))
for p in sorted(media.glob('*.mp4')):
    stem=p.stem.split('-')[1]
    if stem=='707':stem='infer'
    elif p.stem.startswith('S23-713'):stem='dog713'
    item('initial',p,0.,real(media/(stem+'.log')))
for r in read(media/'second/timing.csv'):
    item('second',media/'second'/r['name'],float(r['prompt_encoder_s']),float(r['render_s']))
for part in ['actA','actB','voice']:
    for p in sorted((media/part).glob('*.receipt.json')):
        rec=json.loads(p.read_text()); f=media/(rec['job']['out']+'.mp4')
        assert sha(f)==rec['sha256']
        item(part,f,rec.get('encode',0.),rec['render'])
assert len(set(x['sha256'] for x in records))==len(records)
assert sum(x['used_frames30'] for x in records)==3690
save(d/'generated.csv',records)
enc=sum(r['encode_sec'] for r in records)+sum(real(media/(f+'.log')) for f in ['encode','encode2','encode23'])+json.loads((media/'second/soft-710-65.json').read_text())['encode']
render=sum(r['render_sec'] for r in records)
report=dict(movie_sha256=sha(movie),duration=123,frames=3690,segments=len(timeline),used_sources=len(usage),select_s=round(budget['select']/30,3),provisional_s=round(budget['provisional']/30,3),temp_segments=sum(r['review']=='provisional' for r in timeline),holds=len(hold),hold_sum_s=round(sum(h[1] for h in hold),2),longest_hold_s=round(max(h[1] for h in hold),3),black_spans_ge_200ms=0,LUFS=I,dBTP=peak,corr_AAC_PCM=round(corr,6),source_count=len(records),source_s=round(sum(r['frames24'] for r in records)/24,3),encode_s=round(enc,3),render_s=round(render,3),currency='CNY',incremental_local_inference_fee=0)
(d/'qc.json').write_text(json.dumps(report,indent=2))
print(report)
