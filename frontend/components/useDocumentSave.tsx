'use client';

import { useEffect, useRef, useState } from 'react';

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
  onParent?: (path: string) => void
) {
  const [selection, setSelection] = useState<Organization>();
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
    fetch('/api/wiki/auth/page-permissions?' + query, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) =>
        resolve(response.ok ? (await response.json()).canEdit === true : null)
      )
      .catch(() => resolve(null));
    return () => controller.abort();
  }, [page]);

  async function save(draft: Draft, overwriteId?: number) {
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
      const parsed = extractCategories(body);
      const chosen = selection ?? original;
      const result = await saveDocument(draft.title, parent, parsed.content, {
        organization:
          selection || parsed.categories.length
            ? { ...chosen, categories: [...new Set([...chosen.categories, ...parsed.categories])] }
            : undefined,
        overwriteId,
        sourceId: source?.id,
        sourcePath: source?.path,
        editMessage: source ? draft.revision?.editMessage : summary,
        isMinor: draft.revision?.isMinor,
      });
      if ('error' in result) throw new Error(result.error);
      if ('conflict' in result) {
        setConflict({ ...draft, body, page: result.conflict });
        setName(draft.title);
        setSummary('');
        return;
      }
      window.location.assign('/docs/' + result.path);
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
      className="m-auto w-[min(92vw,28rem)] rounded-xl p-6 shadow-xl backdrop:bg-black/40"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) setConflict(null);
      }}
    >
      {conflict && page && (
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
  return { handleSave, saveDraft: save, dialog, settings };
}
