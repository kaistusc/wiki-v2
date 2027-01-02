import { notFound } from 'next/navigation';
import { remark } from 'remark';
import gfm from 'remark-gfm';
import html from 'remark-html';

import UserLink from '@/components/UserLink';
import MarkdownViewer from '@/components/MarkdownViewer';
import RestoreRevision from '@/components/RestoreRevision';
import Link from '@/components/WikiLink';
import WikitextSource from '@/components/WikitextSource';
import { convertedMessage, importedRevisionHtml } from '@/lib/importedPage';
import { pageAccess } from '@/lib/pageAccess';
import { fetchAllPages, readPublishedRevision } from '@/lib/wiki';
import { renderWikiLinks } from '@/lib/wikiLinks';
import { pagesByTitle } from '@/lib/organization';

export default async function Revision({
  params,
}: {
  params: Promise<{ pageId: string; versionId: string }>;
}) {
  const ids = await params;
  const pageId = Number(ids.pageId),
    versionId = Number(ids.versionId);
  const revision = await readPublishedRevision(pageId, versionId);
  if (!revision) notFound();
  const archived = revision.latest ? undefined : await importedRevisionHtml(pageId, versionId);
  const { canEdit } = await pageAccess(revision.path);
  return (
    <main>
      <header className="wiki-page-title">
        <h1>{revision.title}</h1>
        {!revision.latest && canEdit && revision.format !== 'converted' && (
          <RestoreRevision
            pageId={pageId}
            versionId={versionId}
            baseVersion={revision.baseVersion}
          />
        )}
      </header>
      <div className="my-4 border border-[#a2a9b1] bg-[#f8f9fa] p-3 text-sm">
        <p>
          {new Date(revision.date).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} ·{' '}
          <UserLink id={revision.authorId} name={revision.author} /> · {versionId}번 판{' '}
          {revision.latest ? '(최신판)' : '(과거 판)'}
        </p>
        {revision.summary && <p>{revision.summary}</p>}
        {!revision.latest && canEdit && revision.format === 'converted' && (
          <p>{convertedMessage}</p>
        )}
        <Link className="wiki-section-action" href={'/docs/' + revision.path}>
          최신판 보기
        </Link>{' '}
        <Link className="wiki-section-action" href={'/docs/' + revision.path + '?mode=history'}>
          역사 보기
        </Link>
      </div>
      {archived ? (
        <>
          <details className="mb-4">
            <summary className="cursor-pointer text-[#0645ad]">저장된 원문 보기</summary>
            <pre className="whitespace-pre-wrap break-words">{revision.content}</pre>
          </details>
          <p className="text-sm text-gray-600">이전 당시의 틀과 파일로 재구성한 과거 판입니다.</p>
          <article className="prose max-w-none">
            <MarkdownViewer content={archived} />
          </article>
        </>
      ) : revision.format === 'wikitext' ? (
        <WikitextSource content={revision.content} />
      ) : (
        <RenderedRevision content={revision.content} path={revision.path} />
      )}
    </main>
  );
}

async function RenderedRevision({ content, path }: { content: string; path: string }) {
  const pages = await fetchAllPages();
  const rendered = String(await remark().use(gfm).use(html).process(content));
  const body = renderWikiLinks(
    rendered,
    new Map(pages.map((p) => [p.id, p])),
    pagesByTitle(pages, path)
  );
  return (
    <>
      <details className="mb-4">
        <summary className="cursor-pointer text-[#0645ad]">저장된 원문 보기</summary>
        <pre className="whitespace-pre-wrap break-words">{content}</pre>
      </details>
      <article className="prose max-w-none">
        <MarkdownViewer pages={pages} content={body} />
      </article>
    </>
  );
}
