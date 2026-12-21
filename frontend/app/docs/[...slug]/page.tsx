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
import DebateView from '@/components/DebateView';

import ClientEditor from './ClientEditor';
import NewPageEditor from './NewPageEditor';

export default async function DocsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<{ mode?: string; thread?: string; error?: string }>;
}) {
  const { slug } = await params;
  const { mode, thread, error } = await searchParams;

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
      return (
        <WikiError
          title="문서가 삭제됨"
          message="해당 문서는 삭제되었습니다. 복원을 원하는 경우 학부 총학생회 메일(kaistua@student.kaist.ac.kr)로 문의해주세요."
        />
      );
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

  if (mode === 'debate') {
    return (
      <DebateView
        pageId={page.id}
        path={path}
        title={page.title || title}
        threadId={thread}
        error={error}
      />
    );
  }

  const allPages = await fetchAllPages();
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
    actions
  );
  let render = rendered;
  if (page.title.startsWith('틀:')) {
    const controls = await actions(page.title, path, !!readDesign(page.content));
    render = design ? withTemplateActions(rendered, controls) : rendered + controls;
  }
  const pageWithTemplates = { ...page, render };

  return (
    <ClientEditor
      key={path}
      page={pageWithTemplates}
      title={page.title || title}
      allPages={allPages}
    />
  );
}
