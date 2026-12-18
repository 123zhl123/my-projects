"""707 local edit, integer CFR and sample clocks."""
import argparse,csv,hashlib,json,subprocess,re,sys,tempfile
from pathlib import Path
from fractions import Fraction as F
import numpy as np
import soundfile as sf
import opentimelineio as ot

E=Path(__file__).resolve().parent
S=E.parent
P=S/'preprod'
L=S/'lab'
C=E/'cache'
C.mkdir(exist_ok=True)
R=ot.opentime.RationalTime
T=ot.opentime.TimeRange
def span(a,n,r=30): return T(R(a,r),R(n,r))
def rows(p):
    with open(p,encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def write(p,obj): p.write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n')
def table(p,data):
    with p.open('w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(data[0]))
        w.writeheader()
        w.writerows(data)
def sha(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1048576),b''):h.update(b)
    return h.hexdigest()
def key(*a):return hashlib.sha256(str(a).encode()).hexdigest()
def run(*a):
    x=subprocess.run(list(map(str,a)),capture_output=True)
    if x.returncode:raise ValueError(x.stderr.decode(errors='replace')[-800:])
    return x
def ff(*a):return run('ffmpeg','-nostdin','-hide_banner','-xerror',*a)
def check(ok,msg):
    if not ok:raise ValueError(msg)
def probe(p):
    data=json.loads(run('ffprobe','-v','error','-count_frames','-show_streams','-of','json',p).stdout)['streams']
    return {x['codec_type']:x for x in data}
def loud(p):
    log=ff('-i',p,'-vn','-af','loudnorm=print_format=json','-f','null','-').stderr.decode()
    z=json.loads(re.search(r'\{\s*"input_i".*?\}',log,re.S)[0])
    return dict(LUFS=z['input_i'],dBTP=z['input_tp'])
def issues(q):
    return [name for name,v in [('loudness',not -20<=float(q['LUFS'])<=-12),('peak',float(q['dBTP'])>-1)] if v]
def scan(p):
    # Small luma fingerprints, 15 consecutive identical frames also catch loops.
    b=ff('-v','error','-i',p,'-an','-vf','scale=64:36','-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','-').stdout
    x=np.frombuffer(b,np.uint8).reshape(-1,2304)
    freeze=[];black=[];repeat=[]; seen={}; anchor=0
    for i,f in enumerate(x):
        if (f<22).mean()>.98:black.append(i)
        if np.abs(f.astype('i2')-x[anchor]).mean()>0.8:
            if i-anchor>=12:freeze.append([anchor,i])
            anchor=i
        if i>=14:
            k=hashlib.sha256(x[i-14:i+1]).digest()
            if k in seen and i-14-seen[k]>=15 and not repeat:repeat=[seen[k],i-14]
            seen.setdefault(k,i-14)
    if len(x)-anchor>=12:freeze.append([anchor,len(x)])
    return dict(freeze=freeze,black=black,repeat=repeat,frames=len(x),visual_sha256=hashlib.sha256(b).hexdigest())
def timing(p,v,n,rate=30):
    pts=json.loads(run('ffprobe','-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp','-of','json',p).stdout)['frames']
    tb=F(v['time_base'])
    return len(pts)==n and all(abs(int(x['best_effort_timestamp'])*tb-F(i,rate))<=F(1,1000) for i,x in enumerate(pts))
def qc(p,n,size):
    streams=probe(p); v=streams['video'];a=streams['audio']
    q=dict(path=str(p),sha256=sha(p),size=[v['width'],v['height']],expected=list(size),video=v['codec_name'],audio=a['codec_name'],fps=v['avg_frame_rate'],**scan(p),**loud(p))
    q['bounds']=[[t['start_time'],t['duration']] for t in (v,a)]
    q['errors']=issues(q)+[k for k in ('black','freeze','repeat') if q[k]]
    for name,ok in [
        ('aspect',v['width']*size[1]==v['height']*size[0] and v.get('sample_aspect_ratio','1:1')=='1:1'),
        ('resolution',q['size']==list(size)),('format',q['video']=='h264' and q['audio']=='aac' and v['pix_fmt']=='yuv420p' and a['sample_rate']=='48000'),
        ('frame_clock',q['frames']==n and F(q['fps'])==30 and timing(p,v,n)),
        ('sync',all(abs(F(s))<=F(1,1000) and abs(F(s)+F(d)-F(n,30))<=F(1,30) for s,d in q['bounds']))]:
        if not ok:q['errors'].append(name)
    return q
def stamp(ms):
    s,m=divmod(ms,1000)
    return f'{s//3600:02}:{s//60%60:02}:{s%60:02},{m:03}'
def voices(out,shots,n):
    master=L/'table-read-v2.wav'
    x,r=sf.read(master)
    check(r==48000 and x.shape==(n*1600,),'master length')
    report=[];sub=[];end=0;ids=set()
    for i,row in enumerate(rows(P/'lines-v2.csv'),1):
        c=row['cue_id'];sid='S08' if c=='S08b' else c
        a,b,d=[int(row[k]) for k in ('in_ms','out_ms','duration_ms')]
        t=row['text'];p=S/row['voice_file']
        check(c not in ids and end<=a<b and b*48<=len(x) and b-a==d,c+' timing')
        ids.add(c);end=b
        check(re.search('[一-鿿]',t) and '�' not in t and len(t)<=20 and len(t)*1000<=10*d,c+' readability')
        y,h=sf.read(p)
        check(y.ndim==1 and h==24000 and abs(len(y)*1000-d*h)<=h//2,c+' WAV length')
        z=x[a*48:a*48+2*len(y):2]
        corr=float(np.corrcoef(y,z)[0,1])
        check(corr>.95,c+' sync')
        l,u=shots[sid]
        report.append(dict(cue=c,shot=sid,start_sample=a*48,end_sample=b*48,source_samples=len(y),source_rate=h,correlation=round(corr,5),cross_cut=a*30<l*1000 or b*30>u*1000,file=str(p),sha256=sha(p)))
        sub.append(f'{i}\n{stamp(a)} --> {stamp(b)}\n{t}')
    srt='\n\n'.join(sub)+'\n'
    check(srt.strip()==(P/'lines-v2.srt').read_text(encoding='utf-8-sig').strip(),'SRT mismatch')
    (out/'707.srt').write_text(srt)
    table(out/'dialogue.csv',report)
    return dict(count=len(report),master_sha256=sha(master),**loud(master))
def dub(out):
    import sherpa_onnx as so
    m=L/'kokoro-multi-lang-v1_1'
    files=[m/k for k in ('model.onnx','voices.bin','tokens.txt','lexicon-zh.txt')]
    signature=[sha(f) for f in files]+[so.__version__]
    engine=None;log=[]
    for row in rows(P/'lines-v2.csv'):
        t,s,v=[row[k] for k in ('text','voice_sid','speed')]
        pointer=C/(key(signature,t,s,v)+'.sum')
        digest=pointer.read_text() if pointer.exists() else ''
        p=C/(digest+'.wav')
        hit=bool(re.fullmatch('[0-9a-f]{64}',digest)) and p.exists() and sha(p)==digest
        if not hit:
            if engine is None:
                model=so.OfflineTtsKokoroModelConfig(*map(str,files),data_dir=str(m/'espeak-ng-data'),dict_dir=str(m/'dict'),lang='zh')
                engine=so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(kokoro=model,num_threads=2)))
            y=engine.generate(t,sid=int(s),speed=float(v))
            check(len(y.samples)>0,'empty dub')
            tmp=out/'tmp.wav'
            sf.write(tmp,y.samples,y.sample_rate)
            digest=sha(tmp)
            p=C/(digest+'.wav')
            tmp.replace(p)
            index=out/'index.tmp'
            index.write_text(digest)
            index.replace(pointer)
        info=sf.info(p)
        log.append({**row,'candidate':str(p),'sha256':sha(p),'hit':hit,'delta_ms':round(info.duration*1000-int(row['duration_ms']),2)})
    table(out/'dub.csv',log)
    print('cached',sum(x['hit'] for x in log),'/',len(log))


