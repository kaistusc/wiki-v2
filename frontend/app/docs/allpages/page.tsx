import { directoryMatcher } from '@/lib/directorySearch';
import { pageBodies } from '@/lib/referenceData';
import Link from '@/components/WikiLink';
import WikiTree from '@/components/WikiTree';
import { categoryItems, pageItems } from '@/lib/directory';
import { categoryIndex, organization, pageCategory } from '@/lib/organization';
import { fetchAllPages } from '@/lib/wiki';

import SearchForm from './SearchForm';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default async function AllPagesList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const raw = await searchParams;
  const query = Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) =>
      typeof value === 'string' ? [[key, value.trim()]] : []
    )
  ) as Record<string, string>;
  const uncategorized = query.filter === 'uncategorized';
  const types = uncategorized ? ['문서', '틀'] : ['문서', '틀', '분류'];
  const requested = Array.isArray(raw.ns) ? raw.ns : [raw.ns];
  const selected = types.filter((t) => requested.includes(t));
  if (!selected.length) selected.push(...types);
  const pages = await fetchAllPages();
  const groups = categoryIndex(pages);
  const matches = directoryMatcher(query);
  const searchText = !!(query.q || query.phrase || query.without);
  const searching = searchText || !!(query.title || query.category);
  const bodies = searchText ? await pageBodies(pages) : new Map<number, string>();
  const include = (p?: (typeof pages)[number]) => {
    const categories = organization(p?.tags).categories;
    return uncategorized
      ? !categories.length
      : !query.category || categories.includes(query.category.normalize());
  };
  const content = pages.filter(
    (p) => !pageCategory(p.title) && include(p) && matches(p.title, p.path, bodies.get(p.id))
  );
  const categories = groups.filter(
    (g) =>
      include(g.description) &&
      matches(
        '분류:' + g.name,
        g.description?.path,
        g.description ? bodies.get(g.description.id) : ''
      )
  );
  const sections = [
    {
      id: 'pages',
      kind: '문서',
      items: pageItems(content.filter((p) => !p.title.startsWith('틀:'))),
      actions: [['새 문서 만들기', '/write']],
    },
    {
      id: 'templates',
      kind: '틀',
      items: pageItems(content.filter((p) => p.title.startsWith('틀:'))),
      actions: [
        ['틀 모아보기', '/templates'],
        ['새 틀 만들기', '/templates/new'],
      ],
    },
  ];
  if (!uncategorized)
    sections.push({
      id: 'categories',
      kind: '분류',
      items: categoryItems(categories),
      actions: [['전체 분류 모아보기', '/categories']],
    });
  const shown = sections
    .filter((s) => selected.includes(s.kind))
    .map((section) => ({
      ...section,
      items: searching ? section.items.map((item) => ({ ...item, children: [] })) : section.items,
    }));
  const count = shown.reduce((n, section) => n + section.items.length, 0);
  return (
    <div className="wiki-category-directory wiki-directory-index">
      <header className="wiki-category-title">
        <h1>{uncategorized ? '미분류 문서' : '전체 문서 목록'}</h1>
        <Link
          className="wiki-section-action"
          href={uncategorized ? '/docs/allpages' : '/docs/allpages?filter=uncategorized'}
        >
          {uncategorized ? '전체 문서 목록' : '미분류 문서 보기'}
        </Link>
      </header>
      <SearchForm
        key={JSON.stringify(raw)}
        query={query}
        names={groups.map((g) => g.name)}
        types={types}
        selected={selected}
        uncategorized={uncategorized}
      />
      <nav aria-label="목록 바로가기">
        <ul className="wiki-category-links">
          {shown.map(({ id, kind, items }) => (
            <li key={id}>
              {searching && !items.length ? (
                <span>{kind} (0)</span>
              ) : (
                <a href={'#' + id}>
                  {kind} ({items.length})
                </a>
              )}
            </li>
          ))}
        </ul>
      </nav>
      {searching ? (
        <p role="status">{count ? '검색 결과 ' + count + '개' : '조건에 맞는 문서가 없습니다.'}</p>
      ) : (
        <p>이름을 누르면 해당 페이지로 이동합니다. 삼각형을 누르면 하위 항목이 펼쳐집니다.</p>
      )}
      {shown
        .filter((s) => !searching || s.items.length)
        .map(({ id, kind, items, actions }) => (
          <section className="wiki-category-section" key={id} id={id}>
            <div className="wiki-category-heading">
              <h2>{kind}</h2>
              <small>{items.length}개</small>
              {actions.map(([label, href]) => (
                <Link key={href} href={href} className="wiki-section-action">
                  {label}
                </Link>
              ))}
            </div>
            {items.length ? <WikiTree items={items} kind={kind} /> : <p>표시할 항목이 없습니다.</p>}
          </section>
        ))}
    </div>
  );
}
