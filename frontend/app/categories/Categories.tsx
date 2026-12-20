'use client';
import { useMemo, useState } from 'react';

import { CategoryMembers } from '@/components/CategoryMembership';
import WikiTree from '@/components/WikiTree';
import { categoryItems, treeRoots } from '@/lib/directory';
import Subcategories from '@/components/Subcategories';
import Link from '@/components/WikiLink';
import {
  categoryIndex,
  categoryHref,
  categoryName,
  organization,
  validCategory,
  type PageInfo,
} from '@/lib/organization';

export default function Categories({
  pages,
  name,
  spaces,
}: {
  pages: PageInfo[];
  name?: string;
  spaces: boolean;
}) {
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [filter, setFilter] = useState('top');
  const [creating, setCreating] = useState(false);
  const index = useMemo(() => categoryIndex(pages), [pages]);
  const term = query.trim().normalize().toLowerCase();
  const matches = (s: string) => s.toLowerCase().includes(term);
  const selected = name ? categoryName(name) : '';
  const byName = new Map(index.map((g) => [g.name, g]));
  const items = useMemo(() => categoryItems(index), [index]);
  const groups = term
    ? items.filter((item) => matches(item.label))
    : filter === 'top'
      ? treeRoots(items)
      : items;
  const roots = pages.filter((p) => organization(p.tags).space && matches(p.title + ' ' + p.path));
  const create = (n: string) => '/write?title=' + encodeURIComponent('분류:' + n);
  const link = 'text-[#0745ad] hover:underline';
  if (spaces)
    return (
      <section className="mx-auto max-w-5xl space-y-5">
        <h1 className="text-3xl font-bold text-slate-900">단체별 문서 공간</h1>
        <p>단체 대표 문서를 열면 왼쪽에서 해당 단체의 하위 문서를 탐색할 수 있습니다.</p>
        <input
          type="search"
          className="w-full rounded border border-slate-400 px-3 py-2"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="단체 이름 검색"
          aria-label="단체 이름 검색"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {roots.map((p) => (
            <Link
              key={p.id}
              className="rounded border border-slate-200 p-4 hover:bg-blue-50"
              href={'/docs/' + p.path}
            >
              <strong className={link}>{p.title}</strong>
              <span className="mt-2 block text-xs">
                하위 문서 {pages.filter((c) => c.path.startsWith(p.path + '/')).length}개
              </span>
            </Link>
          ))}
        </div>
        {!roots.length && (
          <p>
            {term
              ? '검색 결과가 없습니다.'
              : '아직 등록된 단체가 없습니다. 대표 문서를 편집할 때 ‘단체 대표 문서로 지정’을 선택하세요.'}
          </p>
        )}
        <Link className={link} href="/categories">
          전체 분류 모아보기 →
        </Link>
      </section>
    );
  if (selected && validCategory(selected))
    return (
      <section className="space-y-5">
        <Link className={link} href="/categories">
          ← 전체 분류 모아보기
        </Link>
        <header className="wiki-category-title">
          <h1>분류:{selected}</h1>
        </header>
        <Subcategories parent={selected} pages={pages} />
        <CategoryMembers name={selected} pages={pages} />
        <Link className={link} href={create(selected)}>
          분류 문서 만들기 →
        </Link>
      </section>
    );
  const draft = categoryName(newName);
  return (
    <div className="wiki-category-directory">
      <header className="wiki-category-title">
        <h1>전체 분류 모아보기</h1>
        <button
          className="wiki-section-action"
          aria-expanded={creating}
          onClick={() => setCreating(!creating)}
        >
          {creating ? '닫기' : '새 분류 만들기'}
        </button>
      </header>
      {creating && (
        <div className="wiki-inline-categories">
          <label>
            새 분류 이름
            <input
              autoFocus
              maxLength={60}
              className="wiki-cat-search"
              placeholder="예) 학생자치단체"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          {validCategory(draft) && (
            <Link
              className={link}
              href={byName.has(draft) ? categoryHref(draft, pages) : create(draft)}
            >
              {byName.has(draft) ? '이미 있는 분류 보기' : '분류 만들기'} →
            </Link>
          )}
        </div>
      )}
      <p>분류명 옆의 삼각형을 누르면 하위 분류가 펼쳐집니다.</p>
      <nav aria-label="분류 보기 방식">
        <ul className="wiki-category-links">
          {[
            ['top', '분류 트리'],
            ['all', '전체 분류 (' + index.length + ')'],
          ].map(([id, label]) => (
            <li key={id}>
              <button
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(id);
                  setQuery('');
                }}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <input
        className="wiki-cat-search"
        type="search"
        aria-label="분류 검색"
        placeholder="전체 분류에서 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <section className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>{term ? '분류 검색 결과' : filter === 'top' ? '최상위 분류' : '전체 분류'}</h2>
          <small>{groups.length}개</small>
        </div>
        <WikiTree key={filter} items={items} kind="분류" visible={groups.map((item) => item.key)} />
        {!groups.length && <p>{term ? '검색 결과가 없습니다.' : '표시할 분류가 없습니다.'}</p>}
      </section>
    </div>
  );
}