ENC=['-c:v','libx264','-crf','17','-preset','veryfast','-pix_fmt','yuv420p']
def ingest(records,shots,size,out,offsets=None,preview=False):
    selected={};log=[];ids=set();errors=[];used={};pictures=set()
    for row in records:
        sid=row['shot_id'];tid=row['take_id'];pick=row['review']=='use'
        p=(S/row['source_path']).resolve()
        item=dict(shot=sid,take=tid,source=str(p),review=row['review'],status='invalid')
        log.append(item)
        try:
            check(sid in shots and tid and (sid,tid) not in ids,'unknown or duplicate ID')
            ids.add((sid,tid))
            l,u=shots[sid];n=u-l
            h=sha(p);item.update(sha256=h,need=n)
            check(not row['source_sha256'] or row['source_sha256']==h,'hash mismatch')
            v=probe(p)['video']
            rate=F(v['avg_frame_rate']);total=int(v['nb_read_frames'])
            a=int(row['in_frame'] or 0);b=int(row['out_frame'] or total)
            available=int((b-a)*30/rate)
            item.update(fps=str(rate),source_frames=total,width=v['width'],height=v['height'],start=a,stop=b,available30=available,shortage=max(0,n-available))
            check(0<=a<b<=total,'source range')
            check(rate==F(v['r_frame_rate']) and abs(F(v['duration'])*rate-total)<F(1,10),'VFR or duration')
            check((v['width']*size[1]==v['height']*size[0] or (preview and abs(v['width']*size[1]/(v['height']*size[0])-1)<.015)) and v.get('sample_aspect_ratio','1:1')=='1:1','aspect')
            skip=(offsets or {}).get(sid,0)
            lo=a+int(skip*rate/30)
            hi=a+-(-((skip+n)*rate)//30)
            item.update(used_source_interval=[lo,hi],skip30=skip,shortage=max(0,n+skip-available))
            check(available>=n+skip,'short')
            check(timing(p,v,total,rate),'nonuniform source timestamps')
            check(not v.get('side_data_list') or not any(t.get('rotation') for t in v['side_data_list']),'rotation')
            w,height=size
            filt=f'trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS,fps=30:round=down,trim=start_frame={skip}:end_frame={skip+n},setpts=PTS-STARTPTS,scale={w}:{height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad={w}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1'
            dest=C/(key(h,filt,ENC)+'.mp4')
            mark=dest.with_suffix('.hash')
            hit=dest.exists() and mark.exists() and mark.read_text()==sha(dest)
            if not hit:
                temp=out/'slice.mp4'
                ff('-y','-i',p,'-an','-vf',filt,*ENC,temp)
                temp.replace(dest);mark.write_text(sha(dest))
            q=scan(dest)
            item.update(**q,cache_hit=hit,normalized=str(dest),output_sha256=sha(dest),used30=n if pick else 0,usage=f'{n}/{available}')
            check(q['frames']==n and timing(dest,probe(dest)['video'],n),'slice timing')
            check(not any(q[k] for k in ('freeze','black','repeat')),'freeze/black/repeat')
            if pick:
                check(sid not in selected,'multiple picks')
                ranges=used.setdefault(h,[])
                check(all(hi<=left or lo>=right for left,right in ranges),'overlapping source frames')
                check(q['visual_sha256'] not in pictures,'duplicate picture')
                ranges.append((lo,hi))
                pictures.add(q['visual_sha256'])
                selected[sid]=dest
            item['status']='selected' if pick else 'candidate'
        except Exception as e:
            item['error']=str(e)
            if pick or str(e)=='unknown or duplicate ID':errors.append(f'{sid}/{tid} {e}')
    write(out/'takes.json',log)
    return selected,errors
def timeline(out,shots,selected,tracks,n):
    tl=ot.schema.Timeline(name='707')
    video=ot.schema.Track(name='picture',kind=ot.schema.TrackKind.Video)
    tl.tracks.append(video)
    def clip(name,p,length,rate):
        r=span(0,length,rate)
        return ot.schema.Clip(name=name,media_reference=ot.schema.ExternalReference(target_url=p.as_uri(),available_range=r),source_range=r)
    for sid,(a,b) in shots.items():
        video.append(clip(sid,selected[sid],b-a,30) if sid in selected else ot.schema.Gap(name=sid,source_range=span(0,b-a)))
    for name,p in tracks.items():
        track=ot.schema.Track(name=name,kind=ot.schema.TrackKind.Audio)
        track.append(clip(name,p,n*1600,48000) if p else ot.schema.Gap(source_range=span(0,n*1600,48000)))
        tl.tracks.append(track)
    path=str(out/'707.otio')
    ot.adapters.write_to_file(tl,path)
    tl=ot.adapters.read_from_file(path)
    check(all(t.duration().rescaled_to(30).value==n for t in tl.tracks),'OTIO length')
    check([c.range_in_parent().start_time.value for c in tl.tracks[0]]==[a for a,b in shots.values()],'OTIO cuts')
def render(out,shots,selected,tracks,size,name):
    n=list(shots.values())[-1][1]
    lst=out/'clips.txt'
    lst.write_text(''.join(f"file '{selected[k]}'\n" for k in shots))
    sources=[p for p in tracks.values() if p]
    args=[arg for p in sources for arg in ('-i',p)]
    p=out/(name+'.mp4')
    ff('-f','concat','-safe','0','-i',lst,*args,'-filter_complex',
       ''.join(f'[{i+1}:a]' for i in range(len(sources)))+f'amix=inputs={len(sources)}:normalize=0[a]',
       '-map','0:v','-map','[a]','-vf','settb=1/30,setpts=N','-r','30',*ENC,'-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart',p)
    q=qc(p,n,size)
    def thumb(f):
        return np.frombuffer(ff('-v','error','-i',f,'-an','-vf','scale=32:18','-pix_fmt','gray','-f','rawvideo','-').stdout,np.uint8).reshape(-1,576).astype('i2')
    full=thumb(p)
    q['cut_MAE']={}
    for sid,(a,b) in shots.items():
        ref=thumb(selected[sid])
        diff=np.abs(full[[a,b-1]]-ref[[0,-1]]).mean(axis=1)
        q['cut_MAE'][sid]=diff.tolist()
        if max(diff)>4:q['errors'].append('cut '+sid)
    return q
def plan():
    shots={};n=0
    for row in rows(P/'shotplan.csv'):
        sid=row['shot_id'];a,b=int(row['in_frame']),int(row['out_frame'])
        check(sid not in shots and a==n and b>a,'plan '+sid)
        shots[sid]=(a,b);n=b
    return shots,n
def localize(out,tracks,start,end,core,name):
    first,last=start*1600,end*1600
    meta=dict(core_frames=core,actual_frames=[start,end],source_stems={},cuts=[],cues=[])
    for k,p in tracks.items():
        if p is None:continue
        meta['source_stems'][k]=dict(path=str(p),sha256=sha(p))
        with sf.SoundFile(p) as src:
            src.seek(first)
            audio=src.read(last-first,always_2d=True)
            for edge,index in [('head',first),('tail',last)]:
                if 0<index<len(src):
                    src.seek(index-1)
                    peak=float(abs(src.read(2)).max())
                    if peak>.001:meta['cuts'].append(dict(track=k,edge=edge,boundary_peak=peak))
        tracks[k]=out/(k+'.wav')
        sf.write(tracks[k],audio,48000,subtype='FLOAT')
    subtitles=[]
    for cue in rows(P/'lines-v2.csv'):
        a,b=int(cue['in_ms'])*48,int(cue['out_ms'])*48
        if b<=first or a>=last:continue
        left,right=max(0,a-first),min(last,b)-first
        clipped=dict(cue=cue['cue_id'],start_sample=left,end_sample=right,
                     lost_head=max(0,first-a),lost_tail=max(0,b-last),
                     needed_pre=max(0,(core[0]*1600-a+1599)//1600) if a<core[0]*1600<b else 0,
                     needed_post=max(0,(b-core[1]*1600+1599)//1600) if a<core[1]*1600<b else 0)
        meta['cues'].append(clipped)
        ms1,ms2=round(F(left,48)),round(F(right,48))
        if ms2>ms1:
            subtitles.append(f"{len(subtitles)+1}\n{stamp(ms1)} --> {stamp(ms2)}\n{cue['text']}")
    (out/(name+'.srt')).write_text('\n\n'.join(subtitles)+'\n')
    return meta

def build(args,out):
    shots,n=plan()
    partial=getattr(args,'span',None)
    no_music=getattr(args,'no_music',False)
    refs=out/'full-reference' if partial else out
    refs.mkdir(exist_ok=True)
    d=voices(refs,shots,n)
    tracks={'dialogue':L/'table-read-v2.wav','room':None,'foley':None,'music':None}
    errors=[]
    for name in tracks:
        p=getattr(args,name)
        if p:
            if args.mode=='final' and name=='dialogue' and sha(p)==d['master_sha256']:errors.append('rehearsal dialogue')
            info=sf.info(p)
            check(info.frames==n*1600 and info.samplerate==48000,name+' duration/rate')
            tracks[name]=p.resolve()
        elif args.mode=='final' and not (name=='music' and no_music):errors.append('missing approved stem '+name)
    size=(1920,1080) if args.landscape else (1080,1920)
    records=rows(args.takes)
    offsets={}
    section=None
    title='PREVIEW' if args.mode=='preview' else 'CHECK'
    if partial:
        left,right=partial
        core=[shots[left][0],shots[right][1]]
        check(core[0]<core[1],'invalid range')
        start=max(0,core[0]-args.pre)
        end=min(n,core[1]+args.post)
        offsets={k:max(0,start-a) for k,(a,b) in shots.items() if a<end and start<b}
        shots={k:(max(a,start)-start,min(b,end)-start) for k,(a,b) in shots.items() if k in offsets}
        records=[r for r in records if r['shot_id'] in shots]
        n=end-start
        title=f'PREVIEW_{left}-{right}_{start}-{end}'
    if args.mode=='preview':
        unit=(16,9) if args.landscape else (9,16)
        factor=120
        for rec in records:
            if rec['review']!='use':continue
            try:
                v=probe(S/rec['source_path'])['video']
                factor=min(factor,v['width']//unit[0],v['height']//unit[1])
            except Exception:pass
        factor-=factor%2
        check(factor>0,'tiny source')
        size=tuple(factor*x for x in unit)
        title+=f'_{size[0]}x{size[1]}'
        if partial:section=localize(out,tracks,start,end,core,title)
    selected,err=ingest(records,shots,size,out,offsets,args.mode=='preview')
    errors+=err
    if args.mode=='final':
        for record in json.loads((out/'takes.json').read_text()):
            if record['status']=='selected' and record['width']<size[0]:
                errors.append(record['shot']+' upscale')
    inventory=[]
    for path in sorted((S/'visual-test/takes').rglob('*')):
        if path.suffix.lower() not in ('.mp4','.mov','.mkv','.webm','.m4v'):continue
        try:
            v=probe(path)['video']
            frames=int(int(v['nb_read_frames'])*30/F(v['avg_frame_rate']))
            inventory.append(dict(path=str(path),sha256=sha(path),width=v['width'],height=v['height'],fps=v['avg_frame_rate'],available30=frames,fit_length_only=[s for s,(a,b) in shots.items() if b-a<=frames],**scan(path)))
        except Exception as exc:inventory.append(dict(path=str(path),error=str(exc)))
    write(out/'visual-inventory.json',inventory)
    status=[dict(shot=k,start=a,end=b,need30=b-a,seconds=str(F(b-a,30)),status='selected' if k in selected else 'missing',file=str(selected.get(k,''))) for k,(a,b) in shots.items()]
    table(out/'coverage.csv',status)
    timeline(out,shots,selected,tracks,n)
    missing=[k for k in shots if k not in selected]
    if missing:errors.append(f'missing {len(missing)} shots')
    q=dict(mode=args.mode,frames=n,missing=missing,errors=errors,dialogue=d,stems={k:dict(path=str(p),sha256=sha(p)) if p else None for k,p in tracks.items()},manual=['逐镜动作与轴线、穿帮和近似重复','口型、拟音接触点与首尾听感','外挂中文字幕字体、手机安全区和断行','音画授权、真人审听与发布审批'])
    q.update(section=section,size=list(size),music='none' if no_music else ('provided' if tracks['music'] else 'undecided'))
    if args.mode in ('preview','final') and not errors:
        q['movie']=render(out,shots,selected,tracks,size,title)
        errors.extend(q['movie']['errors'])
        if not errors and args.mode=='final':
            (out/'CHECK.mp4').rename(out/'707.mp4')
            q['movie']['path']=str(out/'707.mp4')
    q['inputs']={str(p):sha(p) for p in (P/'shotplan.csv',P/'lines-v2.csv',P/'lines-v2.srt',args.takes)}
    write(out/'manifest.json',q)
    print(n,d,errors)
    return errors

def test(out):
    size=(360,640)
    cal=L/'editcheck/calibration-only.mp4'
    q=qc(cal,327,size)
    write(out/'calibration.json',q)
    check('freeze' in q['errors'],'calibration freeze')
    check({'sync','aspect','resolution'}<=set(qc(cal,300,size[::-1])['errors']),'negative QC')
    sources=[]
    for i in range(2):
        p=out/f'motion{i}.mp4'
        ff('-f','lavfi','-i',f'testsrc2=size=360x640:rate={30 if i==0 else 24}:duration=2','-vf','hflip' if i else 'null',*ENC,p)
        sources.append(dict(shot_id=str(i),take_id='a',review='use',source_path=str(p),source_sha256='',in_frame='0',out_frame=''))
    shots={'0':(0,45),'1':(45,90)}
    sel,errors=ingest(sources,shots,size,out)
    check(not errors,str(errors))
    tone=out/'tone.wav'
    ff('-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=3','-af','volume=6dB',tone)
    tracks={'tone':tone}
    timeline(out,shots,sel,tracks,90)
    result=render(out,shots,sel,tracks,size,'TECH_ONLY')
    write(out/'positive.json',result)
    check(not result['errors'],str(result['errors']))
    black=out/'black.mp4'
    ff('-f','lavfi','-i','color=black:size=360x640:rate=30:duration=2',*ENC,black)
    negatives=[sources[0],dict(sources[0],shot_id='1'),dict(sources[0],take_id='b',out_frame='10'),dict(sources[0],take_id='c',source_path=str(black)),dict(sources[0],take_id='d',source_sha256='bad')]
    _,err=ingest(negatives,shots,size,out)
    check(len(err)==4 and scan(black)['black'],'negative ingest')
    write(out/'negative.json',err)
    print('PASS',err)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('mode',choices=['dub','validate','preview','final','test','qc'])
    ap.add_argument('--takes',type=Path,default=P/'takes-template.csv')
    ap.add_argument('--landscape',action='store_true')
    ap.add_argument('--movie',type=Path)
    for k in ('dialogue','room','foley','music'):ap.add_argument('--'+k,type=Path)
    ap.add_argument('--range',dest='span',nargs=2,metavar=('FROM','TO'))
    ap.add_argument('--pre',type=int,default=0)
    ap.add_argument('--post',type=int,default=0)
    ap.add_argument('--no-music',action='store_true')
    args=ap.parse_args()
    if args.no_music and args.music:ap.error('choose either --music or --no-music')
    if args.span and args.mode!='preview':ap.error('--range only for preview')
    if min(args.pre,args.post)<0 or ((args.pre or args.post) and not args.span):ap.error('handles need a range and nonnegative frames')
    out=Path(tempfile.mkdtemp(prefix=args.mode+'-',dir=E))
    print(out,flush=True)
    if args.mode=='dub':dub(out)
    elif args.mode=='test':test(out)
    elif args.mode=='qc':
        q=qc(args.movie,plan()[1],(1920,1080) if args.landscape else (1080,1920))
        write(out/'qc.json',q)
        return 2 if q['errors'] else 0
    else:
        errors=build(args,out)
        return 2 if errors else 0
if __name__=='__main__':sys.exit(main())
