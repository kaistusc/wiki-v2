'use client';

import { useEffect, useRef, useState } from 'react';

import { getWikiPage } from '@/lib/wiki';
import { parameters, templateCalls, templateTitle, type TemplatePage } from '@/lib/templateSyntax';
import { readDesign } from '@/lib/visualTemplate';

import { FillTemplate } from './TemplateFields';
import Link from './WikiLink';

type Props = {
  pages: TemplatePage[];
  selection: string;
  close: (value?: string) => void;
};

export default function TemplateDialog({ pages, selection, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const call = templateCalls(selection).find((c) => c.raw === selection);
  const [query, setQuery] = useState(call?.title.slice(2) ?? '');
  const [page, setPage] = useState(() =>
    pages.find((p) => p.title.startsWith('틀:') && templateTitle(p.title) === call?.title)
  );
  const [source, setSource] = useState<string>();
  const [failed, setFailed] = useState(false);
  const title = templateTitle(query);
  const matches = pages.filter(
    (p) =>
      p.title.startsWith('틀:') &&
      templateTitle(p.title).toLowerCase().includes(title.toLowerCase())
  );
  const fields = parameters(source ?? '');
  const values = call && call.title === page?.title ? call.args : new Map<string, string>();
  for (const key of values.keys()) if (!fields.has(key)) fields.set(key, undefined);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!page) return;
    let active = true;
    void getWikiPage(page.path)
      .then((result) => {
        if (!active) return;
        if (result) setSource(result.content ?? '');
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [page]);

  const design = readDesign(source);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="template-heading"
      onCancel={() => close()}
      className={
        (design ? 'w-[72rem] ' : 'w-[36rem] ') +
        'm-auto max-w-[94vw] rounded-sm border border-[#a2a9b1] bg-white text-[#202122] shadow-xl backdrop:bg-black/40'
      }
    >
      {design && page ? (
        <FillTemplate
          design={design}
          pages={pages}
          title={page.title}
          selection={selection}
          close={close}
          back={() => {
            setSource(undefined);
            setPage(undefined);
          }}
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!page) {
              if (matches[0]) setPage(matches[0]);
              return;
            }
            if (source === undefined) return;
            const data = new FormData(e.currentTarget);
            let result = '{{' + page.title.slice(2);
            for (const key of fields.keys()) {
              const value = String(data.get(key) ?? '');
              if (value || values.has(key)) result += '|' + key + '=' + value;
            }
            close(result + '}}');
          }}
        >
          <header className="flex items-center justify-between gap-3 border-b border-gray-300 p-3">
            <button
              type="button"
              className="px-2 py-1 font-bold hover:bg-gray-100"
              onClick={() => {
                if (!page) close();
                else {
                  setPage(undefined);
                  setSource(undefined);
                  setFailed(false);
                }
              }}
            >
              {page ? '뒤로' : '취소'}
            </button>
            <h2 id="template-heading" className="truncate text-lg font-bold">
              {page?.title ?? '틀 추가'}
            </h2>
            <button
              disabled={page ? source === undefined : !matches.length}
              className="rounded-sm bg-[#36c] px-4 py-2 font-bold text-white disabled:bg-gray-400"
            >
              {page ? (call ? '변경사항 적용' : '넣기') : '다음'}
            </button>
          </header>
          <div className="max-h-[65vh] overflow-auto p-5 text-sm">
            {!page ? (
              <>
                <label className="font-bold">
                  틀 찾기
                  <input
                    autoFocus
                    className="mt-2 w-full border border-[#72777d] p-2 font-normal focus:outline-[#36c]"
                    value={query}
                    placeholder="틀 이름 검색"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <div className="my-2 divide-y divide-gray-200">
                  {matches.map((p) => (
                    <button
                      type="button"
                      key={p.path}
                      className="block w-full px-3 py-2 text-left hover:bg-[#eaf3ff] focus:bg-[#eaf3ff]"
                      onClick={() => setPage(p)}
                    >
                      {p.title.slice(2)}
                    </button>
                  ))}
                </div>
                {!matches.length && <p className="mb-3 text-gray-600">검색 결과가 없습니다.</p>}
                {!matches.some((p) => p.title === title) && title.length > 2 && (
                  <Link
                    className="text-[#b32424] hover:underline"
                    href={'/templates/new?title=' + encodeURIComponent(title)}
                  >
                    {title} 만들기
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link className="text-[#36c] hover:underline" href={'/docs/' + page.path}>
                  틀 문서 보기 ↗
                </Link>
                {failed ? (
                  <p role="alert">틀을 불러오지 못했습니다.</p>
                ) : source === undefined ? (
                  <p role="status">불러오는 중…</p>
                ) : (
                  <>
                    {!fields.size && <p className="mt-4">이 틀에는 입력할 변수가 없습니다.</p>}
                    {[...fields].map(([key, fallback]) => (
                      <label className="mt-4 block font-bold" key={key}>
                        {key}
                        <input
                          name={key}
                          defaultValue={values.get(key)}
                          placeholder={fallback === undefined ? '값 입력' : '기본값 · ' + fallback}
                          pattern="[^|{}]*"
                          title="세로줄과 중괄호는 입력할 수 없습니다."
                          className="mt-1 w-full border border-[#72777d] p-2 font-normal focus:outline-[#36c]"
                        />
                      </label>
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        </form>
      )}
    </dialog>
  );
}
