"""Apply to a fresh private copy of the preview frontend only."""
from pathlib import Path
import re,shutil
root=Path(__file__).resolve().parent
assert Path.cwd().name in ('members','members-next') and Path('proxy.ts').is_file()
Path('proxy.ts').unlink()
def edit(file,old,new):
 p=Path(file)
 s=p.read_text()
 assert old in s,(file,old)
 p.write_text(s.replace(old,new))
edit('next.config.ts','/* config options here */',"basePath: '/dev',")
edit('app/layout.tsx','export default async function RootLayout',"export const dynamic = 'force-dynamic';\nexport default async function RootLayout")
for f in ('app/layout.tsx','app/page.tsx'):
 edit(f,'src="/logo.png"','src="/dev/logo.png"')
edit('lib/preview-directory.ts','  if (!(await isAdmin())) throw new Error("관리자 로그인이 필요합니다.");','')
edit('lib/preview-directory.ts','WHERE p."localeCode"', 'WHERE NOT p."isPrivate" AND p."isPublished" AND p."localeCode"')
p=Path('lib/wiki.ts')
s=p.read_text()
a=s.index('  const data = await gql(',s.index('export async function getWikiPage('))
b=s.index('  if (page && pageCategory',a)
p.write_text(s[:a]+'''  const {rows} = await pool.query(`
    SELECT p.id,p.title,p.content,p.render,p."updatedAt" FROM pages p
    WHERE p.path=$1 AND p."localeCode"=$2 AND NOT p."isPrivate" AND p."isPublished"
    AND left(p.path,10)<>'__trash__/'`,[path,locale]);
  const page = rows[0];
'''+s[b:])
p=Path('app/uploads/mw/[file]/route.ts')
s=p.read_text()
p.write_text(s[:s.index('  const token=')]+s[s.index('  const {file}='):])
p=Path('app/uploads/test/[file]/route.ts')
p.parent.mkdir(parents=True,exist_ok=True)
p.write_text((root.parent/'blob.ts').read_text().replace('JOIN blobs','JOIN test_blobs').replace('"Content-Disposition": "inline"','"Content-Disposition": rows[0].mime_type==="application/octet-stream"?"attachment":"inline"'))
shutil.copy(root/'upload.ts','app/api/upload/route.ts')
edit('lib/files.ts','!uses.length &&',"!versions.every(v => v.url.startsWith('/uploads/')) && !uses.length &&")
for f in ('app/files/page.tsx','app/files/[id]/page.tsx'):
 p=Path(f)
 p.write_text(re.sub(r'(src|href)=\{(\w+\.url)\}',r"\1={'/dev'+\2}",p.read_text()))
edit('app/docs/[...slug]/ClientEditor.tsx',"href={'/info/","href={'/dev/info/")
edit('app/docs/[...slug]/ClientEditor.tsx',"isCategory ? '/categories' : isTemplate ? '/templates' : '/'","isCategory ? '/dev/categories' : isTemplate ? '/dev/templates' : '/dev'")
edit('components/MarkdownViewer.tsx','    restoreDateLines(container);','''    restoreDateLines(container);
    for (const el of container.querySelectorAll('a[href],img[src]')) {
      const attr=el.tagName==='A'?'href':'src';
      const value=el.getAttribute(attr) || '';
      if (/^\\/(?!\\/|dev(?:\\/|$))/.test(value)) el.setAttribute(attr,'/dev'+value);
    }''')
for d in ('app','lib','components'):
 for p in Path(d).rglob('*.ts*'):
  s=p.read_text()
  t=re.sub(r"""((?:fetch\(|new URL\(|window.location.assign\(|action=)['"`])/""",r'\1/dev/',s)
  if s!=t:p.write_text(t)
f='app/api/wiki/auth/login/route.ts'
edit(f,'const { username, password } = await req.json();',"""const body = await req.json();
    const handle=String(body.username||'').toLowerCase().trim();
    const username=handle+'@participant.invalid',password=body.password;
    if(!/^[a-z0-9_]{3,24}$/.test(handle)||typeof password!=='string'||password.length<10||Buffer.byteLength(password)>72||password.includes('\\0'))
      return NextResponse.json({message:'아이디는 영문 소문자·숫자·밑줄 3~24자, 비밀번호는 10자 이상 72바이트 이하입니다.'},{status:400});
    const {pool}=await import('@/lib/db');
    if(body.register===true){
      try{await pool.query('SELECT register_participant($1,$2)',[handle,password])}
      catch(e){return NextResponse.json({message:(e as {code?:string}).code==='23505'?'이미 사용 중인 아이디입니다.':'계정을 만들 수 없습니다.'},{status:409})}
    }""")
