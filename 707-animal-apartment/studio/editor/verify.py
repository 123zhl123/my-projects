from edit import *
from argparse import Namespace
for mode in ('validate','final'):
    out=Path(tempfile.mkdtemp(prefix=mode+'-',dir=E))
    print(out)
    args=Namespace(mode=mode,takes=P/'takes-template.csv',landscape=False,dialogue=None,room=None,foley=None,music=None)
    errors=build(args,out)
    q=json.loads((out/'manifest.json').read_text())
    check(q['frames']==3690 and q['dialogue']['count']==25 and len(q['missing'])==36 and 'missing 36 shots' in errors and not (out/'707.mp4').exists(),'gate')
    check(len(rows(out/'coverage.csv'))==36,'coverage')
latest=max(E.glob('dub-*/dub.csv'),key=lambda f:f.stat().st_mtime_ns)
check(len(rows(latest))==25 and all(r['hit']=='True' for r in rows(latest)),'cache')
print('PASS 3690 frames / 25 cues / 36 missing / final blocked / 25 cache hits')
# Local dynamic fixture, deliberately shared by three adjacent source intervals.
fixture=Path(tempfile.mkdtemp(prefix="section-",dir=E))
video=fixture/"TECH_SOURCE.mp4"
ff("-f","lavfi","-i","testsrc2=size=360x640:rate=30:duration=10",*ENC,video)
shots,_=plan()
takes=[dict(shot_id=k,take_id="tech",source_path=str(video),source_sha256=sha(video),
            in_frame=shots[k][0],out_frame=shots[k][1],review="use") for k in ("S02","S03","S04")]
table(fixture/"takes.csv",takes)
print("fixture",fixture,flush=True)
def trial(tag,records,options,ok):
    path=fixture/(tag+".csv")
    table(path,records)
    res=subprocess.run([sys.executable,"-B",str(E/"edit.py"),*options,"--takes",str(path)],capture_output=True,text=True)
    print(tag,res.stdout,res.stderr,flush=True)
    check(res.returncode==(0 if ok else 2),tag)
    folder=Path(res.stdout.splitlines()[0])
    q=json.loads((folder/"manifest.json").read_text())
    if not ok:check(not list(folder.glob("*.mp4")),tag+" exported")
    evidence[tag]=str(folder)
    return q,folder
evidence={}
opts=["preview","--range","S02","S04","--no-music"]
q,p=trial("three",takes,opts,True)
check(q["frames"]==247 and q["size"]==[360,640] and q["music"]=="none","preview size")
src,_=sf.read(L/"table-read-v2.wav")
audio,_=sf.read(p/"dialogue.wav")
check(np.array_equal(audio,src[26*1600:273*1600]),"audio samples")
check(q["section"]["cues"][0]["end_sample"]>71*1600,"cross cut")
srt=Path(q["movie"]["path"]).with_suffix(".srt").read_text()
check("00:00:00,113 --> 00:00:02,761" in srt and srt.count("-->")==3,"subtitle")
decoded=np.frombuffer(ff("-v","error","-i",q["movie"]["path"],"-vn","-f","f32le","-").stdout,np.float32)
corr=float(np.corrcoef(decoded[71*1600:80*1600],audio[71*1600:80*1600])[0,1])
check(corr>.95,"AAC cut")
evidence["aac_cross_cut_correlation"]=corr
q,_=trial("missing",takes[::2],opts,False)
check(q["missing"]==["S03"],"missing gate")
q,_=trial("overlap",[takes[0],dict(takes[1],in_frame=96),takes[2]],opts,False)
check(any("overlapping" in x for x in q["errors"]),"overlap gate")
q,_=trial("head",takes,["preview","--range","S03","S04"],True)
check(q["section"]["cues"][0]["lost_head"]>0 and q["music"]=="undecided","head")
q,_=trial("tail",takes,["preview","--range","S02","S02"],True)
check(q["section"]["cues"][0]["lost_tail"]==18944,"tail")
q,_=trial("handles",takes,["preview","--range","S03","S03","--pre","68","--post","6"],True)
check(q["section"]["actual_frames"]==[29,164] and q["section"]["cues"][0]["lost_head"]==0,"handles")
q,_=trial("formal",takes,["final","--no-music"],False)
check(len(q["missing"])==33 and "missing approved stem music" not in q["errors"],"formal gate")
write(fixture/"results.json",evidence)
print("PASS section",fixture)
