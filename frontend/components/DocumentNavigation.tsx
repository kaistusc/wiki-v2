'use client';
import { useState } from 'react';

import {
  ancestors,
  categoryHref,
  organization,
  pageCategory,
  type PageInfo,
} from '@/lib/organization';

import { CategoryMembers, EditCategories } from './CategoryMembership';
import { usePagePermissions } from './PagePermissions';
import Link from './WikiLink';
import Subcategories from './Subcategories';

type Props = { pages: PageInfo[]; path: string };
const link = 'text-[#0745ad] hover:underline';
export function Breadcrumbs({ path, pages }: Props) {
  return (
    <nav
      aria-label="문서 경로"
      className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500"
    >
      <Link className={link} href="/">
        대문
      </Link>
      {ancestors(path, pages).map((a) => (
        <span key={a.path}>
          ›　
          {a.page ? (
            <Link className={link} href={'/docs/' + a.path}>
              {a.label}
            </Link>
          ) : (
            a.label
          )}
        </span>
      ))}
      <span aria-current="page">
        ›　{pages.find((p) => p.path === path)?.title ?? path.split('/').at(-1)}
      </span>
    </nav>
  );
}
export function RelatedDocuments({ pages, path }: Props) {
  const permissions = usePagePermissions();
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const current = pages.find((p) => p.path === path);
  const names = organization(current?.tags).categories;
  const category = pageCategory(current?.title ?? '');
  const children = pages.filter((p) => p.path.startsWith(path + '/'));
  const direct = children.filter((p) => !p.path.slice(path.length + 1).includes('/'));
  const counts = new Map<string, number>();
  for (const c of children) {
    const parent = path + '/' + c.path.slice(path.length + 1).split('/')[0];
    if (parent !== c.path) counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return (
    <div className={category ? 'wiki-category-content' : 'mt-7 space-y-4'}>
      {category && <Subcategories parent={category} pages={pages} />}
      {category && <CategoryMembers name={category} pages={pages} />}
      {!category && !!direct.length && (
        <section className="border-t border-slate-300 pt-4">
          <h2 className="mb-3 text-base font-bold text-slate-800">
            하위 문서 <span className="text-sm font-normal">{direct.length}개</span>
          </h2>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {(showAll ? direct : direct.slice(0, 8)).map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-2">
                <Link className={link + ' break-all'} href={'/docs/' + p.path}>
                  {p.title}
                </Link>
                {counts.has(p.path) && (
                  <span className="shrink-0 text-xs">하위 {counts.get(p.path)}개</span>
                )}
              </li>
            ))}
          </ul>
          {direct.length > 8 && (
            <button type="button" className={'mt-3 ' + link} onClick={() => setShowAll(!showAll)}>
              {showAll ? '접기' : '전체 하위 문서 보기 ↓'}
            </button>
          )}
        </section>
      )}
      <div className="wiki-category-parents">
        <div className="wiki-category-row">
          <Link className="wiki-category-label" href="/categories">
            {category ? '상위 분류' : '분류'}
          </Link>
          {!editing &&
            (names.length ? (
              <ul className="wiki-category-links">
                {names.map((n) => (
                  <li key={n}>
                    <Link href={categoryHref(n, pages)}>{n}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-[#54595d]">{category ? '없음' : '미분류'}</span>
            ))}
          {current && permissions?.canEdit && !editing && (
            <button type="button" className="wiki-section-action" onClick={() => setEditing(true)}>
              {category ? '상위 분류 추가' : '분류 지정'}
            </button>
          )}
          <Link className="ml-auto text-xs" href="/categories">
            전체 분류 모아보기
          </Link>
        </div>
        {editing && current && permissions?.canEdit && (
          <EditCategories page={current} pages={pages} close={() => setEditing(false)} />
        )}
      </div>
    </div>
  );
}
