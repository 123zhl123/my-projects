import subprocess as sp,os,re,sys,json
from pathlib import Path
o=os.environ.get('ORCA_CLI_COMMAND','Orca')
def ax(*args,w='131'):
 r=sp.run([o,'computer',*args,'--app','Gemini',*(['--window-id',w] if w else [])],capture_output=True,text=True)
 if r.returncode:raise ValueError(r.stderr[:250])
 return r.stdout
def state(w='131'):return ax('get-app-state',w=w)
def pick(pat,tree=None):
 t=state() if tree is None else tree
 q=re.findall(r'^\s*(\d+) '+pat,t,re.M)
 if len(q)!=1: raise ValueError((pat,q,t[-670:]))
 return q[0]
def click(pat,w='131'):
 return ax("click","--element-index",pick(pat,state(w)),w=w)
shot=sys.argv[1]
p=Path({'S23':'local-media/second/S23up.png','S03':'visual-test/pickups/S03a.png'}[shot]).absolute()
if 'new' in sys.argv:
 click('button 发起新对话')
if 'chat' in sys.argv:
 if 'button 对话' in state():click('button 对话')
 if '描述要创作的视频' not in state():
  click('button 附加')
  click('menu item 生成视频')
  ax('wait','--text','视频宽高比')
if 'file' in sys.argv:
 assert '视频时长, Value: 10 秒' in state()
 if '视频宽高比, Value: 横向' in state():
  click('button 视频宽高比')
  click('menu item 纵向')
  ax('wait','--text','视频宽高比, Value: 纵向')
 assert '视频宽高比, Value: 纵向' in state()
 click('button 附加')
 click('menu item 文件$')
if 'attach' in sys.argv:
 ax('wait','--text','standard window 打开',w=None)
 w=re.search('Window: id:(\\d+) "打开"',state(None))[1]
 ax('hotkey','--key','Cmd+Shift+G',w=w)
 ax('paste-text','--text',str(p),w=w)
 ax('press-key','--key','Return',w=w)
 ax('wait','--text',p.name,w=w)
 t=state(w)
 assert 'selected, settable), Value: '+p.name in t,t[-380:]
 click('button 打开$',w=w)
 ax('wait','--text','Preview attachment')
if 'prompt' in sys.argv:
 t=state()
 assert 'Preview attachment' in t and '视频宽高比, Value: 纵向' in t and '描述要创作的视频\n' in t
 ax('paste-text','--text',Path('gemini-test/'+shot+'.txt').read_text().strip())
print(state()[-1100:])
