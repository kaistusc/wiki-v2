"""Repair text that the first conversion damaged, only on pages nobody edited since. Never connects to a database."""
import argparse, difflib, hashlib, html, json, os, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from wikitext import convert, copy_line, norm, page_path, to_markdown

HIDDEN='비공개 판본'
# Old page numbers: 414 with lost headings or stray "\", 5140 (public text dropped), 2339 (heading reported, not reproduced),
# 2089 (footnotes moved away, like 2149) and the 29 pages that may have received footnotes of others.
IDS=[int(x) for x in """
239 1818 1894 2002 2041 2089 2126 2149 2240 2275 2324 2339 2397 2962 3003 3047 3132 3141 3145 3148 3154 3160 3212 3231 3234 3240 3260 3264 3265 3267
3268 3270 3272 3277 3280 3281 3283 3284 3285 3289 3300 3301 3302 3308 3310 3317 3318 3319 3326 3329 3332 3336 3340 3346 3354 3357 3370 3372 3377 3381
3384 3389 3391 3396 3397 3426 3428 3431 3438 3439 3440 3443 3447 3448 3450 3463 3465 3467 3470 3477 3481 3499 3513 3523 3537 3539 3541 3542 3547 3550
3567 3569 3573 3579 3582 3584 3590 3591 3595 3600 3603 3604 3607 3608 3609 3620 3633 3635 3641 3644 3645 3646 3648 3660 3674 3677 3678 3683 3684 3686
3696 3702 3707 3708 3711 3713 3715 3717 3720 3722 3726 3727 3730 3731 3732 3739 3753 3754 3757 3758 3761 3764 3765 3766 3772 3774 3782 3790 3791 3793
3795 3807 3811 3817 3822 3827 3828 3836 3840 3846 3847 3848 3857 3858 3859 3861 3867 3870 3876 3878 3879 3883 3884 3887 3890 3902 3918 3923 3925 3928
3931 3936 3938 3955 3956 3960 3961 3962 3963 3964 3966 3984 3989 3994 3998 3999 4005 4009 4013 4014 4015 4016 4017 4033 4039 4042 4049 4052 4053 4054
4057 4058 4060 4062 4063 4079 4080 4083 4084 4086 4089 4090 4091 4093 4096 4098 4100 4103 4113 4121 4122 4123 4125 4134 4135 4149 4150 4166 4170 4196
4204 4213 4218 4222 4228 4233 4235 4241 4249 4253 4288 4289 4297 4310 4311 4313 4314 4315 4316 4319 4332 4333 4336 4339 4346 4347 4350 4353 4358 4359
4361 4362 4368 4369 4371 4375 4376 4380 4387 4413 4423 4426 4429 4431 4435 4436 4438 4453 4456 4457 4461 4464 4465 4468 4480 4483 4492 4494 4498 4499
4504 4515 4517 4521 4527 4530 4531 4533 4534 4540 4544 4568 4582 4583 4585 4593 4597 4623 4624 4625 4626 4628 4629 4640 4643 4646 4756 4772 4773 4775
4781 4782 4783 4787 4788 4791 4798 4799 4803 4848 4875 4965 4977 4978 4987 5007 5011 5017 5019 5027 5033 5038 5044 5076 5077 5078 5081 5082 5091 5093
5102 5107 5108 5110 5114 5126 5127 5132 5140 5157 5158 5160 5162 5177 5191 5212 5229 5236 5238 5243 5271 5279 5360 5399 5402 5407 5413 5419 5425 5452
5461 5464 5469 5470 5480 5503 5508 5509 5514 5518 5530 5534 5538 5540 5542 5544 5551 5555 5581 5588 5600 5605 5614 5615 5616 5648 5655 5658 5682 5716
5721 5725 5734 5737 5740 5758 5760 5771 5787 5790 5806 5817 5830 5849 5879 5882 5893 5900 5923 5975 5982 5983 6204
""".split()]

def target(pid):
    return pid if pid in (298,4259) else pid+100000

EDITED='EXISTS (SELECT FROM "pageHistory" h WHERE h."pageId"=p.id AND NOT EXISTS (SELECT FROM mw_preview_revision r WHERE r.target=h.id))'
DRAFTED='EXISTS (SELECT FROM mw_draft_backup b WHERE b.id=p.id)'
GUARD="DO $$ BEGIN IF current_database() NOT IN ('preview','participation') THEN RAISE EXCEPTION 'Unexpected database'; END IF; END $$;"

