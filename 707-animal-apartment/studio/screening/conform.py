"""Low resolution internal screening only. Source 24 fps, timeline 30 fps."""
import csv, hashlib, json, sys, subprocess as sp, math, os
from pathlib import Path as P
import opentimelineio as otio
root=P.cwd()
def rows(file):
    with open(file, encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def digest(file):return hashlib.sha256(P(file).read_bytes()).hexdigest()
def rng(start,n,rate):
    return otio.opentime.TimeRange(otio.opentime.RationalTime(start,rate),otio.opentime.RationalTime(n,rate))
def probe(p):
    return json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-count_frames','-of','json',str(p)]))['streams'][0]
def encoder(path):
    return sp.Popen(['ffmpeg','-nostdin','-v','error','-f','rawvideo','-pix_fmt','yuv420p','-video_size','288x512','-framerate','30','-i','-','-i','screening/print.wav','-map','0:v','-map','1:a','-c:v','libx264','-crf','13','-preset','fast','-threads','4','-pix_fmt','yuv420p','-color_range','tv','-c:a','aac','-b:a','160k','-ar','48000','-movflags','faststart','-metadata','title=707 动物合租屋｜等电梯｜低清试剪',str(path)],stdin=sp.PIPE)
def main(d):
    d.mkdir(exist_ok=False)
    opening=json.loads(P('local-media/second/opening-b.json').read_text())
    opening['crops']['S03-close']=[198,352,52,46]
    timeline=[]
    prev=0
    notes=['鞋尖羽毛近静止','单步，门框微移','双姿态引导转头','空厨房，近静止','特写排除画边杂影','低头看爪']
    for i,(sid,src,ini,end) in enumerate(opening['shots']):
        path=P(os.path.normpath(root/'local-media/second'/(src+'.mp4'))).relative_to(root)
        timeline.append(dict(shot=sid,source=str(path),src_in_24=ini,start_30=prev,end_30=end,review='provisional' if i in [0,1,3,4] else 'select',notes=notes[i]))
        prev=end
    for part in ('actA','actB'):
        timeline.extend(rows('local-media/'+part+'/handoff.csv'))
    if (P('screening')/'replacements.json').exists():
        changes=json.loads(P('screening/replacements.json').read_text())
        for row in timeline:
            if str(row['start_30']) in changes:row.update(changes[str(row['start_30'])])
    # Cut to his eyes on the words about the late shift, with a continuous audio track.
    if (P('screening')/'reaction.json').exists():
        i=next(i for i,r in enumerate(timeline) if r['shot']=='S28')
        row=timeline[i]
        assert (int(row['start_30']),int(row['end_30']))==(2700,2820)
        timeline[i:i+1]=[dict(row,**clip) for clip in json.loads(P('screening/reaction.json').read_text())]
    project=otio.schema.Timeline(name='707 等电梯 试剪')
    v=otio.schema.Track(name='Picture 30 fps',kind=otio.schema.TrackKind.Video)
    project.tracks.append(v)
    used=set()
    pos=0
    enc=encoder(d/'clean.mp4')
    for ix,r in enumerate(timeline):
        source=P(r['source'])
        start,end,i=map(int,(r['start_30'],r['end_30'],r['src_in_24']))
        n=end-start
        assert pos==start and n>0 and i>=0 and r['review'] in ['select','provisional'],r
        stream=probe(source)
        size=int(stream['nb_read_frames'])
        assert stream['r_frame_rate']=='24/1' and (stream['width'],stream['height'])==(288,512)
        need=math.ceil(n*24/30)
        assert i+need<=size,r
        base=source.with_name('v'+source.name[3:]) if source.name.startswith('cut') else source
        sha=digest(base)
        span={(sha,x) for x in range(i,i+need)}
        assert not span & used, r
        used.update(span)
        box=opening['crops'].get(r['shot'])
        prep=''
        if box: prep='crop='+':'.join(map(str,box))+',scale=288:512:flags=lanczos,'
        if start>=1890:prep+='eq=saturation=0.86:gamma_b=1.14:gamma_r=0.98,'
        if end==3690:prep+='fade=out:start_frame=79:nb_frames=11,'
        filt=f'trim=start_frame={i},setpts=PTS-STARTPTS,fps=fps=30:round=near,trim=end_frame={n},'+prep+'format=yuv420p'
        buf=sp.check_output(['ffmpeg','-nostdin','-v','error','-threads','2','-i',str(source),'-vf',filt,'-an','-pix_fmt','yuv420p','-f','rawvideo','-'])
        assert len(buf)==n*288*512*3//2,(r,len(buf))
        enc.stdin.write(buf)
        r.update(index=ix+1,src_out_24=i+need,source_hash=digest(source),original_hash=sha,filters=filt)
        # Trimmed 30 fps intermediates allow true frame-exact media references.
        inter=d/'shots'/f'{ix+1:02}-{r["shot"]}.mp4'
        inter.parent.mkdir(exist_ok=True)
        sp.run(['ffmpeg','-v','error','-f','rawvideo','-pix_fmt','yuv420p','-s','288x512','-framerate','30','-i','-','-c:v','libx264','-crf','11','-threads','3','-preset','veryfast',str(inter)],input=buf,check=True)
        ref=otio.schema.ExternalReference(target_url=str(inter.relative_to(d)),available_range=rng(0,n,30))
        cl=otio.schema.Clip(name=f'{ix+1:02} {r["shot"]}',media_reference=ref,source_range=rng(0,n,30))
        cl.metadata['707']=r
        v.append(cl);pos=end
    enc.stdin.close()
    assert not enc.wait() and pos==3690
    with (d/'timeline.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(timeline[0]))
        w.writeheader();w.writerows(timeline)
    for name,src,gain in [('角色','screening/dialogue.wav',.9),('拟音','screening/sound02/foley.wav',.9),('环境','screening/sound02/room.wav',.9),('配乐','screening/music.wav',.92)]:
        p=d/(name+'.wav')
        sp.run(['ffmpeg','-v','error','-i',src,'-af',f'volume={gain}','-c:a','pcm_s24le',str(p)],check=True)
        a=otio.schema.Track(name=name,kind=otio.schema.TrackKind.Audio)
        a.append(otio.schema.Clip(name=name,media_reference=otio.schema.ExternalReference(target_url=p.name,available_range=rng(0,pos,30)),source_range=rng(0,pos,30)))
        project.tracks.append(a)
    assert project.duration().to_frames(30)==3690
    otio.adapters.write_to_file(project,str(d/'707.otio'))
    print('segments',len(timeline),'duration',pos/30,'source frames used',len(used))
if __name__=='__main__':main(P('screening')/sys.argv[1])
