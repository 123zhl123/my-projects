from pathlib import Path
import subprocess as sp,concurrent.futures as cf,hashlib,time,shutil
def fetch(repo,name,size,sha):
 out=Path(name)
 if not out.exists():
  url='https://huggingface.co/'+repo+'/resolve/main/'+name
  def part(start):
   p=Path(name+'.'+str(start))
   stop=min(start+100000000,size)
   for _ in range(24):
    pos=start+(p.stat().st_size if p.exists() else 0)
    if pos==stop:return p
    assert pos<stop
    with p.open('ab') as f:sp.run(['curl',"--http1.1","--connect-timeout","15","-fsSL",'--speed-time','35','--speed-limit','20000','--max-filesize',str(stop-pos),'-r',f'{pos}-{stop-1}',url],stdout=f)
   raise RuntimeError(p)
  with cf.ThreadPoolExecutor(6) as ex,open(name+'.tmp','wb') as f:
   for p in ex.map(part,range(0,size,100000000)):
    with p.open('rb') as src:shutil.copyfileobj(src,f)
    print(time.ctime(),p,flush=True)
  Path(name+'.tmp').rename(out)
 h=hashlib.sha256()
 with out.open('rb') as f:
  for b in iter(lambda:f.read(2**20),b''):h.update(b)
 assert h.hexdigest()==sha
 for p in Path('.').glob(name+'.[0-9]*'):p.unlink()
 print(time.ctime(),sha,flush=True)
fetch('Lightricks/LTX-Video','ltxv-2b-0.9.6-distilled-04-25.safetensors',6340744028,'94891bd4bd08de30d484befbfc54fdcffe6d1596a131baad700b9baa5e1de86b')
fetch('city96/t5-v1_1-xxl-encoder-gguf','t5-v1_1-xxl-encoder-Q5_K_M.gguf',3386856640,'b51cbb10b1a7aac6dd1c3b62f0ed908bfd06e0b42d2f3577d43e061361f51dae')
