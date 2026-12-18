"""707 本地运营台。Python 3.9+，仅标准库。"""
import argparse, csv, datetime as dt, hashlib, html, io, json, math, re, subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
R, P = ROOT.parent/'research', ROOT.parent/'preprod'
CHANNELS = ['抖音','小红书','微信视频号']

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def read(path, required=()):
    data = Path(path).read_bytes()
    try:
        data = data.decode('utf-8-sig')
    except UnicodeDecodeError:
        data = data.decode('gb18030')
    reader = csv.DictReader(io.StringIO(data), strict=True)
    names = reader.fieldnames or []
    require(names and all(names) and len(set(names)) == len(names), '表头空或重复')
    require(set(required)<=set(names), '缺列 '+str(set(required)-set(names)))
    rows = list(reader)
    for i,row in enumerate(rows,2):
        require(None not in row and None not in row.values(), f'第{i}条列数不符')
    return rows

def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False),encoding='utf8')

def page(path,title,blocks):
    if "synthetic" in path.parts:
        title="合成测试 · "+title
    esc = lambda x: html.escape(str(x))
    body = ['<!doctype html><html lang="zh"><meta charset=utf-8><meta name="viewport" content="width=device-width"><title>'+esc(title)+'</title>',
    '<style>body{max-width:1050px;margin:auto;padding:4%;background:#faf7ef;color:#203537;font:16px/1.65 system-ui}h1,h2{color:#11645a}section{overflow:auto}table{width:100%;border-collapse:collapse;background:white}th,td{text-align:left;vertical-align:top;padding:9px;border-bottom:1px solid #ddd;min-width:4em;overflow-wrap:anywhere}th{background:#174743;color:white}small{letter-spacing:.15em}</style><small>707　/　动物合租屋　·　离线研究</small><h1>'+esc(title)+'</h1>']
    for label,content in blocks:
        body.append('<h2>'+esc(label)+'</h2>')
        if isinstance(content,str):
            body.append('<p>'+esc(content)+'</p>')
        else:
            body.append('<section><table>')
            for i,row in enumerate(content):
                tag='td' if i else 'th'
                body.append('<tr>'+''.join(f'<{tag}>{esc(v)}</{tag}>' for v in row)+'</tr>')
            body.append('</table></section>')
    path.write_text(''.join(body)+'</html>',encoding='utf8')

def summary(rows,key):
    return '　'.join(f'{k} {v}' for k,v in Counter(r[key] for r in rows).most_common()) or '无'

def comments(path,out):
    rows=read(path,'样本 作品简记 作品链接 可见顺序 主标签 语气 评论意译'.split())
    marks={m['digest']:m['对象'] for m in read(ROOT/'targets.csv')}
    seen,works,phrases={},{},Counter()
    for r in rows:
        url,n=r['作品链接'],r['可见顺序']
        require(url.strip() and n.isdecimal() and int(n)>0 and r['语气'] in list('正中负混') and
                all(r[k].strip() for k in ['样本','作品简记','主标签','评论意译']), '分类或来源有缺漏')
        key=url,int(n)
        require(seen.setdefault(key,r)==r,'同作品顺位冲突，请人工复核')
        work=r['作品简记'],url
        require(works.setdefault(r['样本'],work)==work,'样本编号冲突')
    require(len(set(u for _,u in works.values()))==len(works),'作品重复编号')
    clean=[]
    for (url,n),r in seen.items():
        item={k:r[k] for k in '样本 可见顺序 主标签 语气'.split()}
        digest=hashlib.sha256('|'.join(r[k] for k in '作品链接 可见顺序 主标签 语气 评论意译'.split()).encode()).hexdigest()
        item['对象']=marks.get(digest,'未定')
        clean.append(item)
        phrases[url,r['评论意译'].strip()]+=1
    info=f'原表 {len(rows)} 条，按作品链接和顺位去掉完全重复 {len(rows)-len(clean)} 条，保留 {len(clean)} 条，涉及 {len(works)} 部。相同意译额外出现 {sum(phrases.values())-len(phrases)} 次，顺位不同均保留。'
    print(info)
    bywork=[['编号','作品','条数','主标签','语气','作品来源']]
    for code,(name,url) in works.items():
        subset=[r for r in clean if r['样本']==code]
        bywork.append([code,name,len(subset),summary(subset,'主标签'),summary(subset,'语气'),url])
    targets=[['对象（复核推断）','条数','原表语气']]
    for target in ['角色','作品','制作','未定']:
        subset=[r for r in clean if r['对象']==target]
        targets.append([target,len(subset),summary(subset,'语气')])
    print(summary(clean,'主标签'),summary(clean,'语气'),targets)
    page(out/'comments.html','可见评论里，观众在谈什么？',[
        ('样本与去重',info),('主标签',summary(clean,'主标签')),('语气',summary(clean,'语气')),
        ('按作品回查',bywork),('情绪指向',targets),
        ('解读边界','原表人工主标签与语气照录。对象依据意译另判，角色含关系，作品含故事与信息，制作含技法与画面。替角色抱不平不能等同于差评。可见排序、粉丝聚集和选题都会影响结果，无法识别独立人数或推断全体观众。四项未命名互动位置不参与统计。'),
        ('下一集预注册提案','让门垫在开头和揭晓时各出现一次。预测同平台发布后 72 小时按最新排序取前 30 条非作者一级评论，至少 3 条主动把门垫与等人联系起来。少于 3 条则预测失败，未满 30 条暂不判断。标题与置顶不提示门垫，另记跟风复述和对白直接提示，过线也不能证明道具导致回看。'),
        ('回查索引（省略文本及用户信息）',[list(clean[0])]+[list(r.values()) for r in clean] if clean else '无数据')])

