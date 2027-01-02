import { redirect } from 'next/navigation';

import { previewLinks } from '@/lib/preview-links';
import { importedFileId } from '@/lib/files';
import { redirectTarget } from '@/lib/references';
import { pageAccess } from '@/lib/pageAccess';
import { templateActions, withTemplateActions } from '@/lib/templateActions';
import Link from '@/components/WikiLink';
import { importedMode, importedPage } from '@/lib/importedPage';
import { pageDirectory } from '@/lib/pageDirectory';
import { readerPages } from '@/lib/pageSubset';
import { checkPageWasDeleted, getWikiPage } from '@/lib/wiki';
import { titleFromSlug } from '@/lib/parseMarkdown';
import { parseNavbox } from '@/lib/navbox';
import { agendaBudget, fillInputboxes } from '@/lib/agenda';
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
  searchParams: Promise<{
    section?: string;
    mode?: string;
    from?: string;
    redirect?: string;
    thread?: string;
    error?: string;
    form?: string | string[];
  }>;
}) {
  const { slug } = await params;
  const { mode, section, from, redirect: follow, thread, error, form } = await searchParams;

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
      const parent = path.slice(0, Math.max(0, path.lastIndexOf('/')));
      return <NewPageEditor initialTitle={title} parent={parent} form={form} />;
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

  if (!mode && page.title.startsWith('파일:')) {
    const fileId = await importedFileId(page.title);
    if (fileId) redirect('/files/' + fileId);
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

  const [allPages, live] = await Promise.all([pageDirectory(), importedPage(page.id)]);
  if (live && live.failed !== null && !mode) {
    return (
      <div role="status">
        {live.failed
          ? '서식을 처리하지 못했습니다. 원문을 확인해 주세요.'
          : '서식을 갱신하고 있습니다.'}
        {live.failed ? (
          <Link href={'/docs/' + path + '?mode=edit'}>원문 편집</Link>
        ) : (
          <meta httpEquiv="refresh" content="2" />
        )}
      </div>
    );
  }
  const alias = allPages.find((p) => p.id === Number(from));
  let notice = '';
  const titles = new Map(allPages.map((p) => [p.title.normalize(), p.id]));
  let next = !mode && follow !== 'no' ? redirectTarget(page.content, titles) : null;
  if (next) {
    const seen = new Set<number>([page.id]);
    let hash = '';
    let destination;
    while (next) {
      const { id } = next;
      destination = allPages.find((p) => p.id === id);
      if (!destination || seen.has(destination.id) || seen.size >= 12) {
        notice = destination
          ? '넘겨주기가 순환하거나 너무 깁니다.'
          : '넘겨줄 문서를 찾을 수 없습니다.';
        break;
      }
      seen.add(destination.id);
      hash = next.hash || hash;
      const target = await getWikiPage(destination.path);
      if (!target) {
        notice = '넘겨줄 문서를 찾을 수 없습니다.';
        break;
      }
      next = redirectTarget(target.content, titles);
    }
    if (!notice && destination) {
      const targetPath = destination.path.split('/').map(encodeURIComponent).join('/');
      // Preserve the fragment across streamed redirects and proxies that discard it.
      const encoded = encodeURIComponent(hash);
      const anchor = hash && '&fromSection=' + encoded + '#' + encoded;
      redirect('/docs/' + targetPath + '?from=' + page.id + anchor);
    }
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
  // 옮겨 온 안건지의 <inputbox>에 끼워 넣을 하위 문서. 새로 쓴 문서라면 틀까지 펼친다.
  const budget = agendaBudget();
  async function loadChild(target: string) {
    const child = await getWikiPage(target);
    if (!child || child.render?.startsWith('<div class="kai-import">')) return child;
    return {
      render: await injectTemplates(child.render, allPages, getWikiPage, undefined, target, budget),
    };
  }
  const rendered =
    live && page.render?.startsWith('<div class="kai-import">')
      ? page.render.includes('&lt;inputbox&gt;')
        ? await fillInputboxes(page.render, { title: page.title, path }, allPages, loadChild)
        : page.render
      : await injectTemplates(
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
  const pageWithTemplates = {
    ...page,
    wikitext: !!live,
    render: importedMode() ? await previewLinks(render, page.title, allPages) : render,
  };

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
        allPages={
          mode || page.title.startsWith('분류:')
            ? allPages
            : readerPages(allPages, path, pageWithTemplates.render)
        }
      />
    </>
  );
}
