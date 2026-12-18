import subprocess as sp
from pathlib import Path
ff='../lab/boards/ffmpeg-kit/imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-v7.1'
def run(*args):
 sp.run([ff,'-v','error','-nostdin','-y',*args],check=True)
parts=[]
for shot,sz,title,tip in [('02',49,'狸花过门','看后爪有没有跟上，门框有没有移动'),('03',49,'听声转头','看转头时的前爪、耳朵和领巾'),('23',65,'尾巴拍地','看三次起落的弧线、触地与回弹')]:
 for slow in [1,2]:
  duration=sz*slow/24
  def txt(s,x,y,size,c='f6f2eb'):
   return f"drawtext=fontfile='/System/Library/Fonts/STHeiti Medium.ttc':text='{s}':x={x}:y={y}:fontsize={size}:fontcolor=0x{c}"
  info=txt('LTXV     /     288 × 512',40,45,39)+','+txt('Gemini     /     720 × 1280',762,45,39,'7debd0')+','+txt('S'+shot+'    '+title,40,1451,43)+','+txt(tip,40,1517,36,'bbc4d0')+','+txt('原速 · 右侧原声' if slow==1 else '半速 · 静音回看','w-tw-40',1455,39,'7debd0')
  filt='[0:v]scale=720:1280:flags=lanczos,setsar=1[l];[1:v]setsar=1[r];[l][r]hstack=shortest=1,pad=1440:1600:0:128:0x111925,drawbox=718:128:4:1280:0x111925:t=fill,'+info+',settb=1/24,setpts=N*'+str(slow)+',tpad=stop_mode=clone:stop=3,fps=24,trim=end_frame='+str(sz*slow)+'[v];[1:a]aresample=48000,atrim=end_sample='+str(sz*slow*2000)+',volume='+('1' if slow==1 else '0')+'[a]'
  p=shot+str(slow)+'.mov'
  run('-i','L'+shot+'.mp4','-i','S'+shot+'.mp4','-filter_complex',filt,'-map','[v]','-map','[a]','-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-c:a','pcm_s16le',p)
  parts.append(p)
Path('list.txt').write_text(''.join("file '"+p+"'\n" for p in parts))
run('-f','concat','-i','list.txt','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart','707-compare.mp4')
sp.run(['ffmpeg','-v','error','-y','-i','707-compare.mp4','-vf','select=eq(n\\,22)+eq(n\\,203)+eq(n\\,330),scale=432:480,tile=3x1','-frames:v','1','proof.jpg'],check=True)
