'use client';
import { basePath } from '@/lib/siteMode';

import { useMemo, useEffect, useRef, useState } from 'react';

import UserLink from '@/components/UserLink';
import type { ChangedPage } from '@/lib/editConflict';
import OrganizationFields from '@/components/OrganizationFields';
import {
  parentPath,
  organization,
  extractCategories,
  type Organization,
  type PageInfo,
} from '@/lib/organization';
import { findDocumentConflict, type DocumentSummary } from '@/lib/documentConflict';
import { parseMarkdown } from '@/lib/parseMarkdown';
import { templateTitle } from '@/lib/templateSyntax';
import { saveDocument, type WikiRevisionMetaInput } from '@/lib/wiki';

import { ContentDiff } from './VersionDiffView';
import type { DraftControl } from './useLocalDraft';

export type Draft = {
  revision?: Pick<WikiRevisionMetaInput, 'editMessage' | 'isMinor'>;
  title: string;
  body: string | (() => Promise<string>);
};
type Conflict = Draft & { page: DocumentSummary & { canEdit?: boolean | null } };

export function useDocumentSave(
  pages: PageInfo[],
  parent = '',
  source?: DocumentSummary & { canDelete: boolean },
  initialTitle?: string,
  onParent?: (path: string) => void,
  wikitext = false
) {
  const [review, setReview] = useState<{
    latest: ChangedPage;
    draft: Draft & { body: string };
    overwriteId?: number;
    base?: string;
    target?: string;
  }>();
  const [showDiff, setShowDiff] = useState(false);
  const [selection, setSelection] = useState<Organization>();
  const [baseVersion, setBaseVersion] = useState(source?.updatedAt);
  const clearDraft = useRef<() => void>(() => {});
  const draftControl = useMemo<DraftControl>(
    () => ({
      version: baseVersion,
      selection,
      register(callback) {
        clearDraft.current = callback;
      },
      apply(version, org) {
        setBaseVersion(version);
        setSelection(org);
      },
    }),
    [baseVersion, selection]
  );
  const original = organization(pages.find((p) => p.id === source?.id)?.tags);
  const settings = (
    <OrganizationFields
      pages={pages}
      sourcePath={source?.path}
      parent={parent}
      onParent={onParent}
      title={source?.title ?? initialTitle}
      value={selection ?? original}
      change={setSelection}
    />
  );
  const modal = useRef<HTMLDialogElement>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [summary, setSummary] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const page = conflict?.page;
  useEffect(() => {
    if (!page) return;
    if (!modal.current?.open) modal.current?.showModal();
    if (page.canEdit !== undefined) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ path: page.path });
    function resolve(canEdit: boolean | null) {
      if (!controller.signal.aborted)
        setConflict((current) =>
          current && current.page === page
            ? { ...current, page: { ...current.page, canEdit } }
            : current
        );
    }
    fetch(basePath + '/api/wiki/auth/page-permissions?' + query, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) =>
        resolve(response.ok ? (await response.json()).canEdit === true : null)
      )
      .catch(() => resolve(null));
    return () => controller.abort();
  }, [page]);

  useEffect(() => {
    if (review && !modal.current?.open) modal.current?.showModal();
  }, [review]);

  async function save(
    draft: Draft,
    overwriteId?: number,
    base = baseVersion,
    target = page?.updatedAt
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const existing =
        overwriteId === undefined &&
        (!source || source.title !== draft.title || parentPath(source.path) !== parent) &&
        findDocumentConflict(pages, draft.title, parent, source?.id);
      if (existing) {
        setConflict({ ...draft, page: existing });
        setName(draft.title);
        setSummary('');
        return;
      }
      const body = typeof draft.body === 'function' ? await draft.body() : draft.body;
      const parsed = wikitext ? { content: body, categories: [] } : extractCategories(body);
      const chosen = selection ?? original;
      const result = await saveDocument(draft.title, parent, parsed.content, {
        organization:
          selection || parsed.categories.length
            ? { ...chosen, categories: [...new Set([...chosen.categories, ...parsed.categories])] }
            : undefined,
        baseVersion: base,
        targetVersion: target,
        overwriteId,
        sourceId: source?.id,
        sourcePath: source?.path,
        editMessage: source ? draft.revision?.editMessage : summary,
        isMinor: draft.revision?.isMinor,
      });
      if ('error' in result) throw new Error(result.error);
      if ('stale' in result) {
        const latest = result.stale;
        setShowDiff(false);
        setReview({
          latest,
          draft: { ...draft, body },
          overwriteId,
          base: latest.id === source?.id ? latest.updatedAt : base,
          target: latest.id === overwriteId ? latest.updatedAt : target,
        });
        return;
      }
      if ('conflict' in result) {
        setReview(undefined);
        setConflict({ ...draft, body, page: result.conflict });
        setName(draft.title);
        setSummary('');
        return;
      }
      clearDraft.current();
      window.location.assign(basePath + '/docs/' + result.path);
    } catch (e) {
      const message = e instanceof Error ? e.message : '저장하지 못했습니다.';
      if (modal.current?.open) setError(message);
      else alert(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(markdown: string, revision?: WikiRevisionMetaInput) {
    try {
      await save({ ...parseMarkdown(markdown), revision });
    } catch (e) {
      if (e instanceof Error) alert(e.message);
    }
  }

  const canOverwrite = page?.canEdit && (!source || source.canDelete);
  const template = conflict?.title.startsWith('틀:');
  const nextTitle = template ? templateTitle(name) : name.trim();
  const dialog = (
    <dialog
      ref={modal}
      aria-labelledby="conflict-heading"
      className={
        'm-auto p-6 shadow-xl backdrop:bg-black/40 ' +
        (review ? 'w-[min(94vw,72rem)]' : 'w-[min(92vw,28rem)] rounded-xl')
      }
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) {
          setConflict(null);
          setReview(undefined);
        }
      }}
    >
      {review && (
        <>
          <header className="wiki-page-title">
            <h1 id="conflict-heading">편집 충돌</h1>
          </header>
          <p className="my-3">
            ‘{review.latest.title}’ 문서가 변경되어 저장을 멈췄습니다. 최신 내용을 확인하고 필요한
            부분을 내 초안에 합쳐 주세요.
          </p>
          <p className="mb-3 text-sm">
            <a
              className="text-[#0645ad] hover:underline"
              href={'/docs/' + review.latest.path}
              target="_blank"
              rel="noopener noreferrer"
            >
              최신 문서 새 탭에서 보기 ↗
            </a>
            {' · '}
            <UserLink id={review.latest.authorId} name={review.latest.authorName} /> ·{' '}
            {new Date(review.latest.updatedAt).toLocaleString('ko-KR')}
            {' · '}분류 {review.latest.organization.categories.join(', ') || '없음'}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <label>
              현재 저장된 본문
              <textarea
                className="block w-full h-[38vh] border border-gray-400 bg-gray-50 p-2 text-sm"
                readOnly
                value={review.latest.content}
              />
            </label>
            <label>
              내 초안 · {review.draft.title}
              <textarea
                className="block w-full h-[38vh] border border-gray-400 p-2 text-sm"
                disabled={busy}
                value={review.draft.body}
                onChange={(e) =>
                  setReview({ ...review, draft: { ...review.draft, body: e.target.value } })
                }
              />
            </label>
          </div>
          <button
            className="wiki-section-action"
            type="button"
            aria-expanded={showDiff}
            onClick={() => setShowDiff(!showDiff)}
          >
            {showDiff ? '차이 닫기' : '최신판과 차이 보기'}
          </button>
          {showDiff && (
            <ContentDiff
              before={review.latest.content}
              after={review.draft.body}
              left="최신판"
              right="내 초안"
            />
          )}
          <p className="mt-3 text-sm">
            저장하면 최신 본문을 내 초안으로 교체합니다. 취소하면 이 창에서 수정한 내용은 사라지고
            원래 편집기로 돌아갑니다.
          </p>
          {selection && <p>저장할 분류 · {selection.categories.join(', ') || '없음'}</p>}
          {review.overwriteId && source && (
            <p className="text-red-700">
              덮어쓰면 원본 문서 ‘{source.title}’은 휴지통으로 이동합니다.
            </p>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-4">
            <button
              type="button"
              className="wiki-save"
              disabled={busy}
              onClick={() =>
                void save(review.draft, review.overwriteId, review.base, review.target)
              }
            >
              {busy ? '저장 중…' : '내 초안으로 덮어쓰기'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="text-[#0645ad]"
              onClick={() => modal.current?.close()}
            >
              취소
            </button>
          </div>
        </>
      )}
      {!review && conflict && page && (
        <>
          <h2 id="conflict-heading" className="text-lg font-bold">
            같은 이름이나 경로의 문서가 있습니다
          </h2>
          <a
            className="my-3 block break-all text-blue-700 underline"
            href={'/docs/' + page.path}
            target="_blank"
            rel="noopener noreferrer"
          >
            {page.title} (/{page.path}) 새 탭에서 보기 ↗
          </a>
          <p className="text-sm">
            {page.canEdit === undefined
              ? '기존 문서의 편집 권한을 확인하고 있습니다.'
              : page.canEdit === null
                ? '편집 권한을 확인하지 못했습니다. 취소 후 다시 시도해 주세요.'
                : page.canEdit && source && !source.canDelete
                  ? '원본 문서를 휴지통으로 옮길 권한이 없어 덮어쓸 수 없습니다.'
                  : page.canEdit
                    ? '덮어쓰면 기존 문서의 이름과 이력은 유지되고 본문이 교체됩니다.'
                    : '기존 문서의 편집 권한이 없어 덮어쓸 수 없습니다.'}
          </p>
          {source && (
            <div className="mt-3 break-words text-sm">
              {canOverwrite && (
                <p>
                  덮어쓰면 원본 문서 ‘{source.title}’은 휴지통으로 이동하고 이전 주소 /{source.path}
                  는 사라집니다. 하위 문서는 /{page.path} 아래로 이동합니다.
                </p>
              )}
              <p>
                편집 요약 ·{' '}
                {conflict.revision?.editMessage ||
                  (nextTitle === conflict.title && canOverwrite ? '문서 덮어쓰기' : '없음')}
              </p>
              <p>잔글 · {conflict.revision?.isMinor ? '예' : '아니요'}</p>
            </div>
          )}
          {!source && page.canEdit && nextTitle === conflict.title && (
            <label className="mt-5 block">
              덮어쓰기 편집 요약 (선택)
              <input
                className="mt-1 w-full rounded border p-2"
                placeholder="문서 덮어쓰기"
                value={summary}
                disabled={busy}
                onChange={(e) => setSummary(e.target.value)}
              />
            </label>
          )}
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (template && (nextTitle === '틀:' || /[{}|<>/]/.test(name)))
                return setError('유효한 틀 이름을 입력하세요.');
              void save({ title: nextTitle, body: conflict.body, revision: conflict.revision });
            }}
          >
            <label>
              {source ? '변경할 문서 이름' : '새 문서 이름'}
              <input
                className="mt-1 w-full rounded border p-2"
                value={name}
                disabled={busy}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2 text-sm [&_button]:rounded [&_button]:px-3 [&_button]:py-2 [&_button:disabled]:opacity-50">
              <button type="button" disabled={busy} onClick={() => modal.current?.close()}>
                취소
              </button>
              {canOverwrite && (
                <button
                  type="button"
                  className="border text-red-700"
                  disabled={busy || nextTitle !== conflict.title}
                  onClick={() => void save(conflict, page.id)}
                >
                  덮어쓰기
                </button>
              )}
              <button
                className="bg-blue-700 text-white"
                disabled={busy || !nextTitle || nextTitle === conflict.title}
              >
                이름 바꾸고 저장
              </button>
            </div>
          </form>
        </>
      )}
    </dialog>
  );
  return { draftControl, handleSave, saveDraft: save, dialog, settings };
}
