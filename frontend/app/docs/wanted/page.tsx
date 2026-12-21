import Link from '@/components/WikiLink';
import { pagesWithContent } from '@/lib/referenceData';
import { fetchAllPages } from '@/lib/wiki';
import { analyzeWantedPages } from '@/lib/wantedPages';

export default async function WantedPages() {
  const { missingLinks, missingTemplates } = analyzeWantedPages(
    await pagesWithContent(await fetchAllPages())
  );
  const groups = [
    { id: 'pages', title: '문서', items: missingLinks, href: '/write?title=' },
    { id: 'templates', title: '틀', items: missingTemplates, href: '/templates/new?title=' },
  ];
  return (
    <main className="wiki-category-directory">
      <header className="wiki-category-title">
        <h1>작성 필요 문서와 틀</h1>
      </header>
      <p>
        아직 작성되지 않은 항목을 참조하는 문서가 많은 순서로 표시합니다. 빨간 이름을 누르면 작성을
        시작할 수 있습니다.
      </p>
      <nav aria-label="목록 바로가기">
        <ul className="wiki-category-links">
          {groups.map((g) => (
            <li key={g.id}>
              <a href={'#' + g.id}>
                {g.title} ({g.items.length})
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {groups.map((g) => (
        <section className="wiki-category-section" id={g.id} key={g.id}>
          <div className="wiki-category-heading">
            <h2>필요한 {g.title}</h2>
            <small>{g.items.length}개</small>
          </div>
          {!g.items.length ? (
            <p>작성할 항목이 없습니다.</p>
          ) : (
            <ol className="wiki-wanted">
              {g.items.map((item) => (
                <li key={item.name}>
                  <Link
                    prefetch={false}
                    className="wiki-missing"
                    href={g.href + encodeURIComponent(item.name)}
                  >
                    {item.name}
                  </Link>
                  <details>
                    <summary>참조 문서 {item.count}개</summary>
                    <ul className="list-disc pl-6">
                      {item.refs.map((ref) => (
                        <li key={ref.path}>
                          <Link prefetch={false} href={'/docs/' + ref.path}>
                            {ref.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </main>
  );
}
