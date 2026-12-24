"""Extend the two-document preview. Run once after disabling guest access."""
from pathlib import Path
import subprocess as sp
import tempfile
import json,re
from urllib.request import urlopen
from urllib.error import HTTPError

def client(name,db):
    return ['docker','exec','-i',name,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-d',db]
src=client('kaiwiki-rehearsal','rehearsal')
dst=client('kai-preview-db','preview')
try:
    urlopen('http://127.0.0.1:3210/docs/migration-check')
    raise RuntimeError('Preview login gate required')
except HTTPError as e:
    if e.code!=401: raise
def mysql(query):
    result=sp.check_output(['docker','exec','-i','kaiwiki-source-20261222','sh','-ec',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mariadb -uroot -BNr --default-character-set=utf8mb4 wiki'],input=query.encode())
    return [json.loads(x) for x in result.splitlines()]
links=mysql("SELECT JSON_ARRAY(rd_from,p.page_id,convert(rd_fragment using utf8mb4)) FROM redirect LEFT JOIN page p ON p.page_namespace=rd_namespace AND p.page_title=rd_title AND coalesce(rd_interwiki,'')=''")
categories=mysql("SELECT JSON_ARRAY(cl_from,convert(cl_to using utf8mb4)) FROM categorylinks")
def tag(t):
    return '분류:'+re.sub('[A-Z~]',lambda m:'~'+m.group().lower(),t.replace('_',' '))
with tempfile.TemporaryFile(buffering=0) as stream:
    def sql(s): stream.write((s+'\n').encode())
    def copy(name,fields,query):
        sql('COPY '+name+' ('+fields+') FROM STDIN;')
        sp.run(src+['-c','COPY ('+query+') TO STDOUT'],stdout=stream,check=True)
        sql(r'\.')
    sql("""BEGIN;
    DO $$ BEGIN
    IF current_database()<>'preview' OR NOT EXISTS(SELECT FROM groups WHERE id=2 AND permissions::jsonb='[]')
       OR (SELECT count(*) FROM pages WHERE id IN (298,4259))<>2 THEN RAISE EXCEPTION 'Preview not ready'; END IF;
    END $$;
    CREATE TABLE mw_preview_page(original int primary key,target int unique);
    CREATE TABLE mw_preview_revision(original int primary key,target int unique);
    CREATE TEMP TABLE people (LIKE users INCLUDING DEFAULTS);
    """)
    keys='email,"providerKey","isActive","isSystem","isVerified","createdAt","updatedAt","localeCode","defaultEditor"'
    copy('people','id,name,'+keys,"select id+10,'Contributor '||id,"+keys+' from users')
    sql('INSERT INTO users SELECT * FROM people ON CONFLICT(id) DO NOTHING;')
    copy('mw_preview_page','original,target','select id,case when id in (298,4259) then id else id+100000 end from pages')
    copy('mw_preview_revision','original,target','select rid,case when "pageId" in (298,4259) then vid else vid+100000 end from mw_version join "pageHistory" on id=vid')
    keys='path,title,hash,description,content,"contentType","editorKey","localeCode","isPrivate","createdAt","publishStartDate","publishEndDate"'
    copy('pages','id,'+keys+',"isPublished","authorId","creatorId","updatedAt",extra,toc',
         'select id+100000,'+keys+',false,"authorId"+10,"creatorId"+10,"updatedAt",extra,toc from pages where id not in (298,4259)')
    copy('"pageHistory"','id,'+keys+',"pageId","versionDate",action,"isPublished","authorId"',
         'select id+100000,'+keys+',"pageId"+100000,"versionDate",action,false,"authorId"+10 from "pageHistory" where "pageId" not in (298,4259)')
    keys='edit_message,is_minor,created_at,updated_at,byte_size,byte_diff'
    copy('wiki_revision_meta','page_id,version_id,author_id,author_name,'+keys,
         "select page_id+100000,version_id+100000,author_id+10,'Contributor '||author_id,"+keys+' from wiki_revision_meta where page_id not in (298,4259)')
    sql('CREATE TABLE IF NOT EXISTS wiki_file_versions(upload_id uuid PRIMARY KEY REFERENCES uploads(id),root_id uuid NOT NULL REFERENCES uploads(id),author_id integer,message text NOT NULL DEFAULT \'\');')
    keys='id,original_name,stored_name,mime_type,size,path,url,created_at'
    copy('uploads',keys,'select '+keys+' from uploads')
    copy('wiki_file_versions','upload_id,root_id,author_id,message','select upload_id,root_id,author_id+10,message from wiki_file_versions')
    sql("""CREATE TABLE mw_preview_redirect(src int primary key,dest int,fragment text);
    CREATE TEMP TABLE cats(pid int,label text);
    COPY mw_preview_redirect FROM STDIN;""")
    def send(rows):
        for row in rows:
            sql('\t'.join(r'\N' if x is None else str(x).replace('\\','\\\\').replace('\n','\\n').replace('\r','\\r').replace('\t','\\t') for x in row))
        sql(r'\.')
    send(links)
    sql("COPY cats FROM STDIN;")
    send((pid,tag(t)) for pid,t in categories)
    sql("""
    INSERT INTO tags(tag,title,"createdAt","updatedAt") SELECT DISTINCT label,label,now(),now() FROM cats;
    INSERT INTO "pageTags"("pageId","tagId") SELECT DISTINCT m.target,t.id FROM cats c JOIN tags t ON t.tag=c.label JOIN mw_preview_page m ON m.original=c.pid;
    UPDATE pages p SET content='#넘겨주기 [[wiki:'||d.target||']]'
    FROM mw_preview_redirect r JOIN mw_preview_page s ON r.src=s.original JOIN mw_preview_page d ON r.dest=d.original
    WHERE p.id=s.target AND coalesce(r.fragment,'')='' AND p.content<>'비공개 판본';
    UPDATE pages SET render='',toc='[]' WHERE content='' AND render IS NULL;
    DO $$ BEGIN
    IF (SELECT count(*) FROM pages p JOIN mw_preview_page m ON m.target=p.id)<>6115
    OR (SELECT count(*) FROM "pageHistory" h JOIN mw_preview_revision v ON v.target=h.id JOIN wiki_revision_meta r ON r.page_id=h."pageId" AND r.version_id=h.id)<>17082
    OR (SELECT count(*) FROM uploads)<>980 THEN RAISE EXCEPTION 'Invalid counts'; END IF;
    END $$;
    """)
    for table in ['users','pages','"pageHistory"']:
        sql(f"SELECT setval(pg_get_serial_sequence('{table}','id'),max(id)) FROM {table};")
    sql('COMMIT;')
    stream.seek(0)
    sp.run(dst,stdin=stream,check=True)
