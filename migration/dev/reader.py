"""Build only in the isolated reader copy of the installed admin preview."""
from pathlib import Path
import re
assert Path.cwd().name in ('reader','reader-next','tester') and Path('proxy.ts').is_file()
Path('proxy.ts').unlink()
def edit(file,old,new):
    p=Path(file)
    s=p.read_text()
    assert old in s, (file,old)
    p.write_text(s.replace(old,new))
edit('next.config.ts','/* config options here */',"basePath: '/dev',")
edit('app/layout.tsx','export default async function RootLayout',"export const dynamic = 'force-dynamic';\nexport default async function RootLayout")
for f in ('app/layout.tsx','app/page.tsx'):
    edit(f,'src="/logo.png"','src="/dev/logo.png"')
edit('lib/preview-directory.ts','  if (!(await isAdmin())) throw new Error("관리자 로그인이 필요합니다.");','')
edit('lib/preview-directory.ts','WHERE p."localeCode"', 'JOIN mw_preview_page imported ON imported.target=p.id WHERE NOT p."isPrivate" AND p."localeCode"')
p=Path('lib/wiki.ts')
s=p.read_text()
a=s.index('  const data = await gql(',s.index('export async function getWikiPage('))
b=s.index('  if (page && pageCategory',a)
p.write_text(s[:a]+'''  const {rows} = await pool.query(`
    SELECT p.id,p.revision,p.title,p.content,p.render,p."updatedAt" FROM pages p
    JOIN mw_preview_page m ON m.target=p.id
    WHERE p.path=$1 AND p."localeCode"=$2 AND NOT p."isPrivate"
    AND left(p.path,10)<>'__trash__/'`,[path,locale]);
  const page = rows[0];
'''+s[b:])
p=Path('lib/pageAccess.ts')
s=p.read_text()
p.write_text(s[:s.index('  const groups = await memberGroups();',s.index('export async function pageAccess'))]+'  return protectedAccess([], path);\n}\n')
edit('lib/files.ts','await ensureFiles();','')
edit('lib/activity.ts','await Promise.all([ensureCategoryHistory(), ensurePolicies()]);','')
edit('components/SpaceNavigation.tsx',"fetch('/api/","fetch('/dev/api/")
edit('components/MarkdownViewer.tsx','    restoreDateLines(container);','''    restoreDateLines(container);
    for (const el of container.querySelectorAll('a[href],img[src]')) {
      const attr=el.tagName==='A'?'href':'src';
      const value=el.getAttribute(attr) || '';
      if (/^\\/(?!\\/|dev(?:\\/|$))/.test(value)) el.setAttribute(attr,'/dev'+value);
    }''')
p=Path('app/uploads/mw/[file]/route.ts')
s=p.read_text()
p.write_text(s[:s.index('  const token=')]+s[s.index('  const {file}='):])
for f in ('app/files/page.tsx','app/files/[id]/page.tsx'):
    p=Path(f)
    p.write_text(re.sub(r'(src|href)=\{(\w+\.url)\}',r"\1={'/dev'+\2}",p.read_text()))
Path('components/WikiLoginButton.tsx').write_text('''export default function WikiLoginButton(){
 return <form action="/dev/logout" method="post">테스트 DB · <a href="/dev/trash">휴지통</a> · <button type="submit">나가기</button></form>
}''')
Path('components/SearchBar.tsx').write_text('''export default function SearchBar(){
 return <form action="/dev/search"><input className="border border-gray-400 px-2 text-sm w-36" name="q" placeholder="검색..." /></form>
}''')
with open('app/globals.css','a') as out:
    out.write('''\na[href*="mode=debate"],a[href^="/dev/templates/new"]{display:none!important}\n''')
