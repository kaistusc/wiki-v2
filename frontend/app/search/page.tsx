import { pool } from '@/lib/db';
import { categoryIndex, organization, pageCategory } from '@/lib/organization';
import Link from '@/components/WikiLink';
import { matchingDocuments } from '@/lib/documentLink';
import { fetchAllPages } from '@/lib/wiki';
import { searchBodies, searchExcerpts } from '@/lib/search';

interface SearchPageProps {
  searchParams: Promise<Record<string, string>>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const raw = await searchParams;
  // NUL은 PostgreSQL 매개변수에 넣을 수 없다.
  const params = Object.fromEntries(
    Object.entries(raw).flatMap(([k, v]) =>
      typeof v === 'string' ? [[k, v.replaceAll('\0', '')]] : []
    )
  );
  const query = params.q?.trim() || '';
  const pages = await fetchAllPages();
  const candidates = pages.filter((p) => {
    const kind = pageCategory(p.title) ? '분류' : p.title.startsWith('틀:') ? '틀' : '문서';
    return (
      (!params.kind || params.kind === kind) &&
      (!params.category || organization(p.tags).categories.includes(params.category)) &&
      (!params.parent || p.path === params.parent || p.path.startsWith(params.parent + '/'))
    );
  });
  const { rows } = await pool.query<{ id: number; stamp: Date }>(
    `
 SELECT id,"updatedAt"::timestamptz AS stamp FROM pages p
 WHERE id=ANY($1::int[]) AND
 ($2='' OR to_char("updatedAt"::timestamptz AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD')>=$2)
 AND ($3='' OR to_char("updatedAt"::timestamptz AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD')<=$3)
 AND CASE WHEN $4='편집 요약' THEN EXISTS (SELECT 1 FROM wiki_revision_meta m WHERE m.page_id=p.id AND position(lower($5) in lower(m.edit_message))>0)
 ELSE true END ORDER BY stamp DESC`,
    [candidates.map((p) => p.id), params.from || '', params.to || '', params.field || '', query]
  );
  const order = new Map(rows.map((p, i) => [p.id, i]));
  const allowed = candidates.filter((p) => order.has(p.id));
  // 검색어를 넣었는데 공백과 NUL을 빼니 남는 것이 없으면 전체 목록을 보이지 않는다.
  const blank = !query && !!raw.q;
  // 제목과 본문, 본문 범위는 DB에서 찾고 그 순서를 따른다.
  const searched = query && !['제목', '편집 요약'].includes(params.field);
  let results = params.field === '편집 요약' ? allowed : matchingDocuments(allowed, query);
  if (blank) results = [];
  if (searched) {
    const hits = await searchBodies(
      query,
      allowed.map((p) => p.id),
      params.field === '본문'
    );
    const byId = new Map(allowed.map((p) => [p.id, p]));
    results = hits.map((id) => byId.get(id)!);
  }
  if (params.order === 'recent') results.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  if (params.order === 'title')
    results = [...results].sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  // 끝을 넘은 offset은 마지막 쪽을 보여 준다.
  const last = Math.max(0, Math.floor((results.length - 1) / 50) * 50);
  const offset = Math.max(0, Math.min(last, Number.parseInt(params.offset) || 0));
  const shown = results.slice(offset, offset + 50);
  const excerpts = searched
    ? await searchExcerpts(
        query,
        shown.map((p) => p.id),
        new Map(pages.map((p) => [p.id, p]))
      )
    : new Map<number, string>();
  const next = (value: number) =>
    '/search?' + new URLSearchParams({ ...params, offset: String(value) });
  return (
    <div className="wiki-search-results">
      {/* 검색창 헤더 */}
      <header className="wiki-page-title">
        <h1>
          검색 결과
          {query && (
            <span className="text-base font-normal text-gray-500 ml-2">
              : &ldquo;{query}&rdquo;
            </span>
          )}
        </h1>
      </header>
      <p className="text-xs text-gray-500 mt-1">
        총 <span className="font-semibold text-gray-800">{results.length}</span>개의 문서를
        찾았습니다.
      </p>

      <form className="my-4 flex flex-wrap items-center gap-2 text-sm [&_input]:border [&_select]:border [&_input]:px-2 [&_select]:p-1">
        <input
          type="search"
          aria-label="검색어"
          name="q"
          defaultValue={query}
          placeholder="검색어"
        />
        <select name="field" aria-label="검색 범위" defaultValue={params.field}>
          <option value="">제목과 본문</option>
          <option>제목</option>
          <option>본문</option>
          <option>편집 요약</option>
        </select>
        <select name="kind" aria-label="문서 종류" defaultValue={params.kind}>
          <option value="">모든 종류</option>
          <option>문서</option>
          <option>틀</option>
          <option>분류</option>
        </select>
        <select name="parent" aria-label="단체" defaultValue={params.parent}>
          <option value="">모든 단체</option>
          {pages
            .filter((p) => organization(p.tags).space)
            .map((p) => (
              <option key={p.id} value={p.path}>
                {p.title}
              </option>
            ))}
        </select>
        <select name="category" aria-label="분류" defaultValue={params.category}>
          <option value="">모든 분류</option>
          {categoryIndex(pages).map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
        <label>
          최종 수정일 <input type="date" name="from" defaultValue={params.from} />
        </label>{' '}
        ~ <input type="date" name="to" aria-label="종료일" defaultValue={params.to} />
        <select name="order" aria-label="정렬" defaultValue={params.order}>
          <option value="">관련도순</option>
          <option value="recent">최근 수정순</option>
          <option value="title">이름순</option>
        </select>
        <button className="wiki-save">검색</button>
        <Link className="wiki-section-action" href={'/files?q=' + encodeURIComponent(query)}>
          파일에서 검색
        </Link>
      </form>
      {results.length > 0 ? (
        <ul className="space-y-5">
          {shown.map((page) => (
            <li key={page.id} className="border-b border-gray-100 pb-4 last:border-none">
              <Link
                href={`/docs/${page.path.split('/').map(encodeURIComponent).join('/')}`}
                className="text-lg font-medium text-[#0645ad] hover:underline block"
              >
                {page.title}
              </Link>

              <div className="text-xs text-green-700 mt-0.5">/docs/{page.path}</div>

              {excerpts.get(page.id) && (
                <p className="text-sm text-gray-700 mt-1 leading-relaxed line-clamp-2">
                  {excerpts.get(page.id)}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="py-12 text-center bg-gray-50 border border-gray-200 rounded">
          <p className="text-gray-600 text-sm mb-3">
            {query ? (
              <>
                <strong className="text-gray-900">&ldquo;{query}&rdquo;</strong>와(과) 일치하는
                문서가 없습니다.
              </>
            ) : (
              '조건에 맞는 문서가 없습니다.'
            )}
          </p>

          {query && (
            <p className="text-xs text-gray-500">
              이 위키에{' '}
              <Link
                href={`/docs/${encodeURIComponent(query)}`}
                className="text-[#0645ad] hover:underline font-semibold"
              >
                &lsquo;{query}&rsquo;
              </Link>{' '}
              문서를 직접 생성해 보시겠습니까?
            </p>
          )}
        </div>
      )}
      <nav className="mt-4 flex gap-4">
        {offset > 0 && <Link href={next(Math.max(0, offset - 50))}>← 이전 쪽</Link>}
        {results.length > offset + 50 && <Link href={next(offset + 50)}>다음 쪽 →</Link>}
      </nav>
    </div>
  );
}
