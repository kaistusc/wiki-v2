'use client';
import { devMode, basePath } from '@/lib/siteMode';

import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { sections, replaceSection } from '@/lib/sections';
import { Breadcrumbs, RelatedDocuments } from '@/components/DocumentNavigation';
import HistoryView from '@/components/HistoryView';
import MarkdownViewer from '@/components/MarkdownViewer';
import { usePagePermissions } from '@/components/PagePermissions';
import PermissionCheckingView from '@/components/PermissionCheckingView';
import PermissionDeniedView from '@/components/PermissionDeniedView';
import TableOfContents from '@/components/TableOfContents';
import { useDocumentSave } from '@/components/useDocumentSave';
import WikiEditorWrapper from '@/components/WikiEditorWrapper';
import { softDeleteWikiPage, WikiPageHistory } from '@/lib/wiki';
import { decodeSlug } from '@/lib/parseMarkdown';
import { pagesByTitle } from '@/lib/organization';
import { documentLayout } from '@/lib/documentLayout';
import { printDocument } from '@/lib/printDocument';
import { renderWikiLinks } from '@/lib/wikiLinks';

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  return '알 수 없는 오류가 발생했습니다.';
}

function isUnauthorizedWikiError(error: unknown) {
  const message = getErrorMessage(error).toLowerCase();

  return (
    message.includes('not authorized') ||
    message.includes('unauthorized') ||
    message.includes('권한') ||
    message.includes('로그인이 필요')
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function ClientEditor({
  page,
  title,
  allPages,
}: {
  page: any;
  title: string;
  allPages: { id: number; title: string; path: string }[];
}) {
  const router = useRouter();
  const params = useParams();

  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isTemplate = title.startsWith('틀:');
  const isCategory = title.startsWith('분류:');
  const deleting = searchParams.get('mode') === 'delete';
  const [pendingDelete, setPendingDelete] = useState(false);
  const isEditing = searchParams.get('mode') === 'edit';
  const isHistory = searchParams.get('mode') === 'history';

  const slug = (params.slug ?? []) as string[];
  const decodedSlug = decodeSlug(slug);
  const oldPath = decodedSlug.join('/');

  const permissions = usePagePermissions();
  const parts = !page.wikitext && !isTemplate && permissions?.canEdit ? sections(page.content) : [];
  const sectionKey = searchParams.get('section');
  const part = parts.find((s) => String(s.start) === sectionKey);
  const initialBody = part
    ? page.content.split('\n').slice(part.start, part.end).join('\n')
    : page.content;
  const [selectedParent, setParent] = useState(decodedSlug.slice(0, -1).join('/'));
  const { draftControl, handleSave, dialog, settings } = useDocumentSave(
    allPages,
    selectedParent,
    {
      updatedAt: page.updatedAt,
      id: page.id,
      path: oldPath,
      canDelete: !!permissions?.canDelete,
      title,
    },
    title,
    permissions?.canMove && !isTemplate ? setParent : undefined,
    page.wikitext
  );

  const pageById = new Map(allPages.map((p) => [p.id, { title: p.title, path: p.path }]));
  const pageByTitle = pagesByTitle(allPages, oldPath);
  const [printTool, setPrintTool] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPrintTool(document.getElementById('wiki-print-tool'));
  }, []);
  const [preparingPdf, setPreparingPdf] = useState(false);

  async function saveDocumentPdf() {
    const article = document.querySelector('.wiki-document article .wiki-prose');
    if (!article) return;
    setPreparingPdf(true);
    try {
      await printDocument(
        title,
        article,
        document.querySelector('.wiki-document .document-side .wiki-prose')
      );
    } catch (error) {
      window.alert(getErrorMessage(error));
    } finally {
      setPreparingPdf(false);
    }
  }

  const html = renderWikiLinks(page.render, pageById, pageByTitle);

  const [history, setHistory] = useState<WikiPageHistory | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const [permissionMessage, setPermissionMessage] = useState('');

  function goBackToDocument() {
    setPermissionMessage('');
    router.push(pathname);
  }

  const handleDelete = () => {
    if (!permissions?.canDelete) {
      setPermissionMessage('이 문서를 삭제할 권한이 없습니다.');
      return;
    }

    if (!deleting || pendingDelete) return;

    const executeDelete = async () => {
      try {
        setPendingDelete(true);
        await softDeleteWikiPage(page.id, oldPath);

        window.location.href = devMode
          ? '/dev/trash'
          : isCategory
            ? '/categories'
            : isTemplate
              ? '/templates'
              : '/';
      } catch (error) {
        setPendingDelete(false);
        console.error('문서 삭제 중 오류가 발생했습니다:', error);

        if (isUnauthorizedWikiError(error)) {
          setPermissionMessage('이 문서를 삭제할 권한이 없습니다.');
          return;
        }

        alert('문서를 삭제하는 데 실패했습니다. 다시 시도해 주세요.');
      }
    };

    void executeDelete();
  };

  function handleCreateChildPage() {
    if (!permissions?.canCreate) {
      setPermissionMessage('이 문서 아래에 하위 페이지를 만들 권한이 없습니다.');
      return;
    }

    router.push(`/docs/${oldPath}/_new`);
  }

  useEffect(() => {
    if (!isHistory) return;

    async function fetchHistory() {
      try {
        setIsLoadingHistory(true);

        console.log('Fetching history for page ID:', page.id);

        const res = await fetch(`${basePath}/api/wiki/history/${page.id}`);

        if (!res.ok) {
          const text = await res.text();
          throw new Error(`Failed to fetch history: ${res.status} ${text}`);
        }

        const data: WikiPageHistory = await res.json();
        console.log('Fetched history data:', data);

        setHistory(data);
      } catch (e) {
        console.error('Failed to fetch history', e);
        alert('역사 정보를 불러오는 데 실패했습니다.');
      } finally {
        setIsLoadingHistory(false);
      }
    }

    void fetchHistory();
  }, [isHistory, page.id]);

  if (isHistory) {
    return (
      <HistoryView
        pageTitle={page.title}
        history={history}
        isLoading={isLoadingHistory}
        pageId={page.id}
        allPages={allPages}
      />
    );
  }

  if (permissionMessage) {
    return <PermissionDeniedView message={permissionMessage} onBack={goBackToDocument} />;
  }

  if (deleting) {
    if (permissions === undefined)
      return <PermissionCheckingView message="삭제 권한을 확인하는 중…" />;
    if (!permissions?.canDelete)
      return <PermissionDeniedView message="삭제할 권한이 없습니다." onBack={goBackToDocument} />;
    return (
      <section className="text-[#202122]">
        <header className="wiki-page-title">
          <h1>‘{title}’ 삭제</h1>
        </header>
        <p className="my-4">
          {isCategory
            ? '분류 문서를 휴지통으로 이동합니다. 소속 문서와 하위 분류에 지정된 분류는 유지되므로 연결이 남아 있으면 전체 분류 목록에도 계속 표시됩니다.'
            : isTemplate
              ? '이 틀을 휴지통으로 이동하면 이 틀을 사용하는 모든 문서에서 틀 내용이 사라집니다. 해당 문서의 원문은 유지됩니다.'
              : '이 문서를 휴지통으로 이동하면 현재 주소에서 더 이상 읽을 수 없습니다.'}
        </p>
        <p className="mb-4">휴지통으로 이동하시겠습니까?</p>
        <div className="flex items-center gap-4 text-sm">
          <button
            type="button"
            className="cursor-pointer border border-[#b32424] bg-[#b32424] px-3 py-1 font-semibold text-white hover:bg-[#9f1f1f] disabled:opacity-50"
            disabled={pendingDelete}
            onClick={handleDelete}
          >
            {pendingDelete ? '이동 중…' : '휴지통으로 이동'}
          </button>
          <button
            type="button"
            className="cursor-pointer text-[#0645ad] hover:underline"
            disabled={pendingDelete}
            onClick={goBackToDocument}
          >
            취소
          </button>
        </div>
      </section>
    );
  }
  if (isEditing) {
    if (permissions === undefined) {
      return <PermissionCheckingView message="편집 권한을 확인하는 중..." />;
    }

    if (permissions === null) {
      return (
        <PermissionDeniedView
          message="편집 권한을 확인하지 못했습니다."
          onBack={goBackToDocument}
        />
      );
    }

    if (!permissions.canEdit) {
      return (
        <PermissionDeniedView
          editGroups={permissions.editGroups}
          message={
            permissions.loggedIn
              ? '이 문서를 편집할 권한이 없습니다.'
              : '문서를 편집하려면 로그인이 필요합니다.'
          }
          onBack={goBackToDocument}
        />
      );
    }

    if (sectionKey !== null && (!part || searchParams.get('base') !== page.updatedAt))
      return (
        <p>
          문단 위치가 변경되었습니다.{' '}
          <a className="text-[#0645ad]" href={pathname}>
            최신 문서에서 다시 선택하세요.
          </a>
        </p>
      );
    return (
      <div className="min-w-0">
        <header className="wiki-page-title">
          <h1>
            {title} · {isTemplate ? '틀 편집' : isCategory ? '분류 편집' : '편집'}
          </h1>
        </header>
        {isTemplate && <p className="mb-4">저장하면 이 틀을 사용하는 모든 문서에 반영됩니다.</p>}
        {dialog}
        {part ? (
          <p className="mb-3">‘{part.title}’ 문단과 하위 문단을 편집하고 있습니다.</p>
        ) : (
          settings
        )}
        <WikiEditorWrapper
          wikitext={page.wikitext}
          draftControl={draftControl}
          contextPath={oldPath}
          storedContent={part ? initialBody : `# ${title}\n${page.content}`}
          allPages={allPages}
          isNewPage={false}
          onSave={
            part
              ? (markdown, meta) =>
                  handleSave('# ' + title + '\n' + replaceSection(page.content, part, markdown), {
                    ...meta,
                    editMessage: '/* ' + part.title + ' */ ' + (meta.editMessage ?? ''),
                  })
              : handleSave
          }
        />

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => router.push(pathname)}
            className="text-gray-500 hover:text-gray-700 underline text-sm"
          >
            취소
          </button>
        </div>
      </div>
    );
  }

  const { body, side } = documentLayout(html);
  const printButton = (
    <button
      type="button"
      onClick={() => void saveDocumentPdf()}
      disabled={preparingPdf}
      title="인쇄하거나 PDF로 저장할 수 있습니다"
      className="cursor-pointer text-[#0745AD] hover:underline disabled:cursor-wait disabled:opacity-60"
    >
      {preparingPdf ? '인쇄 준비 중…' : '페이지 인쇄'}
    </button>
  );
  return (
    <main className="wiki-document max-w-none p-0">
      <header className="wiki-page-title">
        <h1>{title}</h1>
        {!isCategory && permissions?.canCreate && (
          <button type="button" className="wiki-section-action" onClick={handleCreateChildPage}>
            하위 문서 만들기
          </button>
        )}
        {permissions?.canDelete && (
          <button
            type="button"
            className="wiki-section-action wiki-remove"
            onClick={() => router.push(pathname + '?mode=delete')}
          >
            {isCategory ? '분류 삭제' : isTemplate ? '틀 삭제' : '문서 삭제'}
          </button>
        )}
      </header>
      <div className="flex flex-wrap justify-between gap-x-4">
        <Breadcrumbs path={oldPath} pages={allPages} />
        <nav className="mb-2 text-xs text-[#0645ad]">
          <a className="hover:underline" href={basePath + '/info/' + page.id + '#links'}>
            여기를 가리키는 문서
          </a>{' '}
          ·{' '}
          <a className="hover:underline" href={basePath + '/info/' + page.id}>
            문서 정보
          </a>
        </nav>
      </div>

      {(!isCategory || page.content.trim()) && (
        <div className="document-columns flex flex-col gap-6 pt-6 lg:flex-row lg:gap-8">
          <article className="order-3 lg:order-1 flex-1 min-w-0 prose prose-slate max-w-none text-gray-800 leading-relaxed text-[16px]">
            <MarkdownViewer
              pages={allPages}
              content={body}
              editSections={parts}
              version={page.updatedAt}
            />
          </article>
          <aside className="order-1 lg:order-2 lg:w-64 lg:shrink-0 z-10 empty:hidden">
            <TableOfContents content={body} />
          </aside>
          {side && (
            <aside className="document-side order-2 lg:order-3 w-full max-w-[300px] self-end lg:self-start lg:shrink-0">
              <MarkdownViewer pages={allPages} content={side} />
            </aside>
          )}
        </div>
      )}

      <RelatedDocuments path={oldPath} pages={allPages} />
      {printTool && createPortal(printButton, printTool)}
      <div className="mt-4 text-right md:hidden">{printButton}</div>
    </main>
  );
}

export default ClientEditor;