def export_sql():
    return rf"""\set ON_ERROR_STOP on
SET default_transaction_read_only=on;
SELECT json_build_object('id',p.id,'content',p.content,'edited',{EDITED},'drafted',{DRAFTED})
 FROM pages p WHERE p.id IN ({','.join(str(target(i)) for i in IDS)}) ORDER BY p.id;"""

def letters(s):
    return re.sub(r'<br ?/?>|[\W_]+','',s)

MARK=re.compile(r'\[\^(\d+)\]')

def split_notes(s):
    """Returns the body and its trailing footnotes as [(number, text)]."""
    m=re.search(r'(?:^|\n\n)((?:\[\^\d+\]:(?: .*)?(?:\n++[ \t]++.*)*(?:\n+|\Z))+)\Z',s)
    if not m: return s,[]
    return s[:m.start()],re.findall(r'(?ms)^\[\^(\d+)\]:(.*?)(?=\n+\[\^\d+\]:|\s*\Z)',m[1])

def judge(row,page,paths):
    """Returns (state, new content); state None means skip with the second value as the reason."""
    old=row['content']
    if row['drafted']: return None,'위키텍스트로 관리되는 문서'
    if row['edited']: return None,'옮긴 뒤 편집됨'
    if not page or page['model']!='wikitext' or not (page['text'] or '').strip(): return None,'원문 없음'
    text=page['text']
    if old==HIDDEN:
        new=to_markdown(text,paths)
        return ('되살림',new) if new else (None,'변환 실패')
    # The retry pass of rehearse.py kept links as [[...]], so a page may match either form.
    state,links=next((('그대로 적용',p) for p in (paths,{}) if convert(text,p)==old),('살펴볼 것',None))
    for p in (paths,{}) if links is None else (links,):
        new=to_markdown(text,p)
        if new and letters(new)==letters(old): return state,new
    body,notes=split_notes(old)
    for p in (paths,{}):
        new_body,new_notes=split_notes(to_markdown(text,p) or '')
        if letters(MARK.sub('[^]',new_body))!=letters(MARK.sub('[^]',body)) or len(MARK.findall(new_body))!=len(MARK.findall(body)): continue
        kept={letters(t) for _,t in new_notes}
        if {n for n,t in notes if letters(t) not in kept}&{*MARK.findall(body)}: return None,'지울 각주를 본문이 참조함'
        return '각주',to_markdown(text,p)
    return None,'글자가 다름'

def plan(pages,stored,only=None):
    """Returns (changes, skipped)."""
    pages=sorted(pages,key=lambda p:p['id'])
    used,paths=set(),{}
    for p in pages:
        title=norm(p['title'])
        paths[title]=page_path(title,p['id'],used)
    known={target(p['id']):p for p in pages}
    rows=[r for r in stored if not only or r['id'] in only]
    with ThreadPoolExecutor() as pool:
        results=list(pool.map(lambda r:judge(r,known.get(r['id']),paths),rows))
    changes,skipped=[],[]
    for row,(state,new) in zip(rows,results):
        title=known[row['id']]['title'] if row['id'] in known else ''
        if state is None: skipped.append((row['id'],title,new))
        elif new!=row['content']: changes.append({'id':row['id'],'title':title,'state':state,'old':row['content'],'new':new})
    changes.sort(key=lambda c:(('되살림','살펴볼 것','각주','그대로 적용').index(c['state']),c['id']))
    return changes,skipped

def md5(s):
    return hashlib.md5(s.encode()).hexdigest()

def copy(rows):
    return 'COPY fix FROM STDIN;\n'+''.join(copy_line(r)+'\n' for r in rows)+'\\.\n'