edit('lib/files.ts','!uses.length &&',"!versions.every(v => v.url.startsWith('/uploads/')) && !uses.length &&")
p=Path('components/PagePermissions.tsx')
s=p.read_text()
p.write_text(s[:s.index('  const { slug }')]+'  return <>{children}</>;\n}\n\n'+s[s.index('export function usePagePermissions'):])
edit('components/WikiTabs.tsx','{isDocument && (','{isDocument && permissions?.canEdit && (')
edit('app/docs/[...slug]/ClientEditor.tsx',"href={'/info/","href={'/dev/info/")
edit('app/docs/[...slug]/page.tsx',"  if (mode === 'source') {",'''  if (mode === 'history') {
    const {activity}=await import('@/lib/activity');
    const offset = Math.max(0, Math.min(100000,Number.parseInt(from || '0') || 0));
    const changes=await activity([page.id],{},offset);
    return <main><h1 className="wiki-page-title">{page.title} 문서 역사</h1>
      {changes.slice(0,50).map(c=><p className="py-2 border-b" key={c.id}>
        {c.stamp.toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} · {c.author} · {c.kind} {c.message}
      </p>)}
      {offset>0 && <Link href={'?mode=history&from='+Math.max(0,offset-50)}>이전 50건 </Link>}
      {changes.length>50 && <Link href={'?mode=history&from='+(offset+50)}>다음 50건</Link>}
    </main>;
  }
  if (mode === 'source') {''')
import shutil
root=Path(__file__).resolve().parent
for src,target in [('change.ts','app/api/test/route.ts'),('blob.ts','app/uploads/test/[file]/route.ts'),('TestForm.tsx','components/TestForm.tsx')]:
    Path(target).parent.mkdir(parents=True,exist_ok=True)
    shutil.copy(root/src,target)
for name,action,heading in [('write','new','새 문서 만들기'),('upload','upload','파일 올리기')]:
    Path('app/'+name+'/page.tsx').write_text(f'''import TestForm from '@/components/TestForm';
export default function Page(){{return <main><h1 className="wiki-page-title">{heading}</h1><TestForm action="{action}"/></main>}}''')
Path('app/trash').mkdir(exist_ok=True)
Path('app/trash/page.tsx').write_text('''import {pool} from '@/lib/db';
import TestForm from '@/components/TestForm';
export default async function Page(){
 const {rows}=await pool.query('select id,title,revision from pages join bin using(id) order by "updatedAt" desc');
 return <main><h1 className="wiki-page-title">테스트 휴지통</h1>
 {!rows.length && <p>삭제된 문서가 없습니다.</p>}
 {rows.map(row=><div className="flex gap-4 items-center" key={row.id}>{row.title}<TestForm action="restore" id={row.id} revision={row.revision}/></div>)}</main>
}''')
doc='app/docs/[...slug]/page.tsx'
edit(doc,"import { redirect }", """import TestForm from '@/components/TestForm';
import { redirect }""")
edit(doc,"  if (!mode && page.title.startsWith", """  if (mode === 'edit' || mode === 'delete') {
    return <TestForm action={mode} title={page.title} id={page.id} revision={page.revision} body={page.content} live={!!(await importedPage(page.id))}/>;
  }
  if (!mode && page.title.startsWith""")
edit(doc,'const isDeleted = await checkPageWasDeleted(path);',"""const isDeleted = !!(await (await import('@/lib/db')).pool.query('select 1 from bin where path=$1',[path])).rowCount;""")
edit(doc,'return <NewPageEditor initialTitle={title} />;','return <TestForm title={title} action="new"/>;')
edit(doc,'return <NewPageEditor />;','return <TestForm action="new"/>;')
edit('components/WikiTabs.tsx',"...(!isHome && permissions?.canEdit ? [{ mode: 'edit', label: '편집' }] : []),","...(isDocument ? [{ mode: 'edit', label: '편집' }, { mode: 'delete', label: '삭제' }] : []),")
edit('app/files/page.tsx','PDF 가져오기','파일 올리기')
edit('lib/activity.ts',' SELECT -id::int,category_id',""" SELECT -2000000000-id,page,0,stamp,NULL,false,NULL,
 CASE kind WHEN 'new' THEN '생성' WHEN 'delete' THEN '삭제' WHEN 'restore' THEN '복구' ELSE '편집' END
 FROM events WHERE page=ANY($1::int[])
 UNION ALL
 SELECT -id::int,category_id""")
edit('lib/activity.ts','u.name AS author',"CASE WHEN e.actor=0 THEN '테스트 참여자' ELSE u.name END AS author")
edit('app/files/[id]/page.tsx','{(await canUpdateFile(id))', '''{current.url.startsWith('/uploads/test/') && <p>문서에 넣을 링크 <code>{'[첨부파일](/files/'+id+')'}</code></p>}
      {(await canUpdateFile(id))''')
