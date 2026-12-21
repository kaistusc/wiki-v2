import { redirect } from 'next/navigation';

import { redirectId } from '@/lib/references';
import { pageAccess } from '@/lib/pageAccess';
import { templateActions, withTemplateActions } from '@/lib/templateActions';
import Link from '@/components/WikiLink';
import { checkPageWasDeleted, fetchAllPages, getWikiPage } from '@/lib/wiki';
import { titleFromSlug } from '@/lib/parseMarkdown';
import { parseNavbox } from '@/lib/navbox';
import { readDesign, renderDesign } from '@/lib/visualTemplate';
import { injectTemplates } from '@/lib/templateRenderer';
import WikiError from '@/components/Wikierror';
import SourceView from '@/components/SourceView';

import ClientEditor from './ClientEditor';
import NewPageEditor from './NewPageEditor';

export default async function DocsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<{ section?: string; mode?: string; from?: string; redirect?: string }>;
}) {
  const { slug } = await params;
  const { mode, section, from, redirect: follow } = await searchParams;

  const safeSlug = slug ?? ['home'];
  const title = titleFromSlug(safeSlug[safeSlug.length - 1]);
  const rawPath = safeSlug.join('/');
  const path = decodeURIComponent(rawPath);
  const temp = safeSlug[safeSlug.length - 1];

  // 사용자가 직접 __trash__ 접근 방지
  if (path.startsWith('__trash__')) {
    return <WikiError title="접근 불가" message="해당 경로는 접근이 제한됩니다." />;
  }

  if (temp === '_new') {
    return <NewPageEditor />;
  }

  const page = await getWikiPage(path);

  if (!page) {
    // 페이지가 존재하지 않지만 삭제된 페이지인지 확인
    // 아직 삭제 권한에 대한 논의가 진행되지 않아 유저 정보를 가져오진 않음
    const isDeleted = await checkPageWasDeleted(path);
    if (isDeleted) {
      return <WikiError title="문서가 삭제됨" message="해당 문서는 삭제되었습니다." />;
    }

    if (mode === 'edit') {
      return <NewPageEditor initialTitle={title} />;
    }

    return (
      <WikiError
        code={404}
        title={title}
        message="아직 작성되지 않은 문서입니다."
        actionButton={
          <Link
            href={`/docs/${rawPath}?mode=edit`}
            className="inline-block px-6 py-2 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 transition-colors"
          >
            이 페이지 생성하기
          </Link>
        }
      />
    );
  }

  if (mode === 'source') {
    return <SourceView title={page.title || title} content={page.content} />;
  }

  const allPages = await fetchAllPages();
  const alias = allPages.find((p) => p.id === Number(from));
  let notice = '';
  if (!mode && follow !== 'no' && redirectId(page.content) !== null) {
    const seen = new Set<number>([page.id]);
    let next = redirectId(page.content);
    let destination;
    while (next !== null) {
      destination = allPages.find((p) => p.id === next);
      if (!destination || seen.has(next) || seen.size >= 12) {
        notice = destination
          ? '넘겨주기가 순환하거나 너무 깁니다.'
          : '넘겨줄 문서를 찾을 수 없습니다.';
        break;
      }
      seen.add(next);
      const target = await getWikiPage(destination.path);
      if (!target) {
        notice = '넘겨줄 문서를 찾을 수 없습니다.';
        break;
      }
      next = redirectId(target.content);
    }
    if (!notice && destination) redirect('/docs/' + destination.path + '?from=' + page.id);
  }
  async function actions(name: string, target: string, visual: boolean) {
    const permissions = await pageAccess(target).catch(() => ({
      canEdit: false,
      canDelete: false,
    }));
    return templateActions(name, target, visual, permissions);
  }
  const design = page.title.startsWith('틀:')
    ? (readDesign(page.content) ?? parseNavbox(page.content, allPages).design)
    : undefined;
  const rendered = await injectTemplates(
    design ? renderDesign(design, {}, 'sample', true) : page.render,
    allPages,
    getWikiPage,
    actions,
    path
  );
  let render = rendered;
  if (page.title.startsWith('틀:')) {
    const controls = await actions(page.title, path, !!readDesign(page.content));
    render = design ? withTemplateActions(rendered, controls) : rendered + controls;
  }
  const pageWithTemplates = { ...page, render };

  return (
    <>
      {alias && !mode && (
        <p className="mb-2 text-sm">
          (
          <Link className="text-[#0645ad]" href={'/docs/' + alias.path + '?redirect=no'}>
            {alias.title}
          </Link>
          에서 넘어옴)
        </p>
      )}
      {notice && <p role="alert">{notice}</p>}
      <ClientEditor
        key={path + (mode === 'edit' ? '?edit' + (section ?? '') : '')}
        page={pageWithTemplates}
        title={page.title || title}
        allPages={allPages}
      />
    </>
  );
}