BASE='platform account_alias post_id version observed_at age_hours platform_definition source duration_s views'.split()
EXTRA='scope start_h denominator traffic_source completion_rate completed completion_base avg_watch_s likes comments saves shares follows unfollows retention_3s retention_5s retention_drop_s curve impressions opens shot_id comment_sample_size comment_order dominant_topic counter_evidence next_test'.split()

def number(v):
    x=float(v)
    require(math.isfinite(x) and x>=0,'非有限数或负数')
    return x

def ratio(v):
    x=number(v.rstrip('%'))/100 if v.endswith('%') else number(v)
    require(x<=1 and v.count('%')<=1,'比例超界')
    return x

def timestamp(v):
    x=dt.datetime.fromisoformat(v.replace('Z','+00:00'))
    require(x.tzinfo,'缺时区')
    return x

def metrics(path,out,mapping=None,shots=P/'shotplan.csv',fps=30,version='等电梯-plan'):
    cfg=json.loads(Path(mapping).read_text()) if mapping else {}
    cols,defaults=cfg.get('columns',{}),cfg.get('constants',{})
    fields=set(BASE+EXTRA)
    require(set(cols).isdisjoint(defaults) and set(cols)|set(defaults)<=fields and len(set(cols.values()))==len(cols),'映射冲突')
    required=set(BASE+['scope','start_h','denominator'])-set(defaults)
    rows=read(path,list(cols.values())+([cols.get(k,k) for k in required] if mapping else BASE))
    plan=read(shots,['shot_id','in_frame','out_frame'])
    require(fps>0 and math.isfinite(fps), "帧率错误")
    seen={}
    result=[]
    for i,raw in enumerate(rows,2):
        r={k:str(defaults.get(k,raw.get(cols.get(k,k),''))).strip() for k in fields if not mapping or k in cols or k in defaults}
        require(all(r.get(k) for k in BASE+['scope','start_h','denominator']),f'第{i}条缺口径或基本值')
        require(r['platform'] in CHANNELS and r['scope'] in ['累计','新增'],'平台或窗口类型错误')
        timestamp(r['observed_at'])
        start,end,d,v=map(number,[r['start_h'],r['age_hours'],r['duration_s'],r['views']])
        require(start<end and (r['scope']!='累计' or start==0) and d>0,'窗口或时长错误')
        key=tuple(r.get(k,'') for k in ['platform','account_alias','post_id','version','scope','traffic_source','denominator','platform_definition'])+(start,end)
        if key in seen:
            require(seen[key]==r,'同窗口数据冲突')
            continue
        seen[key]=r
        counts={}
        for k in 'views impressions opens comment_sample_size completed completion_base likes comments saves shares follows unfollows'.split():
            if r.get(k):
                require(r[k].isdecimal(),'计数须为非负整数 '+k)
                counts[k]=int(r[k])
        derived={}
        for k in ['completion_rate','retention_3s','retention_5s']:
            if r.get(k):
                derived[k]=ratio(r[k])
        if r.get('avg_watch_s'):
            avg=number(r['avg_watch_s'])
            if v: derived['平均观看比例']=avg/d
        if counts.get('completion_base') and 'completed' in counts:
            derived['计算完播率']=ratio(str(counts['completed']/counts['completion_base']))
        if v:
            for k in 'likes comments saves shares follows'.split():
                if k in counts: derived['每千播放_'+k]=counts[k]*1000/v
            if all(k in counts for k in ['likes','comments','saves','shares']):
                derived['每千播放四项互动']=sum(counts[k] for k in ['likes','comments','saves','shares'])*1000/v
        if 'follows' in counts and 'unfollows' in counts:
            derived['净增关注']=counts['follows']-counts['unfollows']
        points=[]
        if r.get('curve'):
            for pair in r['curve'].split('|'):
                a,b=pair.split(':')
                points.append((number(a),ratio(b)))
            require(all(t<=d for t,_ in points) and all(a[0]<b[0] for a,b in zip(points,points[1:])),'切片秒点错误')
        events=[]
        def locate(t):
            require(t<=d,'秒点越界')
            if r['version']!=version or not plan or abs(int(plan[-1]['out_frame'])/fps-d)>0.5/fps:
                return '片版或时长未匹配'
            return ','.join(s['shot_id'] for s in plan if int(s['in_frame'])<=t*fps<int(s['out_frame'])) or '无对应帧'
        if r.get('retention_drop_s'):
            t=number(r['retention_drop_s'])
            events.append(['后台标记',t,locate(t)])
        for (a,x),(b,y) in zip(points,points[1:]):
            if round(x-y,8)>=0.05:
                events.append(['相邻下降百分点',round((x-y)*100,3),a,locate(a),b,locate(b)])
        result.append(dict(row=i,raw=r,group='不足60秒' if d<60 else '60至不足120秒' if d<120 else '120至不足180秒' if d<180 else '180秒起',derived=derived,events=events))
    print('后台记录',len(result),'去重',len(rows)-len(result))
    save(out/'metrics.json',result)
    blocks=[('口径','按平台、账号、作品、片版、时长组、流量来源和同定义同窗口比较。累计快照不得相加。相邻切片下降至少 5 个百分点仅供回看两个端点，间隔不同不可直接比较，无法推断原因。比例以小数表示。' if result else '无后台数据，无法判断观看、互动或流失。')]
    for item in result:
        r=item['raw']
        blocks.append((' · '.join([r['platform'],r['post_id'],item['group'],r['scope'],r['start_h']+'–'+r['age_hours']+'h']),[['字段','值']]+[[k,v] for k,v in {**r,**item['derived'],'秒点':item['events']}.items() if v!='']))
    page(out/'metrics.html','后台复盘',blocks)
    return result

