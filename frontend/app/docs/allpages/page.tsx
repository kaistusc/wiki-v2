import Link from '@/components/WikiLink';
import WikiTree from '@/components/WikiTree';
import { categoryItems, pageItems } from '@/lib/directory';
import { categoryIndex, organization, pageCategory } from '@/lib/organization';
import { fetchAllPages } from '@/lib/wiki';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default async function AllPagesList({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const uncategorized = (await searchParams).filter === 'uncategorized';
  const pages = await fetchAllPages();
  const content = pages.filter(
    (p) => !pageCategory(p.title) && (!uncategorized || !organization(p.tags).categories.length)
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
      items: categoryItems(categoryIndex(pages)),
      actions: [['전체 분류 모아보기', '/categories']],
    });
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
      <nav aria-label="목록 바로가기">
        <ul className="wiki-category-links">
          {sections.map(({ id, kind, items }) => (
            <li key={id}>
              <a href={'#' + id}>
                {kind} ({items.length})
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p>이름을 누르면 해당 페이지로 이동합니다. 삼각형을 누르면 하위 항목이 펼쳐집니다.</p>
      {sections.map(({ id, kind, items, actions }) => (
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
