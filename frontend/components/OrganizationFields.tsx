'use client';
import { useEffect, useState } from 'react';

import CategoryPicker from '@/components/CategoryPicker';
import Link from '@/components/WikiLink';
import {
  categoryIndex,
  categoryBranch,
  pageCategory,
  type Organization,
  type PageInfo,
} from '@/lib/organization';

export default function OrganizationFields({
  pages,
  parent,
  onParent,
  value,
  change,
  title,
  sourcePath,
}: {
  pages: PageInfo[];
  parent: string;
  onParent?: (path: string) => void;
  value: Organization;
  change: (value: Organization) => void;
  title?: string;
  sourcePath?: string;
}) {
  const [groups, setGroups] = useState<{ parent: string; names: string[] }>();
  useEffect(() => {
    const controller = new AbortController();
    if (parent)
      fetch(
        '/api/wiki/auth/page-permissions?' + new URLSearchParams({ path: parent, mode: 'parent' }),
        { signal: controller.signal, cache: 'no-store' }
      )
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            if (!controller.signal.aborted) setGroups({ parent, names: data.editGroups });
          }
        })
        .catch(() => {});
    return () => controller.abort();
  }, [parent]);
  const index = categoryIndex(pages);
  const category = title?.startsWith('분류:') ?? false;
  const excluded = categoryBranch(index, pageCategory(title ?? ''));
  for (const selected of value.categories) excluded.add(selected);
  return (
    <section
      className="wiki-inline-categories my-4 border-y border-[#a2a9b1] py-3 text-sm text-[#202122]"
      aria-label="문서 위치와 분류"
    >
      {!category && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-0 flex-wrap items-center gap-2 font-semibold">
            상위 문서
            {onParent ? (
              <select
                className="max-w-full rounded border border-slate-300 bg-white p-1.5 font-normal"
                value={parent}
                onChange={(e) => onParent(e.target.value)}
              >
                <option value="">없음 · 최상위 문서</option>
                {parent && !pages.some((p) => p.path === parent) && (
                  <option value={parent}>{parent}</option>
                )}
                {pages
                  .filter(
                    (p) =>
                      p.path !== sourcePath &&
                      (!sourcePath || !p.path.startsWith(sourcePath + '/')) &&
                      !p.title.startsWith('틀:') &&
                      !p.title.startsWith('분류:')
                  )
                  .map((p) => (
                    <option key={p.id} value={p.path}>
                      {p.title} · /{p.path}
                    </option>
                  ))}
              </select>
            ) : (
              <span className="font-normal">{parent || '없음 · 최상위 문서'}</span>
            )}
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={value.space}
              onChange={(e) => change({ ...value, space: e.target.checked })}
            />
            단체 대표 문서로 지정
          </label>
        </div>
      )}
      {sourcePath && sourcePath.split('/').slice(0, -1).join('/') !== parent && (
        <p className="text-xs text-amber-800">
          저장하면 이 문서와 하위 문서의 주소가 변경되고 새 경로의 권한 규칙이 적용됩니다.
        </p>
      )}
      {parent && (
        <p className="text-xs text-slate-600">
          상위 경로의 권한 규칙이 적용됩니다.{' '}
          {groups?.parent === parent &&
            groups.names.length > 0 &&
            '상위 문서 편집 그룹 · ' + groups.names.join(', ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <strong>{category ? '상위 분류' : '분류'}</strong>
        <ul className="wiki-category-links">
          {value.categories.map((n) => (
            <li key={n}>
              {n}
              <button
                className="wiki-section-action wiki-remove"
                type="button"
                aria-label={n + ' 분류 제거'}
                onClick={() =>
                  change({ ...value, categories: value.categories.filter((c) => c !== n) })
                }
              >
                제거
              </button>
            </li>
          ))}
        </ul>
        <Link
          className="ml-auto text-xs text-[#0745ad] hover:underline"
          href="/categories"
          target="_blank"
          rel="noopener noreferrer"
        >
          전체 분류 모아보기 ↗
        </Link>
      </div>
      <CategoryPicker
        names={index.map((c) => c.name)}
        excluded={excluded}
        parent={category}
        select={(name) => change({ ...value, categories: [...value.categories, name] })}
      />
      <p className="text-xs text-slate-600">
        {category
          ? '상위 분류를 선택하면 이 분류가 그 아래에 표시됩니다.'
          : '분류는 여러 개를 선택할 수 있으며 편집 권한에 영향을 주지 않습니다.'}{' '}
        문서를 저장하면 반영됩니다.
      </p>
    </section>
  );
}
