"""仅使用隔离合成数据，禁止作为实绩。"""
from ops import *

out=ROOT/'synthetic'
out.mkdir(exist_ok=True)
source=out/'合成.csv'
def write(path,rows):
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

def rejects(label,fn):
    try: fn()
    except ValueError as e: print('PASS',label,e)
    else: raise AssertionError(label)

base=dict(platform='抖音',account_alias='合成',post_id='001',version='等电梯-plan',
 observed_at='2026-12-01T12:00:00+08:00',age_hours='24',start_h=0,scope='累计',
 platform_definition='合成按播放计完播',source='合成',denominator='播放次数',duration_s=123,
 views=100,avg_watch_s=61.5,completed=40,completion_base=100,likes=2,comments=1,saves=0,
 shares=1,follows=1,unfollows=2,curve='0:100%|1:95%|5:90%',retention_drop_s=120)
def review(*rows):
    write(source,rows)
    return metrics(source,out)

for k,v in [('views','NaN'),('likes','x'),('completion_rate','140%'),('start_h',1),('curve','3:1|2:0')]:
    rejects(k,lambda:review(dict(base,**{k:v})))
rejects('缺列',lambda:review({k:v for k,v in base.items() if k!='views'}))
rejects('同窗冲突',lambda:review(base,dict(base,views=80)))
zero=dict(base,platform='小红书',views=0,completion_base=0,completed=0,avg_watch_s=0,likes=0,comments=0,shares=0,follows=0,unfollows=0,curve='',retention_drop_s='')
weekly=dict(base,age_hours=168,views=500,observed_at='2026-12-07T12:00:00+08:00')
result=review(base,base,zero,weekly,dict(weekly,start_h=24,scope='新增',views=400))
assert len(result)==4 and [i['raw']['views'] for i in result]==['100','0','500','400']
assert result[1]['derived']=={'净增关注':0}
d=result[0]['derived']
assert (d['平均观看比例'],d['计算完播率'],d['每千播放四项互动'],d['净增关注'])==(.5,.4,40,-1)
assert result[0]['events'][0][-1]=='S36' and result[0]['events'][1][-1]=='S02'
print('PASS 零值、重复、累计与新增分开、跨平台同ID、派生指标、镜头边界')
for channel in CHANNELS:
    folder=out/channel
    folder.mkdir(exist_ok=True)
    mp=out/(channel+'.json')
    save(mp,dict(columns={'post_id':'作品号','views':'播放次数','completion_rate':'完播比例'},constants={k:v for k,v in dict(base,platform=channel).items() if k in BASE+['scope','start_h','denominator'] and k not in ['views','post_id']}))
    write(out/'中文.csv',[dict(作品号='001',播放次数=100,完播比例='42%')])
    assert metrics(out/'中文.csv',folder,mp)[0]['derived']['completion_rate']==.42
    print('PASS 中文逐列映射',channel)

c=dict(样本='模拟',作品链接='模拟来源',作品简记='模拟作品',可见顺序=1,主标签='其他',语气='中',评论意译='模拟')
write(out/'评论.csv',[c,c,dict(c,可见顺序=2)])
comments(out/'评论.csv',out)
assert '保留 2 条' in (out/'comments.html').read_text()
print('PASS 同顺位完全重复删除，不同顺位同意译保留')
header=(ROOT/'清单.csv').read_text(encoding='utf-8-sig').strip().split(',')
r=dict.fromkeys(header,'已确认')
r.update(platform='抖音',episode='等电梯',remote_id='',permalink='',mode='dry-run',timezone='Asia/Shanghai',scheduled_time='2099-12-01T12:00:00+08:00',readback_at='2025-01-01T10:00:00+08:00',remote_status='未知',master_file='不存在.mp4')
write(out/'发布.csv',[r])
draft=publish(out/'发布.csv',out,'等电梯')[0]
assert not draft['可发送'] and '缺成片' in draft['问题'] and '锁定' in draft['问题']
print('PASS 未知状态和缺片双阻断')
