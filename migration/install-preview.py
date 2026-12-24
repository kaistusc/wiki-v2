"""Apply local-only access controls and file routing to a disposable frontend copy."""
from pathlib import Path
import shutil, sys
root=Path(__file__).resolve().parent
site=Path(sys.argv[1]).resolve()
if not site.is_relative_to(Path('/private/tmp')) or not (site.parent/'admin').is_file():
    raise SystemExit('Expected private temporary preview copy')
for source,target in [('preview-proxy.ts','proxy.ts'),('preview-upload.ts','app/uploads/mw/[file]/route.ts'),('preview-links.ts','lib/preview-links.ts')]:
    path=site/target
    path.parent.mkdir(exist_ok=True,parents=True)
    shutil.copy(root/source,path)
path=site/'app/docs/[...slug]/page.tsx'
s=path.read_text()
if 'import { previewLinks }' not in s:
    s="import { previewLinks } from '@/lib/preview-links';\n"+s.replace('wikitext: !!live, render };','wikitext: !!live, render: await previewLinks(render,page.title,allPages) };')
s=s.replace('previewLinks(render,page.title)', 'previewLinks(render,page.title,allPages)')
path.write_text(s)
path=site/'lib/wiki.ts'
path.write_text(path.read_text().replace('token = READ_TOKEN || null;', 'token = userToken || null;'))
path=site/'app/api/wiki/auth/login/route.ts'
path.write_text(''.join(line for line in path.read_text().splitlines(True) if '[wiki login] response:' not in line))
if (site/'lib/importedPage.ts').exists():
    for mode in ('development','production'):
        config=site/f'.env.{mode}.local'
        if not config.exists() or 'WIKI_MEDIAWIKI_COMPAT=' not in config.read_text():
            with config.open('a') as f:
                f.write('\nWIKI_MEDIAWIKI_COMPAT=1\n')

if (site/'lib/pageDirectory.ts').exists():
    shutil.copy(root/'preview-directory.ts',site/'lib/preview-directory.ts')
    path=site/'lib/wiki.ts'
    s=path.read_text()
    a=s.index('export async function fetchAllPages(): Promise<WikiPage[]> {')
    b=s.index('// 역사 보기',a)
    path.write_text(s[:a]+"""export async function fetchAllPages(): Promise<WikiPage[]> {
  return (await import('./preview-directory')).previewDirectory();
}

"""+s[b:])
