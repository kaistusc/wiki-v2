'use client';

import { useState } from 'react';

import Link from '@/components/WikiLink';
import { templateTitle, type TemplatePage } from '@/lib/templateSyntax';

export default function Catalog({ pages }: { pages: TemplatePage[] }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const title = templateTitle(query);
  const matches = pages.filter((p) =>
    templateTitle(p.title).toLowerCase().includes(title.toLowerCase())
  );
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(value + ' 복사 완료');
    } catch {
      setStatus('복사할 구문을 직접 선택해 주세요. ' + value);
    }
  }
  return (
    <section className="space-y-5 text-[#202122]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#a2a9b1] pb-3">
        <h1 className="text-3xl font-semibold">틀 모아보기</h1>
        <Link
          className="rounded-sm bg-[#36c] px-4 py-2 font-bold text-white"
          href={'/templates/new?title=' + encodeURIComponent(title)}
        >
          새 틀 만들기
        </Link>
      </header>
      <p>
        여러 문서에서 같은 내용을 쓰려면 호출 구문을 복사하거나 편집기에서 <strong>틀 삽입</strong>
        을 선택하세요. 원본을 수정하면 이 틀을 사용하는 문서에도 반영됩니다.
      </p>
      <div className="flex flex-wrap items-center gap-3 bg-[#f8f9fa] border border-[#c8ccd1] p-4">
        <input
          type="search"
          aria-label="틀 이름 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="틀 이름 검색"
          className="min-w-0 flex-1 basis-56 border border-[#72777d] bg-white p-2"
        />
        <Link href="/docs/wanted" className="text-[#36c] hover:underline">
          작성이 필요한 틀 보기
        </Link>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <strong>
          검색 결과 {matches.length} / 전체 {pages.length}개
        </strong>
        <span role="status" className="break-all text-[#14866d]">
          {status}
        </span>
      </div>
      <ul className="divide-y divide-[#c8ccd1] border-y border-[#a2a9b1]">
        {matches.map((p) => {
          const code = '{{' + p.title.slice(2) + '}}';
          return (
            <li key={p.path} className="grid items-center gap-3 py-4 md:grid-cols-[1fr_1fr_auto]">
              <Link
                className="break-all font-bold text-[#36c] hover:underline"
                href={'/docs/' + p.path}
              >
                {p.title}
              </Link>
              <code className="select-all break-all">{code}</code>
              <div className="flex items-center gap-4 text-[#36c]">
                <button
                  className="cursor-pointer rounded-sm border border-[#a2a9b1] bg-[#f8f9fa] px-3 py-1 font-bold hover:bg-white"
                  onClick={() => void copy(code)}
                >
                  구문 복사
                </button>
                <Link href={'/docs/' + p.path + '?mode=source'}>원문 보기</Link>
              </div>
            </li>
          );
        })}
      </ul>
      {!matches.length && (
        <p className="py-6 text-center">
          {pages.length ? '일치하는 틀이 없습니다.' : '등록된 틀이 없습니다.'}{' '}
          <Link
            className="text-[#36c] hover:underline"
            href={'/templates/new?title=' + encodeURIComponent(title)}
          >
            {title.slice(2) || '첫 틀'} 만들기
          </Link>
        </p>
      )}
    </section>
  );
}
