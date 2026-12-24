'use client';

import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';

// import MarkdownEditor from '@/components/WikiEditor';
const MarkdownEditor = dynamic(() => import('./WikiEditor'), {
  ssr: false,
  loading: () => (
    <div className="flex justify-center items-center h-[70vh] bg-gray-50 border border-gray-200 rounded-md">
      <span className="text-gray-500">에디터를 불러오는 중...</span>
    </div>
  ),
});
import { systemLists } from '@/lib/dynamicList';
import { pagesByTitle } from '@/lib/organization';
import { shortDocumentLinks } from '@/lib/documentLink';
import { editableTemplate, templateSource } from '@/lib/templateEdit';
import { readDesign, serializeDesign } from '@/lib/visualTemplate';
import { templateCalls } from '@/lib/templateSyntax';
import Link from '@/components/WikiLink';
import { storageToEditor, editorToStorage } from '@/lib/wikiLinkTransform';
import { WikiRevisionMetaInput } from '@/lib/wiki';

import { useLocalDraft, type DraftControl } from './useLocalDraft';
import { ContentDiff } from './VersionDiffView';
import { DesignPreview } from './TemplateFields';
import { DocumentInsertButton } from './DocumentPicker';
import TemplateBuilder from './TemplateBuilder';

type Props = {
  draftControl: DraftControl;
  storedContent: string;
  allPages: { id: number; title: string; path: string }[];
  onSave: (markdownForStorage: string, revisionMeta: WikiRevisionMetaInput) => Promise<void>;
  isNewPage?: boolean;
  contextPath?: string;
  wikitext?: boolean;
};