COPY=[
('楼下投诉我家半夜剁馅，可我家没人会包饺子','每晚十一点半，谁在敲？','听到第三声，金毛已经想好了饺子馅。'),
('合租后才知道，原来有人每天等我下班','门口那块垫子','你家的小动物，会在哪儿等你回家？'),
('搬来 707 后，每晚回家都有人装睡','它说它在等电梯','它嘴上说等电梯，耳朵却一直朝着门口。')]

def publish(path,out,episode):
    header=(P/'publish-template.csv').read_text().strip().split(',')
    rows=read(path,header)
    require(all(r['platform'] in CHANNELS and r['episode'].strip() for r in rows),'平台或集名不明确')
    drafts=[]
    blocks=[('仅限离线','所有结果禁止发送。历史记录需完整，状态未知先核对后台。封面需核对手机缩略图、画幅、安全区、标题裁切和剧透。')]
    for channel,(title,cover,caption) in zip(CHANNELS,COPY):
        matches=[r for r in rows if r['platform']==channel and r['episode']==episode]
        r=matches[0] if len(matches)==1 else {}
        problems=[]
        if len(matches)!=1: problems.append('缺唯一清单记录')
        if r.get('remote_status')!='已核实未发布' or any(r.get(k) for k in ['remote_id','permalink']) or not r.get('readback_at'):
            problems.append('状态未确认或已存在，锁定防重发')
        if any(x is not r and x['platform']==channel and r.get('master_hash') and x['master_hash']==r['master_hash'] for x in rows):
            problems.append('同平台片版重复')
        for k in 'account_alias version master_hash title caption tags ai_disclosure rights_source cover_brief'.split():
            if not r.get(k,'').strip(): problems.append('缺 '+k)
        for k in 'rights_review preview_review authorization account_review ai_review version_review'.split():
            if r.get(k)!='已确认': problems.append('待确认 '+k)
        if r.get('mode')!='dry-run': problems.append('模式未核对')
        try:
            t=timestamp(r['scheduled_time'])
            now=dt.datetime.now(dt.timezone.utc)
            require(timestamp(r['readback_at'])<=now<t and r['timezone']=='Asia/Shanghai' and t.utcoffset()==dt.timedelta(hours=8),'时间错误')
        except (KeyError,ValueError):
            problems.append('排期、上海时区或回读时间待核对')
        for k in ['master_file','cover_file']:
            f=Path(path).resolve().parent/r.get(k,'')
            if not f.is_file() or not f.stat().st_size:
                problems.append('缺成片' if k=='master_file' else '缺封面')
                continue
            if k=='master_file':
                h=hashlib.sha256()
                with f.open('rb') as stream:
                    for chunk in iter(lambda:stream.read(1048576),b''): h.update(chunk)
                if h.hexdigest()!=r.get('master_hash'): problems.append('成片哈希不符')
                try:
                    probe=subprocess.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-f','mov','-show_entries','stream=codec_type,duration','-of','json',str(f)],timeout=30)
                    streams=json.loads(probe)['streams']
                    require(any(s['codec_type']=='video' and number(s.get('duration',0))>=120 for s in streams) and any(s['codec_type']=='audio' for s in streams),'缺音视频')
                except (OSError,ValueError,KeyError,subprocess.SubprocessError):
                    problems.append('无法验证 MP4/MOV 音轨与至少120秒视频')
        if episode!='等电梯': title=cover=caption='待拟'
        draft={'平台':channel,'集名':episode,'标题':r.get('title') or title,'正文':r.get('caption') or caption,'标签':r.get('tags') or '#707动物合租屋 #萌宠情景喜剧','封面':r.get('cover_brief') or cover,'声明':r.get('ai_disclosure') or '待按实填明 AI 画面、配音及平台标识','授权来源':r.get('rights_source') or '待核对素材、角色、音乐、声音与商用许可','账号':r.get('account_alias') or '待定','时间':r.get('scheduled_time') or '待定','片版':r.get('version') or '待定','状态':'阻断' if problems else '仅供人工复核','可发送':False,'问题':'；'.join(problems)}
        drafts.append(draft)
        print(channel,draft['状态'],len(problems))
        blocks.append((channel,[['项目','离线草案']]+list(draft.items())))
    save(out/'drafts.json',drafts)
    page(out/'drafts.html','发布前检查 · '+episode,blocks)
    return drafts

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--comments',default=R/'comments-60.csv')
    p.add_argument('--metrics',default=R/'metrics-template.csv')
    p.add_argument('--mapping')
    p.add_argument('--shots',default=P/'shotplan.csv')
    p.add_argument('--fps',type=float,default=30)
    p.add_argument('--version',default='等电梯-plan')
    p.add_argument('--publish',default=P/'publish-template.csv')
    p.add_argument('--episode',default='等电梯')
    p.add_argument('--out',default='report')
    a=p.parse_args()
    out=(ROOT/a.out).resolve()
    require(ROOT in out.parents and a.fps>0,'输出须在 operations 下且帧率为正')
    out.mkdir(parents=True,exist_ok=True)
    comments(a.comments,out)
    metrics(a.metrics,out,a.mapping,a.shots,a.fps,a.version)
    publish(a.publish,out,a.episode)
