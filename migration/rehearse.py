"""Local rehearsal only. Target must be an empty, schema-only Wiki.js clone."""
import hashlib, json, re, subprocess as sp, sys, os, uuid, tarfile, tempfile, unicodedata
from pathlib import Path
from collections import Counter

backup = Path(sys.argv[1]).resolve()
pandoc = os.getenv('PANDOC','pandoc')
target = ['docker','exec','-i','kaiwiki-rehearsal','psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres','-d','rehearsal']
def source(fields, tables):
    sql = 'SELECT JSON_ARRAY('+fields+') FROM '+tables
    result = sp.check_output(['docker','exec','-i','kaiwiki-source-20261222','sh','-ec',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mariadb --default-character-set=utf8mb4 -uroot -BNr wiki'],input=sql.encode())
    return [json.loads(line) for line in result.split(b'\n') if line]

def dump(name, rows):
    print('COPY '+name+' FROM STDIN;',file=out)
    for row in rows:
        print('\t'.join(r'\N' if v is None else str(v).replace('\\','\\\\').replace('\n',r'\n').replace('\r',r'\r').replace('\t',r'\t') for v in row),file=out)
    print(r'\.',file=out)

def stamp(t):
    return "date_format("+t+",'%Y-%m-%dT%H:%i:%s.000Z')"

def norm(s):
    return unicodedata.normalize('NFC',s.replace('_',' ').strip())

def file_rows():
    files=source("img_name,img_size,img_sha1,img_major_mime,img_minor_mime,img_actor,"+stamp('img_timestamp'),"image")
    expected={norm(f[0]):f for f in files}
    folder=Path(tempfile.mkdtemp(prefix='kaiwiki-files-',dir=os.getenv('TMPDIR','/private/tmp')))
    print('Private file staging:',folder,flush=True)
    with tarfile.open(backup/'images.tar.gz','r|gz') as tar:
        for item in tar:
            if not item.isfile() or not re.fullmatch('images/[0-9a-f]/[0-9a-f]{2}/[^/]+',item.name): continue
            row=expected.pop(norm(Path(item.name).name),None)
            if not row: continue
            name,size,sha,major,minor,actor,date=row
            uid=str(uuid.uuid5(uuid.NAMESPACE_URL,'kaiwiki/image/'+name))
            suffix=Path(name).suffix.lower()
            stored=uid+(suffix if re.fullmatch(r'\.[a-z0-9]{1,10}',suffix) else '')
            digest=hashlib.sha1()
            with (folder/stored).open('xb') as f:
                src=tar.extractfile(item)
                while block:=src.read(1048576):
                    digest.update(block)
                    f.write(block)
            if item.size!=size or int(sha,36)!=int(digest.hexdigest(),16): raise ValueError('Image integrity mismatch')
            yield uid,name,stored,size,major+'/'+minor,actor,date
    if expected: raise ValueError(f'{len(expected)} missing images')

if __name__=='__main__' and sys.argv[-1]=='files':
    os.umask(0o077)
    with tempfile.TemporaryFile(mode='w+') as out:
        print('BEGIN; CREATE TABLE mw_file(id uuid primary key,name text,stored text,size int,mime text,actor int,stamp timestamptz);',file=out)
        dump('mw_file',file_rows())
        print('COMMIT;',file=out)
        out.seek(0)
        sp.run(target,stdin=out,check=True)
    sys.exit()

import xml.etree.ElementTree as ET
import gzip
ns={}
with gzip.open(backup/'pages.xml.gz') as xml:
    for _,el in ET.iterparse(xml):
        if el.tag.endswith('}namespace'): ns[int(el.get('key'))]=el.text or ''
        if el.tag.endswith('}siteinfo'): break
pages=[]
paths={}
used=set()
for pid,n,title,latest,redirect,model in source('page_id,page_namespace,page_title,page_latest,page_is_redirect,page_content_model','page order by page_id'):
    title=(ns[n]+':' if ns[n] else '')+norm(title)
    path='/'.join(re.sub(r'[^\w:-]+','-',part.lower()).strip('-') or 'mw' for part in title.split('/'))
    if path in used or len(path)>240 or path in ('allpages','wanted','_new'): path='mw-page/'+str(pid)
    while path in used: path+='-x'
    used.add(path)
    paths[title]=path
    pages.append((pid,n,title,path,latest,redirect,model,hashlib.sha1(('en|'+path+'|').encode()).hexdigest()))
retry = sys.argv[-1]=='retry'
rev=[] if retry else source('rev_id,rev_page,rev_actor,'+stamp('rev_timestamp')+''',rev_minor_edit,rev_deleted,rev_len,
if(rev_deleted,null,comment_text),if(rev_deleted,null,hex(old_text))''',
'''revision join slots on slot_revision_id=rev_id join slot_roles on role_id=slot_role_id and role_name='main'
 join content on content_id=slot_content_id join text on old_id=substring(content_address,4)
 join comment on comment_id=rev_comment_id order by rev_page,rev_timestamp,rev_id''')
models={p[0]:p[6] for p in pages}
stats=Counter()
def protect(m):
    value=m.group()
    if value.startswith('[['):
        key,_,label=value[2:-2].partition('|')
        name=norm(key.split('#')[0].lstrip(':'))
        if name in paths and not name.startswith(('파일:','분류:')) and '#' not in key:
            value='['+(label or key)+'](/docs/'+paths[name]+')'
    token='KAIMWTOKEN'+str(len(tokens))+'END'
    tokens[token]=value
    return token

def convert(rows):
    global tokens
    tokens={}
    batch=[]
    for r in rows:
        raw=bytes.fromhex(r[-1]).decode() if r[-1] else ''
        r[-1]=raw
        if r[5]: r.append('비공개 판본')
        elif models[r[1]]!='wikitext': r.append('~~~text\n'+raw+'\n~~~')
        else:
            batch.append(r)
    if not batch: return
    sep='KAIWIKIBREAK'+uuid.uuid4().hex
    texts=[re.sub(r'\[\[[^\[\]\n]*\]\]|\{\{|\}\}',protect,r[-1]) for r in batch]
    try:
        result=sp.run([pandoc,'-f','mediawiki','-t','gfm','--wrap=none'],input=('\n\n'+sep+'\n\n').join(texts),text=True,capture_output=True,timeout=12,check=True)
        parts=result.stdout.split(sep)
        if len(parts)!=len(batch): raise ValueError()
    except (ValueError,sp.CalledProcessError,sp.TimeoutExpired):
        parts=['']*len(batch)
    for r,part in zip(batch,parts):
        if not part.strip() and r[-1].strip():
            stats['fallback']+=1
            r.append(r[-1])
        else:
            r.append(re.sub('KAIMWTOKEN[0-9]+END',lambda m:tokens.get(m.group(),m.group()),part.strip()))
if retry:
    from concurrent.futures import ThreadPoolExecutor
    import threading
    local=threading.local()
    def single(row):
        rid,raw=row.split('|')
        raw=bytes.fromhex(raw).decode()
        local.tokens={}
        marker=uuid.uuid4().hex
        def encode(m):
            key=marker+str(len(local.tokens))+'END'
            local.tokens[key]=m.group()
            return key
        text=re.sub(r'\[\[[^\[\]\n]*\]\]|\{\{|\}\}',encode,raw)
        try:
            body=sp.run([pandoc,'-f','mediawiki','-t','gfm','--wrap=none'],input=text,text=True,capture_output=True,timeout=5,check=True).stdout.strip()
        except (sp.CalledProcessError,sp.TimeoutExpired):
            return rid,None
        if any(body.count(k)!=1 for k in local.tokens): return rid,None
        body=re.sub(marker+'[0-9]+END',lambda m:local.tokens[m.group()],body)
        return rid,body or None
    query="""SELECT rid,encode(convert_to(raw,'UTF8'),'hex') FROM mw_rev JOIN mw_page USING(pid)
      WHERE model='wikitext' AND hidden=0 AND raw=body AND raw ~ '[{}<>]|^==|^#|^\\*|\\[\\['"""
    candidates=sp.check_output(target+['-Atc',query],text=True).splitlines()
    print('Review candidates',len(candidates),flush=True)
    with ThreadPoolExecutor(4) as pool, tempfile.TemporaryFile(mode='w+') as out:
        print('BEGIN; CREATE TEMP TABLE retry(rid int primary key,body text);',file=out)
        dump('retry',pool.map(single,candidates))
        print("""
        CREATE TABLE mw_review AS SELECT r.rid, r.body IS NULL AS needs_review, r.body IS DISTINCT FROM m.body AND r.body IS NOT NULL AS changed FROM retry r JOIN mw_rev m USING(rid);
        UPDATE mw_rev m SET body=r.body FROM retry r WHERE r.rid=m.rid AND r.body IS NOT NULL;
        UPDATE pages p SET content=r.body FROM mw_page m JOIN retry r ON r.rid=m.latest WHERE p.id=m.pid AND r.body IS NOT NULL;
        UPDATE "pageHistory" h SET content=r.body FROM mw_version v JOIN retry r USING(rid) JOIN mw_rev m USING(rid)
          WHERE h.id=v.vid+1 AND h."pageId"=m.pid AND r.body IS NOT NULL;
        SELECT needs_review,changed,count(*) FROM mw_review GROUP BY 1,2;
        COMMIT;
        """,file=out)
        out.seek(0)
        sp.run(target,stdin=out,check=True)
    sys.exit()
for i in range(0,len(rev),100):
    convert(rev[i:i+100])
    if i%2000==0: print('Processed',i,flush=True)
print('Conversion',len(rev),stats,flush=True)
with tempfile.TemporaryFile(mode='w+') as out:
    print("""BEGIN;
CREATE TABLE mw_account(uid int primary key,name text,email text,verified boolean,registration text);
CREATE TABLE mw_actor(aid int primary key,uid int);
CREATE TABLE mw_page(pid int primary key,ns int,title text,path text unique,latest int,redirect boolean,model text,hash text);
CREATE TABLE mw_rev(rid int primary key,pid int references mw_page,actor int references mw_actor,stamp text,minor boolean,hidden int,bytes int,msg text,raw text,body text);
""",file=out)
    dump('mw_account',source('user_id,user_name,user_email,user_email_authenticated is not null,'+stamp('user_registration'),'user'))
    dump('mw_actor',source('actor_id,actor_user','actor'))
    dump('mw_page',pages)
    dump('mw_rev',rev)
    print('COMMIT;',file=out)
    out.seek(0)
    sp.run(target,stdin=out,check=True)
