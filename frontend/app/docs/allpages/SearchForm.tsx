'use client';
import { basePath } from '@/lib/siteMode';

import { useState } from 'react';

import type { DirectoryQuery } from '@/lib/directorySearch';

export default function SearchForm({
  query,
  names,
  types,
  selected,
  uncategorized,
}: {
  query: DirectoryQuery;
  names: string[];
  types: string[];
  selected: string[];
  uncategorized: boolean;
}) {
  const [scope, setScope] = useState(selected);
  const reset = uncategorized ? '/docs/allpages?filter=uncategorized' : '/docs/allpages';
  return (
    <form action={basePath + '/docs/allpages'} className="wiki-search-panel" role="search">
      {uncategorized && <input type="hidden" name="filter" value="uncategorized" />}
      <div className="wiki-search-line">
        <input
          type="search"
          name="q"
          defaultValue={query.q}
          aria-label="전체 문서 검색"
          placeholder="제목, 경로 또는 본문에서 검색"
        />
        <button disabled={!scope.length}>검색</button>
      </div>
      <details open={!!(query.title || query.without || query.phrase || query.category)}>
        <summary>고급 검색</summary>
        <div className="wiki-advanced-fields">
          <label>
            정확히 일치하는 문구
            <input
              name="phrase"
              defaultValue={query.phrase}
              placeholder="예) 중앙운영위원회 회의록"
            />
          </label>
          <label>
            제외할 단어
            <input
              name="without"
              defaultValue={query.without}
              placeholder="여러 단어는 공백으로 구분"
            />
          </label>
          <label>
            제목에 포함할 단어
            <input name="title" defaultValue={query.title} />
          </label>
          {!uncategorized && (
            <label>
              다음 분류에 속함
              <input
                name="category"
                defaultValue={query.category}
                list="directory-categories"
                placeholder="분류 이름 입력"
              />
              <datalist id="directory-categories">
                {names.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
          )}
        </div>
      </details>
      <details open={selected.length !== types.length}>
        <summary>
          검색 범위{' '}
          <span>
            {scope.length === types.length
              ? '모든 이름공간'
              : scope.join(' · ') || '한 개 이상 선택하세요'}
          </span>
        </summary>
        <div className="wiki-filter-row">
          <button type="button" className="wiki-section-action" onClick={() => setScope(types)}>
            전체 선택
          </button>
          {types.map((t) => (
            <label key={t}>
              <input
                type="checkbox"
                name="ns"
                value={t}
                checked={scope.includes(t)}
                onChange={(e) =>
                  setScope(e.target.checked ? [...scope, t] : scope.filter((s) => s !== t))
                }
              />{' '}
              {t}
            </label>
          ))}
        </div>
      </details>
      <div className="wiki-filter-row">
        <span>검색한 단어를 모두 포함하는 항목을 찾습니다.</span>
        <a href={reset} className="wiki-reset">
          조건 초기화
        </a>
      </div>
    </form>
  );
}
