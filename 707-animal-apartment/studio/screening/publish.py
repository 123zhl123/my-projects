"""Copy print and assemble the three internal channel packages offline."""
from pathlib import Path as P
import csv,json,shutil,hashlib,subprocess as sp,sys
src=P('screening/v3')
package=P('delivery/707-v3')
def put(original,target):
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(original,target)
meta=json.loads((src/'qc.json').read_text())
assert hashlib.sha256((src/'707-trial.mp4').read_bytes()).hexdigest()==meta['movie_sha256']
for original,target in [('707-trial.mp4','707-elevator.mp4'),('clean.mp4','707-clean.mp4'),('707.srt','707.srt'),('707.ass','707.ass')]:
    put(src/original,package/target)
for name in ['qc.json','qc.log','timeline.csv','generated.csv','hits.csv','holds.csv','otio-check.txt']:
    put(src/name,package/'evidence'/name)
for name in ['707-motion-opening-v1.mp4','707-board-A.mp4','707-board-B.mp4']:
    put(P('delivery')/name,package/'tests'/name)
for name in ['field-study/pulse-v1/index.html','field-study/pulse-v1/snapshots.csv','field-study/pulse-v1/bins.csv','field-study/pulse-v1/themes.csv','field-study/复核与试拍决策.md','field-study/works-comparison.csv','field-study/timecode-breakdown-bv1zhen.csv','field-study/timecode-summary-bv1ui4.csv','field-study/workflows-and-postmortems.csv','field-study/xhs-wechat-public-evidence.csv','research/707-运营与制作手册.md','research/comments-60.csv','research/实验记录与复盘设计.md','research/metrics-template.csv','preprod/shotplan.csv','screening/notes.csv','screening/dialogue.csv','soundstage/v2/motif.wav','screening/sound02/events.csv','local-media/voice/prompt.txt','local-media/voice/open.png','local-media/voice/jobs.json','local-media/voice/mouth716.jpg','local-media/voice/mouth710.jpg','local-media/second/S01.txt','local-media/second/S23up.txt','operations/后台.csv']:
    put(P(name),package/name)
assets=[
('抖音','douyin','半夜十一点半，楼下问我能不能白天剁馅','我俩谁也不会包饺子。听完投诉，金毛先去厨房找醋了。','半夜谁在剁馅？','前三秒和第五秒留存、网球出现到尾拍揭晓的流失。评论里有多少人猜到声源？','听前三下，你猜是哪样东西在响？','#707动物合租屋 #萌宠剧场 #猫狗日常'),
('小红书','xiaohongshu','换了晚班，才知道室友也跟着熬夜','我家最爱早睡的那位，最近总在门口犯困。找了三天噪声，最后我把自己的小垫子搬到了玄关。','我换晚班后，室友也熬夜了','同口径的封面打开率、收藏和主动讲述自家宠物的评论。','你一进门，家里那位通常在什么地方？','#707动物合租屋 #合租日记 #养宠日常'),
('微信视频号','wechat','它每天在门口等到十一点半，偏说在等电梯','我问它，怎么每天都等到这么晚？它把头埋进爪子里，说在等电梯。后来电梯真响了，谁也没起身。','它说它在等电梯','同龄作品完播、分享次数和关注。区别分享人数与分享次数。','你家也有一个听得出你脚步声的室友吗？','#707动物合租屋 #等电梯 #猫和狗')]
template=P('operations/清单.csv').read_text(encoding='utf-8-sig').strip().split(',')
entries=[]
for platform,stem,title,caption,brief,metric,question,tags in assets:
    row=dict(episode='等电梯',platform=platform,version='V3-试片',master_hash=meta['movie_sha256'],master_file='707-elevator.mp4',cover_file='covers/'+stem+'.png',title=title,caption=caption,tags=tags,cover_brief=brief,ai_disclosure='本片为虚构剧情，画面、封面及配音使用 AI 生成。',rights_source='《707》自有角色设定、内置生图、LTXV、Kokoro 试音、自制程序合成音乐及拟音。商用权限待核。',rights_review='待核对',preview_review='仅本机查看',authorization='未获公开发布授权',version_review='内部试片',ai_review='待平台确认',mode='dry-run',timezone='Asia/Shanghai')
    assert (package/row['cover_file']).is_file()
    entries.append(row)
    (package/(platform+'.md')).write_text(f"""# {title}

{caption}

{tags}

{row['ai_disclosure']}

## 互动备选

{question}

## 内部检查

[查看封面]({row['cover_file']})　[查看试片](707-elevator.mp4)

首轮观察{metric}在发布后 24 小时和第 7 天分别记录。按同账号、时段与时长对照，不混合不同平台的指标。

当前仅为文案草案。发布前复核成片、商业许可、平台 AI 标识、账号和排期。没有提交给平台。
""")
with (package/'publish.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,fieldnames=template);w.writeheader();w.writerows(entries)
sp.run([sys.executable,'-B','operations/ops.py','--publish',str(package/'publish.csv'),'--out','v3-local','--version','V3-试片'],check=True)
for path in P('operations/v3-local').iterdir():
    if path.is_file():put(path,package/'operations'/path.name)
dra=json.loads((package/'operations/drafts.json').read_text())
assert len(dra)==3 and all(not i['可发送'] and i['状态']=='阻断' for i in dra)
for row in dra:
    print(row['平台'],row['问题'])
    assert not any(s in row['问题'] for s in ['缺成片','缺封面','哈希不符','无法验证'])