def apply_sql(changes):
    return rf"""\set ON_ERROR_STOP on
BEGIN;
{GUARD}
CREATE TABLE IF NOT EXISTS mw_repair_backup(batch text,id int,content text,render text,toc json,applied text,PRIMARY KEY(batch,id));
CREATE TEMP TABLE fix(id int PRIMARY KEY,before text,body text);
{copy((c['id'],md5(c['old']),c['new']) for c in changes)}LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE;
-- Only pages that still hold the reviewed text and were never edited here.
CREATE TEMP TABLE target AS SELECT f.* FROM fix f JOIN pages p USING(id) WHERE md5(p.content)=f.before
 AND NOT {DRAFTED}
 AND NOT {EDITED};
INSERT INTO mw_repair_backup SELECT :'batch',p.id,p.content,p.render,p.toc,md5(target.body) FROM pages p JOIN target USING(id);
-- Parent agenda pages include the original wikitext only while baseline matches the content.
UPDATE mw_live l SET baseline=md5(t.body) FROM target t WHERE l.id=t.id AND l.baseline=t.before;
ALTER TABLE pages DISABLE TRIGGER mw_reformat;
UPDATE pages p SET content=t.body,render=NULL FROM target t WHERE p.id=t.id;
ALTER TABLE pages ENABLE TRIGGER mw_reformat;
SELECT count(*) AS applied FROM target;
SELECT id AS skipped FROM fix EXCEPT SELECT id FROM target ORDER BY 1;
COMMIT;
"""

def rollback_sql(changes):
    return rf"""\set ON_ERROR_STOP on
BEGIN;
{GUARD}
CREATE TEMP TABLE fix(id int PRIMARY KEY,after text);
{copy((c['id'],md5(c['new'])) for c in changes)}LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE target AS SELECT f.after,b.* FROM fix f JOIN pages p USING(id) JOIN mw_repair_backup b USING(id)
 WHERE b.batch=:'batch' AND md5(p.content)=f.after
 AND NOT {EDITED};
UPDATE mw_live l SET baseline=md5(t.content) FROM target t WHERE l.id=t.id AND l.baseline=t.after;
ALTER TABLE pages DISABLE TRIGGER mw_reformat;
UPDATE pages p SET content=t.content,render=t.render,toc=t.toc FROM target t WHERE p.id=t.id;
ALTER TABLE pages ENABLE TRIGGER mw_reformat;
SELECT count(*) AS restored FROM target;
SELECT id AS skipped FROM fix EXCEPT SELECT id FROM target ORDER BY 1;
COMMIT;
"""

def review_html(changes,skipped):
    out=['<!doctype html><meta charset=utf-8><title>본문 보정 전·후</title><style>body{font:14px sans-serif;max-width:1100px;margin:2em auto}'
         'pre{white-space:pre-wrap;background:#f6f6f6;padding:.6em}del{color:#a00;text-decoration:none}ins{color:#070;text-decoration:none}</style>'
         f'<h1>본문 보정 전·후</h1><p>바뀔 문서 {len(changes)}건, 제외 {len(skipped)}건(skipped.tsv)</p>']
    noted=[c for c in changes if c['state']=='각주']
    out.append(f"<p><b>각주 때문에 바뀌는 문서 {len(noted)}건</b> (전 → 후 각주 수)</p><ul>"
               +''.join(f"<li>{c['id']} {html.escape(c['title'])}: {len(split_notes(c['old'])[1])} → {len(split_notes(c['new'])[1])}</li>" for c in noted)+'</ul>')
    for c in changes:
        lines=list(difflib.unified_diff(c['old'].split('\n'),c['new'].split('\n'),lineterm='',n=0))[2:]
        tag=lambda l:{'-':'del','+':'ins'}.get(l[0],'span')
        out.append(f"<h2>{c['id']} {html.escape(c['title'])} <small>{c['state']}</small></h2><pre>"
                   +'\n'.join(f'<{tag(l)}>{html.escape(l)}</{tag(l)}>' for l in lines)+'</pre>')
    return '\n'.join(out)

