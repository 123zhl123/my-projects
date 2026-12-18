"""对公开作品的弹幕作分时聚合。只保存匿名计数，不写出原文、发送者或账号凭据。"""
import argparse, csv, datetime, hashlib, html, json, math, re, statistics
import subprocess, xml.etree.ElementTree as ET
from pathlib import Path
from collections import Counter
p=argparse.ArgumentParser()
p.add_argument('output',type=Path)
p.add_argument('videos',nargs='*',default=['BV1Zhen63E2L','BV1sMsV6rEhG','BV1Ui4c6DEN8'])
args=p.parse_args()
args.output.mkdir(parents=True,exist_ok=False)
def get(url):
    return subprocess.check_output(['curl','-fsS','--compressed','--max-time','20',url])
def export(name,records):
    with (args.output/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(records[0]))
        w.writeheader()
        w.writerows(records)
def norm(t):
    return re.sub(r'[^\w\u4e00-\u9fff]','',t.lower())
def span(pts,i,j):
    return [t for a,t in pts if i<=a<j]
def clock(i):
    return f'{int(i)//60:02d}:{int(i)%60:02d}'
def pct(n,d):
    return round(n*1000/d,3) if d else ''
def video(b):
    if not re.fullmatch('BV[A-Za-z0-9]{10}',b):
        raise ValueError('请输入有效的公开视频 BV 号')
    stamp=datetime.datetime.now().astimezone().isoformat(timespec='seconds')
    link='https://www.bilibili.com/video/'+b+'/'
    r=json.loads(get('https://api.bilibili.com/x/web-interface/view?bvid='+b))
    if r.get('code')!=0:
        raise RuntimeError(r.get('message'))
    m=r['data']
    assert m['bvid']==b and m['videos']==1,'只对单分 P 视频聚合'
    addr=f'https://comment.bilibili.com/{int(m["cid"])}.xml'
    raw=get(addr)
    if b'<!DOCTYPE' in raw or b'<!ENTITY' in raw:
        raise ValueError('不接受自定义实体')
    nodes=ET.fromstring(raw).findall('d')
    pts=[(float(a.get('p').split(',')[0]),a.text or '') for a in nodes]
    sec,stat=m['duration'],m['stat']
    assert pts and 0<sec<24*3600
    pts=[(s,t) for s,t in pts if 0<=s<sec]
    n=stat['view']
    row=dict(bvid=b,title=m['title'],url=link,account=m['owner']['name'],published=datetime.datetime.fromtimestamp(m['pubdate']).astimezone().date().isoformat(),captured=stamp,
             duration_s=sec,views=n,likes=stat['like'],share=stat['share'],replies=stat['reply'],like_per_1k=pct(stat['like'],n),share_per_1k=pct(stat['share'],n),
             reply_per_1k=pct(stat['reply'],n),dm_counter=stat['danmaku'],dm_n=len(pts),dm_excluded=len(nodes)-len(pts),xml=addr,xml_sha256=hashlib.sha256(raw).hexdigest())
    buckets=[]
    for i in range(0,sec,5):
        j=min(i+5,sec)
        sub=span(pts,i,j)
        buckets.append(dict(bvid=b,start=i,end=j,n=len(sub),unique_text=len({norm(t) for t in sub if norm(t)}),full_bin=int(j-i==5)))
    rules={
        'BV1Zhen63E2L':[(45,55,'冲击或摔落','震|响|摔|砸|动静|地动|地晃|瓷实|掷地|落地|地板|弹起|吨|有分量'),
                         (105,120,'前作或礼物','上集|上期|前.*[期集]|之前|连续剧|往集|前情|银杏|柿[饼子]|书签|上次|前面|每集'),
                         (120,132,'停车或认字','停牛|贴条|罚单|停车|识字|认字|看不懂|不认识字')],
        'BV1sMsV6rEhG':[(45,60,'手机','诺基亚|5300|手机|nokia')],
        'BV1Ui4c6DEN8':[(20,45,'挨打或受惊','打|揍|应激|狠|阴影|肿|怕|受伤|暴躁|凶|脾气|暴力|可怜'),
                         (70,140,'手艺或技术','手艺|手工|技术|技艺|工[程科]|土木|厉害|工匠|细活|能手|认真|心灵手巧|手巧|能干|动手|工艺|手作')],
    }
    details=[]
    for i,j,label,pattern in rules.get(b,[]):
        sub=span(pts,i,j)
        matched=[t for t in sub if re.search(pattern,t.lower())]
        details.append(dict(bvid=b,start=i,end=j,topic=label,total=len(sub),matches=len(matched),unique_match=len({norm(t) for t in matched}),regex=pattern))
    return row,buckets,details