export default function WikiEditorWrapper({
  draftControl,
  storedContent,
  allPages,
  onSave,
  isNewPage = false,
  contextPath = '',
  wikitext = false,
}: Props) {
  const sourceEditor = useRef<HTMLTextAreaElement>(null);
  const pageById = new Map(allPages.map((p) => [p.id, { title: p.title, path: p.path }]));

  const pageByTitle = pagesByTitle(allPages, contextPath);

  const [heading, ...lines] = storedContent.split('\n');
  const isTemplate = !wikitext && !isNewPage && heading.startsWith('# 틀:');
  const [visual, setVisual] = useState(true);
  const [markdown, setMarkdown] = useState(() => {
    if (wikitext) return storedContent;
    const design = isTemplate && readDesign(lines.join('\n'));
    if (design) {
      for (const field of design.fields) {
        field.label = shortDocumentLinks(field.label, allPages);
        field.body = shortDocumentLinks(field.body, allPages);
      }
      return heading + '\n' + serializeDesign(design);
    }
    return shortDocumentLinks(storageToEditor(storedContent, pageById), allPages);
  });
  const body = markdown.slice(heading.length + 1);
  const template = isTemplate ? editableTemplate(body) : undefined;
  function storage(source: string) {
    return readDesign(source)
      ? heading + '\n' + source
      : editorToStorage(heading + '\n' + source, pageByTitle);
  }

  const templates = allPages.filter((p) => p.title.startsWith('틀:'));
  const used = [...new Set(templateCalls(markdown).map((c) => c.title))];
  const [editMessage, setEditMessage] = useState('');
  const [isMinor, setIsMinor] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [generation, setGeneration] = useState(0);
  const [initial] = useState(markdown);
  const [visualDraft, setVisualDraft] = useState<string>();
  const draftText =
    visual && template?.design && visualDraft !== undefined ? visualDraft : markdown;
  const [compare, setCompare] = useState(false);
  const draftNotice = useLocalDraft(
    draftControl,
    { markdown: draftText, editMessage, isMinor },
    (data) => {
      setMarkdown(data.markdown);
      setEditMessage(data.editMessage);
      setIsMinor(data.isMinor);
      setGeneration((n) => n + 1);
      setVisual(false);
    }
  );
  const handleSave = async () => {
    if (isSaving || isUploading || (template && !template.design)) return;

    try {
      setIsSaving(true);

      const markdownForStorage = wikitext
        ? markdown
        : isTemplate
          ? storage(body)
          : editorToStorage(markdown, pageByTitle);

      await onSave(markdownForStorage, {
        editMessage: isNewPage ? null : editMessage.trim() || null,
        isMinor: isNewPage ? false : isMinor,
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (visual && template?.design)
    return (
      <>
        {draftNotice}
        <TemplateBuilder
          initial={template.design}
          onDraft={(design) => setVisualDraft(heading + '\n' + templateSource(body, design))}
          initialTitle={heading.slice(2)}
          pages={allPages}
          showSource={(draft) => {
            setMarkdown(heading + '\n' + templateSource(body, draft));
            setVisual(false);
          }}
          onSave={(source) => {
            const draft = readDesign(source.slice(source.indexOf('\n') + 1));
            if (!draft) throw new Error('틀 구성을 확인하세요.');
            return onSave(storage(templateSource(body, draft)), {
              editMessage: editMessage.trim() || '틀 구성 수정',
              isMinor,
            });
          }}
        />
        <button
          className="wiki-section-action"
          type="button"
          aria-expanded={compare}
          onClick={() => setCompare(!compare)}
        >
          {compare ? '변경 사항 닫기' : '변경 사항 보기'}
        </button>
        {compare && (
          <ContentDiff before={initial} after={draftText} left="편집 전" right="내 초안" />
        )}
      </>
    );
  return (
    <>
      {draftNotice}
      {wikitext ? (
        <label className="block">
          <span className="mb-2 block font-semibold">위키텍스트 원문</span>
          <span className="mb-3 block text-sm">
            틀과 표는 원래 문법으로 편집합니다. 저장하면 이 문서를 인용한 문서에도 반영됩니다.
          </span>
          <textarea
            spellCheck={false}
            rows={26}
            className="w-full border p-3 font-mono text-sm"
            value={body}
            onChange={(e) => setMarkdown(heading + '\n' + e.target.value)}
          />
        </label>
      ) : template ? (
        <>
          <div className="vt-tools mb-4">
            <button type="button" aria-pressed={true}>
              마크다운 서식
            </button>
            <button
              type="button"
              aria-pressed={false}
              disabled={!template.design || isSaving}
              onClick={() => setVisual(true)}
            >
              시각 편집
            </button>
            {!readDesign(body) && (
              <DocumentInsertButton
                editor={sourceEditor}
                pages={allPages}
                change={(value) => setMarkdown(heading + '\n' + value)}
              />
            )}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <label>
              {readDesign(body) ? '시각 편집 틀 원문 (wiki-template-v1)' : '마크다운 원문'}
              <textarea
                ref={sourceEditor}
                className="w-full border p-3 font-mono"
                rows={20}
                value={body}
                onChange={(e) => {
                  setVisual(false);
                  setMarkdown(heading + '\n' + e.target.value);
                }}
              />
            </label>
            {template.design ? (
              <DesignPreview design={template.design} pages={allPages} />
            ) : (
              <p role="alert">{template.error}</p>
            )}
          </div>
        </>
      ) : (
        <MarkdownEditor
          key={generation}
          templates={allPages}
          initialMarkdown={markdown}
          onChange={setMarkdown}
          isUploading={isUploading}
          onUploadingChange={setIsUploading}
        />
      )}

      {!template && !wikitext && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-[#0645ad]">자동 목록 넣는 법</summary>
          <p>본문에 아래 예시를 입력하면 읽기 화면에서 목록이 자동으로 갱신됩니다.</p>
          <ul className="list-disc pl-5">
            <li>
              분류별 최신 문서 · <code>{'{{문서목록|분류=회의록|개수=10}}'}</code>
            </li>
            <li>
              바로 아래 문서 · <code>{'{{하위문서|정렬=이름순}}'}</code>
            </li>
            <li>
              최근 수정한 문서 · <code>{'{{최근바뀜|개수=5}}'}</code>
            </li>
          </ul>
        </details>
      )}
      {used.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-bold">
            이 문서에서 사용한 틀 ({used.length})
          </summary>
          <ul className="mt-2 list-disc pl-6">
            {used.map((title) => {
              const page = templates.find((p) => p.title === title);
              if (!page && systemLists.includes(title))
                return <li key={title}>{title} (자동 목록)</li>;
              return (
                <li key={title}>
                  <Link
                    className={
                      page ? 'text-[#36c] hover:underline' : 'text-[#b32424] hover:underline'
                    }
                    href={
                      page
                        ? '/docs/' + page.path
                        : '/templates/new?title=' + encodeURIComponent(title)
                    }
                  >
                    {title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <div className="mt-4 space-y-3 border-t border-gray-200 pt-4">
        {!isNewPage && (
          <>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">편집 요약</span>

              <input
                value={editMessage}
                onChange={(e) => setEditMessage(e.target.value)}
                maxLength={75}
                placeholder="예: 오타 수정, 내용 보강, 링크 정리"
                className="w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </label>

            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={isMinor}
                onChange={(e) => setIsMinor(e.target.checked)}
              />
              <span>잔글로 표시</span>
            </label>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            void handleSave();
          }}
          disabled={isSaving || isUploading || !!(template && !template.design)}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? '저장 중...' : '저장'}
        </button>{' '}
        <button
          type="button"
          className="wiki-section-action"
          aria-expanded={compare}
          onClick={() => setCompare(!compare)}
        >
          {compare ? '변경 사항 닫기' : '변경 사항 보기'}
        </button>
        {compare && (
          <ContentDiff
            before={isNewPage ? '' : initial}
            after={draftText}
            left="편집 전"
            right="내 초안"
          />
        )}
      </div>
    </>
  );
}