f='components/WikiLoginButton.tsx'
edit(f,'const [isOpen, setIsOpen]',"const [register,setRegister]=useState(false);\n  const [isOpen, setIsOpen]")
edit(f,'body: JSON.stringify({','body: JSON.stringify({ register,')
edit(f,'Wiki.js 로그인',"{register?'테스트 계정 만들기':'테스트 로그인'}")
edit(f,'Wiki.js 계정으로 로그인하면 부여된 권한에 따라 문서 작성과 편집이 가능합니다.',"운영 계정과 분리됩니다. 아이디는 영문 소문자·숫자·밑줄 3~24자, 비밀번호는 10자 이상으로 설정해 주세요.")
edit(f,'이메일 또는 사용자명','테스트 아이디')
edit(f,'user@example.com','예시) wiki_tester')
edit(f,"'로그인 중...' : '로그인'","'처리 중...' : register ? '가입 후 로그인' : '로그인'")
edit(f,'autoComplete="current-password"',"""autoComplete={register?'new-password':'current-password'}""")
edit(f,'<div className="flex justify-end gap-2 border-t',"""<button type="button" className="mb-4 text-blue-700 underline" onClick={()=>{setRegister(!register);setErrorMessage('');setLoginState('idle')}}>{register?'이미 계정이 있어요':'테스트 계정 만들기'}</button>
              <div className="flex justify-end gap-2 border-t""")
edit(f,'<span className="text-sm text-gray-400">확인 중...</span>','<span className="text-sm text-gray-400">확인 중...</span>')
edit(f,'        {sessionUser ? (','''        <span className="text-xs text-slate-600">테스트</span><form action="/dev/logout" method="post"><button className="text-xs text-slate-600">나가기</button></form>
        {sessionUser ? (''')
# Keep the native soft-delete workflow and restore through the same authenticated Wiki.js API.
p=Path('lib/wiki.ts')
s=p.read_text()
s=s[:s.index('export async function deleteWikiPage(')]+s[s.index('export async function softDeleteWikiPage('):]
p.write_text(s+'''
export async function restoreTestPage(id:number,expected:string){
 if(!Number.isSafeInteger(id)||id<=0) return false;
 return withPageLocks([id],async()=>{
 const entry=trashEntry(expected);
 if(!entry||entry.merged||!(await canViewDeletedLog(entry.original,expected)))return false;
 const page=(await getPageContentById(id)).data?.pages?.single;
 if(!page||page.path!==expected||(await pool.query('select 1 from pages where path=$1',[entry.original])).rowCount)return false;
 await persistPage(id,page.title,page.content,entry.original,'en',{editMessage:'문서 복구',previousContentForByteDiff:page.content},page.tags.map((t:{tag:string})=>t.tag),page);
 return true;
 });
}
''')
p=Path('app/trash/page.tsx')
p.parent.mkdir(exist_ok=True)
p.write_text('''import {deletedLogPages,restoreTestPage} from '@/lib/wiki';
import {currentUserId} from '@/lib/pageAccess';
import {trashEntry} from '@/lib/trash';
import {redirect} from 'next/navigation';
async function restore(id:number,path:string){
 'use server';
 const done=await restoreTestPage(id,path).catch(()=>false);
 if(!done) redirect('/trash?error=1');
 redirect('/docs/'+trashEntry(path)!.original.split('/').map(encodeURIComponent).join('/'));
}
export default async function Trash({searchParams}:{searchParams:Promise<{error?:string}>}){
 if(!await currentUserId())return <p>로그인 후 휴지통을 볼 수 있습니다.</p>;
 const pages=(await deletedLogPages()).filter(p=>!trashEntry(p.path)?.merged);
 return <main><h1 className="wiki-page-title">테스트 휴지통</h1>
 {(await searchParams).error && <p role="alert">복구할 수 없습니다. 원래 주소가 비어 있는지 확인해 주세요.</p>}
 {!pages.length && <p>삭제된 문서가 없습니다.</p>}
 {pages.map(p=><form className="flex gap-4 items-center my-3" key={p.id} action={restore.bind(null,p.id,p.path)}>
 {p.title}<button className="wiki-save">복구</button></form>)}</main>
}''')
edit('components/WikiLoginButton.tsx','<form action="/dev/logout"', '<a className="text-xs" href="/dev/trash">휴지통</a><form action="/dev/logout"')
edit('app/docs/[...slug]/ClientEditor.tsx',"window.location.href = isCategory ? '/dev/categories' : isTemplate ? '/dev/templates' : '/dev';","window.location.href = '/dev/trash';")
edit('app/users/[id]/page.tsx',"['이메일', account.email],","['테스트 아이디', account.email.split('@')[0]],")
edit('app/users/[id]/page.tsx',"['이메일 인증', account.isVerified ? '인증됨' : '미인증'],","")
# Synthetic account domains must not be treated as verified contact addresses.
edit('components/WikiLoginButton.tsx','setIsOpen(true);','setRegister(false);setIsOpen(true);')
