"""Supply latest, unrestricted text only to the isolated conversion parser."""
import json, subprocess, sys
from xml.sax.saxutils import escape

def rows():
    query="""select json_build_array(p.pid,p.ns,p.title,p.model,r.raw,p.redirect)
      from mw_page p join mw_rev r on r.rid=p.latest
      where (r.hidden&1)=0 and (p.model='wikitext' or p.model='Scribunto')
      and p.ns in (0,4,6,10,12,14,100,828) order by p.pid"""
    data = subprocess.check_output(['docker','exec','kaiwiki-rehearsal','psql','-XqAt','-U','postgres','-d','rehearsal','-c',query])
    for line in data.split(b'\n'):
        if line: yield json.loads(line)

if sys.argv[1]=='xml':
    print('<mediawiki xmlns="http://www.mediawiki.org/xml/export-0.10/" version="0.10" xml:lang="ko">')
    for pid,ns,title,model,raw,redirect in rows():
        fmt='text/plain' if model=='Scribunto' else 'text/x-wiki'
        print(f'<page><title>{escape(title)}</title><ns>{ns}</ns><id>{pid}</id><revision><id>{pid}</id><timestamp>2026-12-22T00:44:51Z</timestamp><contributor><username>Importer</username></contributor><model>{model}</model><format>{fmt}</format><text xml:space="preserve">{escape(raw or "")}</text></revision></page>')
    print('</mediawiki>')
elif sys.argv[1]=='batch':
    for pid,ns,title,model,raw,redirect in rows():
        if redirect or model!='wikitext' or ns not in (0,4,6,10,12,14,100): continue
        if ns==10 and ('<noinclude>' not in raw and '{{설명문서' not in raw): continue
        if raw and any(t in raw.lower() for t in ('{{','{|','<ref','<table',"'''''",'<gallery')):
            print(json.dumps([pid,title,raw],ensure_ascii=False))
