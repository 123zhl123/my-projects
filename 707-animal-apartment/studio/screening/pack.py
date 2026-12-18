"""Package the offline screening and the editable project, then test after extraction."""
from pathlib import Path as P
from zipfile import ZipFile, ZIP_DEFLATED
from tempfile import TemporaryDirectory
from urllib.parse import unquote,urlsplit
import hashlib,re,csv,subprocess,json,sys
base=P('screening/v3')
dist=P('delivery/707-v3')
digest=json.loads((base/'qc.json').read_text())['movie_sha256']
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def rows(name):
    with (base/name).open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def folder(p):
    return [i for i in p.rglob('*') if i.is_file() and not any(s.startswith('.') for s in i.parts)]
def save(path,items):
    with ZipFile(path,'w',compression=ZIP_DEFLATED,compresslevel=3) as z:
        for key,item in sorted(items.items()):
            assert '..' not in P(key).parts and not P(key).is_absolute()
            if isinstance(item,str):
                z.writestr(key,item)
            else:
                assert not item.is_symlink() and item.is_file() and item.resolve().is_relative_to(P.cwd()),item
                z.write(item,key)
    with ZipFile(path) as z:
        assert z.testzip() is None
        print(path,len(z.namelist()),path.stat().st_size,sha(path),flush=True)
def checklinks(d):
    total=0
    for page in [d/'index.html',d/'验收与复跑.md',*d.rglob('*.html')]:
        pattern=r'(?:src|href)="([^"]+)"' if page.suffix=='.html' else r'\]\(([^)]+)\)'
        for url in re.findall(pattern,page.read_text()):
            ref=urlsplit(url)
            if ref.scheme or not ref.path:continue
            x=page.parent/unquote(ref.path)
            assert x.is_file() and x.resolve().is_relative_to(d.resolve()),(page,url)
            total+=1
    print('review and report local links',total)
def main():
    checklinks(dist)
    assert sha(dist/'707-elevator.mp4')==digest
    raw={P(r['file']) for r in rows('generated.csv')}|{P(r['source']) for r in rows('timeline.csv')}
    for i in rows('generated.csv'):assert sha(P(i['file']))==i['sha256']
    for i in rows('timeline.csv'):assert sha(P(i['source']))==i['source_hash']
    raw.update(map(P,('preprod/lines-v2.csv','preprod/shotplan.csv','lab/table-read-v2.wav','lab/requirements-tested.txt','soundstage/foley.py','local-media/second/timing.csv','local-media/second/opening-b.json','local-media/second/soft-710-65.json','local-media/actA/handoff.csv','local-media/actB/handoff.csv')))
    for f in ['infer','dog713','encode','encode2','encode23',*map(str,range(708,715))]:
        raw.add(P('local-media')/(f+'.log'))
    for batch in ['actA','actB','voice']:
        raw.update((P('local-media')/batch).glob('*.receipt.json'))
    for name in ['conform.py','caption.py','score.py','audit.py','remix.py','retime.csv','edits.json','reaction.json','replacements.json']:
        raw.add(P('screening')/name)
    items={'707-edit/studio/'+str(f):f for f in raw}
    last='shasum -a 256 screening/v3/707-trial.mp4 "$here/screening/v3/707-trial.mp4"'
    rebuild=P('screening/rebuild.sh').read_text()
    assert last in rebuild
    items['707-edit/studio/screening/rebuild.sh']=rebuild.replace(last,'shasum -a 256 -c "$here/screening/reference.sha256"')
    items['707-edit/studio/screening/reference.sha256']=digest+'  screening/v3/707-trial.mp4\n'
    for glob in ['shots/*.mp4','*.wav','*.otio','*.srt','*.ass','*.csv','qc.json']:
        items.update({'707-edit/'+str(f.relative_to(base)):f for f in base.glob(glob)})
    items['707-edit/打开工程.md']="""# 《等电梯》试剪工程 V3
请先解压整个目录。支持 OpenTimelineIO 的工具可载入 707.otio。保留 shots 和四条 WAV 的相对位置。视频每秒 30 帧，音频为 48 kHz，角色、环境、拟音、配乐均从零开始。字幕独立导入，用 ASS 看样式，用 SRT 看纯对白，二选一。时间线用的是 50 段已处理的无字片段。需要延长镜头时，用 timeline.csv 的 source 在 studio 下查找 24 fps 源片。不要用 30 fps 的位置直接截原片。

## 本机重建
studio 内附 73 条原片、个别校正版本、排练对白、制作参数、脚本和校验依据。由已有素材重新混音和渲染，不调用模型。为节省体积，不含 Python 环境、系统字体和 FFmpeg 二进制。本机可直接使用现有 studio 环境，在新解压的 707-edit/studio 下执行一次下列命令。

~~~sh
original=/Users/zhouhongli/my-projects/707-animal-apartment/studio
ln -s "$original/lab/sound-env" lab/sound-env
ln -s "$original/lab/boards" lab/boards
sh screening/rebuild.sh
~~~

另需 PATH 中的 ffmpeg、ffprobe 和 shasum。脚本第一行输出临时工作目录，结果在其 screening/v3 文件夹。若换机器，参照 lab/requirements-tested.txt 配环境，在 screening/caption.py 设置支持 libass 的 FFmpeg 路径。字体、编码器、系统不同或修改过剪点，均可能造成哈希变化。此为固定集数的参考工程，换集须重新配置时长、拟音、动作和角色。不可直接发布。
"""
    a=P('delivery/707-studio-v3.zip')
    b=P('delivery/707-edit-v3.zip')
    save(a,{'707-v3/'+str(f.relative_to(dist)):f for f in folder(dist)})
    save(b,items)
    with TemporaryDirectory(prefix='707-check-') as temp:
        for path in [a,b]:
            with ZipFile(path) as z:z.extractall(temp)
        d=P(temp)/'707-v3'
        checklinks(d)
        assert sha(d/'707-elevator.mp4')==digest
        e=P(temp)/'707-edit'
        log=subprocess.check_output([str(P('lab/sound-env/bin/otiotool').absolute()),'-i','707.otio','--verify-media','--verify-ranges','--list-clips'],cwd=e,text=True)
        assert log.count('IN BOUNDS')==log.count('MEDIA EXISTS')==54
        print('Extracted project: 54/54 clips present and in bounds',flush=True)
        if '--rebuild' in sys.argv:
            work=e/'studio'
            for f in ['sound-env','boards']:(work/'lab'/f).symlink_to((P('lab')/f).resolve(),target_is_directory=True)
            subprocess.run(['sh','screening/rebuild.sh'],cwd=work,check=True)
if __name__=='__main__':main()
