import Link from '@/components/WikiLink';
import { fetchAllPages } from '@/lib/wiki';
import { referenceData } from '@/lib/referenceData';
import { categoryIndex, pageCategory } from '@/lib/organization';

export default async function Special() {
  const pages = await fetchAllPages();
  const { incoming, calls, broken } = await referenceData(pages);
  const empty = categoryIndex(pages).flatMap((g) =>
    g.description && !g.members.length && !g.children.length ? [g.description] : []
  );
  const lists = [
    {
      title: '고립된 문서',
      items: pages.filter(
        (p) => !pageCategory(p.title) && !p.title.startsWith('틀:') && !incoming.has(p.id)
      ),
    },
    {
      title: '사용하지 않는 틀',
      items: pages.filter((p) => p.title.startsWith('틀:') && !calls.has(p.id)),
    },
    { title: '빈 분류', items: empty },
    { title: '대상이 없는 넘겨주기', items: pages.filter((p) => broken.includes(p.id)) },
  ];
  return (
    <main className="wiki-category-directory">
      <header className="wiki-category-title">
        <h1>특수 문서 목록</h1>
      </header>
      {[
        [
          '문서 목록',
          ['전체 문서 목록', '/docs/allpages'],
          ['전체 분류', '/categories'],
          ['틀 모아보기', '/templates'],
          ['파일 모아보기', '/files'],
          ['고급 검색', '/search'],
          ['미사용 파일', '/files?unused=1'],
        ],
        [
          '유지보수',
          ['작성 필요 문서와 틀', '/docs/wanted'],
          ['미분류 문서', '/docs/allpages?filter=uncategorized'],
        ],
        ['기록', ['최근 바뀜', '/recent'], ['주요 공개 기록', '/recent?log=1']],
      ].map(([title, ...links]) => (
        <section className="wiki-category-section" key={String(title)}>
          <div className="wiki-category-heading">
            <h2>{title}</h2>
          </div>
          <ul className="wiki-category-list">
            {links.map(([label, path]) => (
              <li key={path}>
                <Link href={path}>{label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>점검 목록</h2>
        </div>
        <p>고립된 문서는 다른 문서의 본문에서 직접 연결되지 않은 일반 문서입니다.</p>
        {lists.map(({ title, items }) => (
          <details key={title} className="mt-3">
            <summary className="cursor-pointer">
              {title} ({items.length})
            </summary>
            <ul className="wiki-category-list">
              {items.map((p) => (
                <li key={p.id}>
                  <Link href={'/docs/' + p.path}>{p.title}</Link>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>
    </main>
  );
}