def check():
    text='가<br />\n==제목==\n역 C:\\dir 끝\\.\n\n<pre>\n\\.\n\t탭\\\n</pre>\n[[문서]]'
    names=['문서','정상','재시도','숨김','편집','글자','위키텍스트','그대로','버전','원문없음']
    pages=[{'id':i,'ns':0,'title':t,'model':'wikitext','text':text} for i,t in enumerate(names,1)]
    pages[7]['text']='바뀔 것 없음'
    pages[9]['text']=None
    old,new=convert(text,{'문서':'문서'}),to_markdown(text,{'문서':'문서'})
    row=lambda i,content,edited=False,drafted=False:{'id':100000+i,'content':content,'edited':edited,'drafted':drafted}
    stored=[row(2,old),row(3,convert(text,{})),row(4,HIDDEN),row(5,old,edited=True),row(6,old+' 추가'),
            row(7,old,drafted=True),row(8,'바뀔 것 없음'),row(9,old.replace('가','**가**')),row(10,old)]
    changes,skipped=plan(pages,stored)
    assert {c['id']:c['state'] for c in changes}=={100002:'그대로 적용',100003:'그대로 적용',100004:'되살림',100009:'살펴볼 것'}
    assert [c['state'] for c in changes][:2]==['되살림','살펴볼 것']
    body={c['id']:c['new'] for c in changes}
    assert body[100002]==body[100004]==new and '## 제목' in new
    assert '[[문서]]' in body[100003] and '[문서](/docs/문서)' in new
    assert sorted(s[0] for s in skipped)==[100005,100006,100007,100010]
    assert [c['id'] for c in plan(pages,stored,{100002})[0]]==[100002]
    # A tail that is not all footnotes must be rejected quickly, not after exponential backtracking.
    many='\n\n'.join(f'[^{n}]: a\n\n    b\n    c' for n in range(1,41))
    assert split_notes('본문\n\n'+many+'\n\n끝')[1]==[]
    assert len(split_notes('본문\n\n'+many)[1])==40
    # Footnotes: the first conversion moved them to the last page of a batch and renumbered the marks.
    pages+=[{'id':11,'ns':0,'title':'각주','model':'wikitext','text':'가<ref>하나</ref> 나<ref>둘</ref><br />\n\n다'},
            {'id':12,'ns':0,'title':'받음','model':'wikitext','text':'가 나'}]
    lost,alien='가[^7] 나[^8]\\\n\n다','\n\n[^7]: 하나\n\n    이어짐\n\n[^9]:\n\n[^8]: 둘'
    def one(i,content):
        done,out=plan(pages,[row(i,content)])
        return (done[0]['state'],done[0]['new']) if done else out[0][2]
    assert one(11,lost)==('각주','가[^1] 나[^2]\n\n다\n\n[^1]: 하나\n\n[^2]: 둘')
    assert one(11,lost+'\n\n[^9]: 남의 것')==one(11,lost)
    assert one(12,'가 나'+alien)==('각주','가 나')
    assert one(12,'가 라'+alien)=='글자가 다름'
    assert one(12,'가 나'+alien+'\n\n새 문단')=='글자가 다름'
    assert one(12,'가[^7] 나'+alien)=='글자가 다름'
    assert one(11,lost+'\n\n[^7]: 다른 각주')=='지울 각주를 본문이 참조함'
    assert '각주 때문에 바뀌는 문서 1건' in review_html(plan(pages,[row(12,'가 나'+alien)])[0],[])
    sql=apply_sql(changes)
    rows=sql.split('COPY fix FROM STDIN;\n')[1].split('\n\\.\n')[0].split('\n')
    unescape=lambda s:re.sub(r'\\(.)',lambda m:{'n':'\n','t':'\t','r':'\r'}.get(m[1],m[1]),s)
    copied=[[unescape(x) for x in r.split('\t')] for r in rows]
    assert copied==[[str(c['id']),md5(c['old']),c['new']] for c in changes]
    assert rollback_sql(changes).count('\n\\.\n')==1
    print('ok')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    command=parser.add_subparsers(dest='command',required=True)
    command.add_parser('check')
    command.add_parser('export-sql')
    review=command.add_parser('review')
    review.add_argument('pages',type=Path)
    review.add_argument('stored',type=Path)
    review.add_argument('outdir',type=Path)
    review.add_argument('--only',type=lambda s:{int(x) for x in s.split(',')},default=set())
    args=parser.parse_args()
    if args.command=='check': check()
    elif args.command=='export-sql': print(export_sql())
    else:
        stored=[json.loads(line) for line in args.stored.read_text().split('\n') if line]
        missing=(args.only or {target(i) for i in IDS})-{r['id'] for r in stored}
        changes,skipped=plan(json.loads(args.pages.read_text()),stored,args.only)
        skipped+=[(i,'','저장본 없음') for i in sorted(missing)]
        os.umask(0o077)
        args.outdir.mkdir(parents=True,exist_ok=True)
        for name,text in [('review.html',review_html(changes,skipped)),('apply.sql',apply_sql(changes)),('rollback.sql',rollback_sql(changes)),
                          ('skipped.tsv','id\ttitle\treason\n'+''.join(f'{i}\t{t}\t{r}\n' for i,t,r in skipped))]:
            (args.outdir/name).write_text(text)
        print('changes',len(changes),'footnotes',[c['id'] for c in changes if c['state']=='각주'],'skipped',len(skipped))