rows=[]; bins=[]; themes=[]
for b in args.videos:
    row,buckets,details=video(b)
    rows.append(row); bins.extend(buckets); themes.extend(details)
export('snapshots.csv',rows)
export('bins.csv',bins)
if themes: export('themes.csv',themes)
doc=['''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>707 · 观众在什么时候接话</title>
<style>body{margin:0;background:#f6f3ec;color:#1b3334;font:16px/1.65 system-ui,sans-serif}main{max-width:950px;margin:auto;padding:32px 4%}article{background:white;border:1px solid #daddd8;border-radius:17px;padding:18px 4%;margin:20px 0}h1,h2,p{margin:6px 0 12px}h1{font-size:clamp(25px,4vw,38px);letter-spacing:-.05em}h2{font-size:21px}.graph{height:150px;display:flex;align-items:end;gap:3px;border-bottom:1px solid #c8d8d2;background:repeating-linear-gradient(to top,transparent 0 48px,#e5ece9 49px 50px);margin:24px 0 0}.graph a{display:block;flex:1;background:#297672;border-radius:3px 3px 0 0;position:relative}.graph a:focus,.graph a:hover,.graph .peak{background:#c15529}.graph .part{background:#c0cbc8}.times{display:flex;justify-content:space-between;color:#576869;font:12px/2.2 monospace}a{color:#125451;text-decoration-thickness:1px;text-underline-offset:4px}small{color:#546b69}strong{color:#ad4118}.number{font-variant-numeric:tabular-nums}</style>
<main><small>707 动物合租屋　/　选题研究　·　B 站公开样本</small><h1>观众在什么时候接话</h1><p>每根柱表示 5 秒内的可见弹幕条数。橙色是片内最多的完整区间，灰色是结尾不足 5 秒的区间。悬停看数量，点击到原作相应位置。</p>''']
limit=max(1,max(r['n'] for r in bins))
for r in rows:
    b=r['bvid']; own=[j for j in bins if j['bvid']==b]
    peak=max([j for j in own if j['full_bin']] or own,key=lambda j:j['n'])
    link=r['url']
    doc.append(f'''<article><small>{html.escape(r["account"])}　/　{r["published"]}　/　{clock(r["duration_s"])}</small><h2><a href="{link}">{html.escape(r["title"])}</a></h2>
<p class="number">{r["views"]:,} 播放　每千播放 {r["share_per_1k"]} 分享 · {r["like_per_1k"]} 赞 · {r["reply_per_1k"]} 评论</p><small>取到 {r["dm_n"]} 条时轴记录，页面弹幕计数 {r["dm_counter"]}。整页纵轴相同，顶端为 {limit} 条。</small><div class="graph">''')
    for j in own:
        tag=f'{clock(j["start"])}–{clock(j["end"])}　{j["n"]} 条'
        kind='part' if not j['full_bin'] else ('peak' if j==peak else '')
        doc.append(f'<a class="{kind}" aria-label="{tag}" title="{tag}" style="height:{max(.5,100*j["n"]/limit):.1f}%" href="{link}?t={j["start"]}"></a>')
    doc.append(f'<div hidden></div></div><div class="times"><span>00:00</span><span>{clock(r["duration_s"])}</span></div><p>最高区间 <strong>{clock(peak["start"])}–{clock(peak["end"])}　{peak["n"]} 条</strong></p>')
    for h in themes:
        if h['bvid']==b:
            doc.append(f'<p><a href="{link}?t={h["start"]}">{clock(h["start"])}–{clock(h["end"])}</a>　{h["topic"]}关键词命中 {h["matches"]} / {h["total"]} 条，归一化后 {h["unique_match"]} 种写法</p>')
    doc.append(f'<small>取数于 {r["captured"]}　·　<a href="{r["xml"]}">公开弹幕来源</a></small></article>')
doc.append('''<p>时间戳取自弹幕，可能有延迟或提前。XML 仅反映一次可见样本，与平台计数存在差异。时间区间左闭右开，重复文字计入总条数，另列去标点的不同写法数。关键词来自看过样本后拟定的规则，含误报和漏报，只用来定位复看。</p><p>弹幕密度不能代替留存、完播或情绪。播放为累计值，发布时间、题材与推广可能不同。点击链接会离开本地报告。</p></main></html>''')
(args.output/'index.html').write_text(''.join(doc),encoding='utf-8')
print([(r['title'],r['dm_n'],r['share_per_1k']) for r in rows])
print([(r['topic'],r['matches'],r['total'],r['unique_match']) for r in themes])
