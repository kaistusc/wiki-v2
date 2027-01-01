"""Shared MediaWiki to Markdown conversion for rehearse.py and repair.py. Needs pandoc and Python 3.11+."""
import os, re, subprocess as sp, unicodedata, uuid

LINK=re.compile(r'\[\[[^\[\]\n]*\]\]|\{\{|\}\}')

def norm(s):
    return unicodedata.normalize('NFC',s.replace('_',' ').strip())

def page_path(title,pid,used):
    path='/'.join(re.sub(r'[^\w:-]+','-',part.lower()).strip('-') or 'mw' for part in title.split('/'))
    if path in used or len(path)>240 or path in ('allpages','wanted','_new'): path='mw-page/'+str(pid)
    while path in used: path+='-x'
    used.add(path)
    return path

def copy_line(row):
    return '\t'.join(r'\N' if v is None else str(v).replace('\\','\\\\').replace('\n',r'\n').replace('\r',r'\r').replace('\t',r'\t') for v in row)

def protect(text,paths,tokens,prefix='KAIMWTOKEN'):
    """Hide links and template braces from pandoc."""
    def encode(m):
        value=m.group()
        if value.startswith('[['):
            key,_,label=value[2:-2].partition('|')
            name=norm(key.split('#')[0].lstrip(':'))
            if name in paths and not name.startswith(('파일:','분류:')) and '#' not in key:
                value='['+(label or key)+'](/docs/'+paths[name]+')'
        token=prefix+str(len(tokens))+'END'
        tokens[token]=value
        return token
    return LINK.sub(encode,text)

def restore(markdown,tokens,prefix='KAIMWTOKEN'):
    return re.sub(prefix+'[0-9]+END',lambda m:tokens.get(m.group(),m.group()),markdown)

def pandoc(text,timeout=12):
    return sp.run([os.getenv('PANDOC','pandoc'),'-f','mediawiki','-t','gfm','--wrap=none'],input=text,text=True,capture_output=True,timeout=timeout,check=True).stdout

# A <br /> at the end of a paragraph or before a block shows nothing, but pandoc then swallows the
# next heading or leaves a visible backslash. The possessive ?+ and ++ keep breaks inside a paragraph.
# <br /> shown literally inside <pre> or <nowiki> stays.
BR=re.compile(r'(<(pre|nowiki|syntaxhighlight|source)\b[^>/]*>.*?</\2>)|'
              r'(?:[ \t]*<br\b[^<>]*>[ \t]*\n?+)++(?:(?=[ \t]*\n|\s*\Z)|(?<=\n)(?=[*#:;]|=+[^\n]+=[ \t]*(?:<[^\n]*)?(?:\n|\Z)|----|\{\|))',re.I|re.S)
def tidy(text): return BR.sub(lambda m:m[1] or '\n',text)
# ponytail: also trims a "\" before a blank line in code blocks; none of the 6,115 pages has one.
def trim(markdown): return re.sub(r'(?<!\\)\\(?=\n[ \t]*\n|\Z)','',markdown)

def convert(text,paths):
    """One page without tidy/trim. repair.py uses this to recognise untouched old output."""
    tokens={}
    prefix='KAIMW'+uuid.uuid4().hex+'T'
    try:
        body=pandoc(protect(text,paths,tokens,prefix)).strip()
    except (sp.CalledProcessError,sp.TimeoutExpired):
        return None
    if (text.strip() and not body) or any(body.count(k)!=1 for k in tokens): return None
    return restore(body,tokens,prefix)

def to_markdown(text,paths):
    body=convert(tidy(text),paths)
    return None if body is None else trim(body)

if __name__=='__main__':
    md=lambda s:to_markdown(s,{'학생회칙':'학생회칙'})
    assert md('가<br />\n==제목==\n본문')=='가\n\n## 제목\n\n본문'
    assert md('가\n<br />\n====<nowiki>2. 나 [1]</nowiki>====\n다')=='가\n\n#### 2. 나 \\[1\\]\n\n다'
    assert md('*가<br />\n*나<br />')=='- 가\n- 나'
    assert md('가<br />\n\n나')=='가\n\n나'
    assert md('가<br />\n나')=='가\\\n나'            # 문단 안 줄바꿈은 지킨다
    assert md('[[학생회칙]] [[파일:a.png|섬네일]]')=='[학생회칙](/docs/학생회칙) [[파일:a.png|섬네일]]'
    assert md('{1차집행 : 40,000￦}')=='{1차집행 : 40,000￦}'
    assert tidy('<pre>가<br />\n\n나</pre><br />\n\n다')=='<pre>가<br />\n\n나</pre>\n\n다'
    assert tidy('가<br />\n= 3이다')=='가<br />\n= 3이다' and tidy('가<br />\n==나== <br />\n다')=='가\n==나== <br />\n다'
    print('ok')
