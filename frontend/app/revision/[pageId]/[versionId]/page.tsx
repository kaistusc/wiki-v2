import { notFound } from 'next/navigation';
import { remark } from 'remark';
import gfm from 'remark-gfm';
import html from 'remark-html';

import UserLink from '@/components/UserLink';
import MarkdownViewer from '@/components/MarkdownViewer';
import RestoreRevision from '@/components/RestoreRevision';
import Link from '@/components/WikiLink';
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
  const pages = await fetchAllPages();
  const { canEdit } = await pageAccess(revision.path);
  const rendered = String(await remark().use(gfm).use(html).process(revision.content));
  const body = renderWikiLinks(
    rendered,
    new Map(pages.map((p) => [p.id, p])),
    pagesByTitle(pages, revision.path)
  );
  return (
    <main>
      <header className="wiki-page-title">
        <h1>{revision.title}</h1>
        {!revision.latest && canEdit && (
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
        <Link className="wiki-section-action" href={'/docs/' + revision.path}>
          최신판 보기
        </Link>{' '}
        <Link className="wiki-section-action" href={'/docs/' + revision.path + '?mode=history'}>
          역사 보기
        </Link>
      </div>
      <details className="mb-4">
        <summary className="cursor-pointer text-[#0645ad]">저장된 원문 보기</summary>
        <pre className="whitespace-pre-wrap break-words">{revision.content}</pre>
      </details>
      <article className="prose max-w-none">
        <MarkdownViewer pages={pages} content={body} />
      </article>
    </main>
  );
}
