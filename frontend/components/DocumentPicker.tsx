'use client';
import { useState, useRef, useEffect } from 'react';

import { documentLink, wikiReference, documentMatches } from '@/lib/documentLink';
import type { TemplatePage } from '@/lib/templateSyntax';

export default function DocumentPicker({
  listCount,
  initialLabel = '',
  pages,
  close,
}: {
  listCount?: number;
  initialLabel?: string;
  pages: TemplatePage[];
  close: (text?: string) => void;
}) {
  const search = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [composing, setComposing] = useState(false);
  const [label, setLabel] = useState(initialLabel);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function select(link: string) {
    close(link);
    if (listCount !== undefined) {
      setQ('');
      setLabel('');
      search.current?.focus();
    }
  }
  const titles = new Map(pages.map((p) => [p.title, p]));
  const { matches, missing } = documentMatches(pages, q, composing);
  return (
    <dialog
      className="vt-ui m-auto w-[30rem] max-w-[92vw] p-5 shadow-xl backdrop:bg-black/40"
      ref={ref}
      onCancel={() => close()}
    >
      <header className="vt-bar">
        <h2>{listCount === undefined ? '문서 인용' : '문서 리스트 · ' + listCount + '개'}</h2>
        <button type="button" onClick={() => close()}>
          {listCount === undefined ? '취소' : '완료'}
        </button>
      </header>
      <label>
        문서 찾기
        <input
          ref={search}
          autoFocus
          value={q}
          placeholder="문서 이름 또는 경로 일부 입력"
          onChange={(e) => setQ(e.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={(e) => {
            setQ(e.currentTarget.value);
            setComposing(false);
          }}
        />
      </label>
      <label>
        표시할 글자 (선택)
        <input value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      {/* Keep the result hit targets stable when a click commits Korean IME input. */}
      <div className="grid h-48 content-start overflow-y-auto" aria-label="기존 문서">
        {matches.map((p) => (
          <button
            type="button"
            className="break-all p-2 text-left text-[#0645ad] hover:bg-blue-50"
            key={p.path}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              select(
                p.title.startsWith('분류:') ||
                  pages.some((other) => other.path !== p.path && other.title === p.title)
                  ? documentLink(p.title, label, p.path)
                  : wikiReference(p.title, label, titles)
              )
            }
          >
            {p.title}
            {p.path.includes('/') && (
              <span className="block text-xs text-slate-500">/{p.path}</span>
            )}
          </button>
        ))}
        {!matches.length && (
          <p className="p-2">
            {q.trim() ? '일치하는 문서가 없습니다.' : '연결할 문서 이름을 입력하세요.'}
          </p>
        )}
      </div>
      <div className="h-16 border-t border-gray-200">
        {missing && (
          <button
            type="button"
            className="block w-full p-2 text-left text-[#ba0000] hover:bg-red-50"
            onClick={() => select(wikiReference(missing, label, titles))}
          >
            <span className="flex gap-1">
              <strong className="truncate">{missing}</strong>
              <span className="shrink-0">· 없는 문서로 연결</span>
            </span>
            <span className="block text-xs text-gray-600">
              문서가 만들어질 때까지 빨간 링크로 표시됩니다.
            </span>
          </button>
        )}
      </div>
    </dialog>
  );
}

export function DocumentInsertButton({
  editor,
  pages,
  change,
}: {
  editor: React.RefObject<HTMLTextAreaElement | null>;
  pages: TemplatePage[];
  change: (value: string) => void;
}) {
  const [selection, setSelection] = useState<{ start: number; end: number; label: string }>();
  return (
    <>
      <button
        type="button"
        className="border border-gray-400 px-3 py-1 text-sm"
        onClick={() => {
          const el = editor.current;
          if (el)
            setSelection({
              start: el.selectionStart,
              end: el.selectionEnd,
              label: el.value.slice(el.selectionStart, el.selectionEnd),
            });
        }}
      >
        문서 인용
      </button>
      {selection && (
        <DocumentPicker
          pages={pages}
          initialLabel={selection.label}
          close={(link) => {
            setSelection(undefined);
            const el = editor.current;
            if (!el || !link) return;
            const { start, end } = selection;
            change(el.value.slice(0, start) + link + el.value.slice(end));
            requestAnimationFrame(() => {
              el.focus();
              el.setSelectionRange(start + link.length, start + link.length);
            });
          }}
        />
      )}
    </>
  );
}
