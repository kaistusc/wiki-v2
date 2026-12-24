import UserLink from '@/components/UserLink';
import Link from '@/components/WikiLink';
import { activity } from '@/lib/activity';
import { fetchAllPages, deletedLogPages } from '@/lib/wiki';

import FilterForm from './FilterForm';
import Periods from './Periods';

const actionColors: Record<string, string> = {
  생성: 'text-[#14866d]',
  편집: 'text-[#54595d]',
  이동: 'text-[#36c]',
  복원: 'text-[#006699]',
  삭제: 'text-[#b32424]',
};

export default async function Recent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const params = await searchParams;
  const filters = Object.fromEntries(
    Object.entries(params).filter(
      ([k, v]) =>
        [
          'q',
          'type',
          'ns',
          'log',
          'user',
          'from',
          'to',
          'minor',
          'author',
          'title',
          'offset',
        ].includes(k) && typeof v === 'string'
    )
  );
  const log = filters.log === '1';
  const pages = await fetchAllPages();
  const visible = [...pages, ...(log ? await deletedLogPages() : [])].filter(
    (p) =>
      !filters.ns ||
      (p.title.startsWith('틀:') ? '틀' : p.title.startsWith('분류:') ? '분류' : '문서') ===
        filters.ns
  );
  const offset = Math.max(0, Math.min(10000000, Number.parseInt(filters.offset) || 0));
  const invalid = filters.from && filters.to && filters.from > filters.to;
  const rows = invalid
    ? []
    : await activity(
        visible.map((p) => p.id),
        filters,
        offset
      );
  const base = log
    ? '/recent?log=1'
    : filters.user
      ? '/recent?user=' + encodeURIComponent(filters.user)
      : '/recent';
  const next = (value: number) =>
    '/recent?' + new URLSearchParams({ ...filters, offset: String(value) });
  return (
    <main className="wiki-category-directory">
      <header className="wiki-page-title">
        <h1>{filters.user ? '사용자 기여' : log ? '주요 공개 기록' : '최근 변경'}</h1>
      </header>
      <nav className="wiki-category-links" aria-label="기록 종류">
        {log || filters.user ? <Link href="/recent">최근 변경</Link> : <strong>최근 변경</strong>} ·{' '}
        {log ? <strong>주요 공개 기록</strong> : <Link href="/recent?log=1">주요 공개 기록</Link>}
      </nav>
      {filters.user && (
        <p>
          <UserLink id={filters.user} name={rows[0]?.author || '사용자 #' + filters.user} />
        </p>
      )}
      <FilterForm key={base}>
        {log && <input type="hidden" name="log" value="1" />}
        {filters.user && <input type="hidden" name="user" value={filters.user} />}
        <div className="wiki-search-line">
          <input
            type="search"
            aria-label="기록 검색"
            name="q"
            placeholder="문서 이름, 편집 요약 또는 사용자 검색"
            defaultValue={filters.q}
          />
          <button>검색</button>
        </div>
        <div className="wiki-filter-row">
          <strong>기간</strong>
          <Periods />
          <input type="date" aria-label="시작일" name="from" defaultValue={filters.from} /> ~{' '}
          <input type="date" aria-label="종료일" name="to" defaultValue={filters.to} />
          <a className="wiki-reset" href={base}>
            조건 초기화
          </a>
        </div>
        <div className="wiki-filter-row">
          <label>
            종류{' '}
            <select name="ns" defaultValue={filters.ns}>
              <option value="">전체</option>
              {['문서', '틀', '분류'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            작업{' '}
            <select name="type" defaultValue={filters.type}>
              <option value="">모든 작업</option>
              {['생성', '편집', '이동', '삭제', '복구', '복원', '보호', '보호 해제', '분류 변경']
                .filter((k) => (log ? k !== '편집' : k !== '삭제'))
                .map((k) => (
                  <option key={k}>{k}</option>
                ))}
            </select>
          </label>
          <label>
            <input type="checkbox" name="minor" value="1" defaultChecked={filters.minor === '1'} />{' '}
            잔글 숨기기
          </label>
        </div>
        <details open={!!(filters.author || filters.title)}>
          <summary>세부 검색</summary>
          <div className="wiki-filter-row">
            <label>
              문서 이름 <input name="title" defaultValue={filters.title} />
            </label>
            {!filters.user && (
              <label>
                사용자 <input name="author" defaultValue={filters.author} />
              </label>
            )}
          </div>
        </details>
      </FilterForm>
      {invalid ? (
        <p role="alert">종료일을 시작일 이후로 지정해 주세요.</p>
      ) : (
        !rows.length && <p>조건에 맞는 기록이 없습니다.</p>
      )}
      <ul className="list-disc pl-5 leading-7 text-[#72777d]">
        {rows.slice(0, 50).map((r) => {
          const deleted = r.path.startsWith('__trash__/');
          return (
            <li key={r.id}>
              <time className="text-[#54595d]">
                {r.stamp.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })}
              </time>{' '}
              · <strong className={actionColors[r.kind]}>{r.kind}</strong>
              {r.minor ? ' (잔글)' : ''} ·{' '}
              {deleted ? (
                <span className="text-[#b32424]">{r.title} (삭제됨)</span>
              ) : (
                <Link prefetch={false} href={'/docs/' + r.path}>
                  {r.title}
                </Link>
              )}
              {!deleted && (
                <>
                  {' '}
                  <Link
                    prefetch={false}
                    className="wiki-section-action"
                    href={'/docs/' + r.path + '?mode=history'}
                  >
                    역사
                  </Link>
                  {r.id > 0 && r.kind !== '삭제' && (
                    <Link
                      prefetch={false}
                      className="wiki-section-action"
                      href={'/revision/' + r.page + '/' + r.id}
                    >
                      판
                    </Link>
                  )}
                </>
              )}
              {r.bytes != null && (
                <>
                  {' '}
                  <span
                    className={
                      r.bytes > 0
                        ? 'text-[#006400]'
                        : r.bytes < 0
                          ? 'text-[#b32424]'
                          : 'text-[#72777d]'
                    }
                  >
                    ({r.bytes > 0 ? '+' : ''}
                    {r.bytes} B)
                  </span>
                </>
              )}{' '}
              ·{' '}
              {r.actor ? (
                <UserLink id={r.actor} name={r.author || String(r.actor)} />
              ) : (
                '알 수 없음'
              )}{' '}
              {r.message && (
                <>
                  · <span className="text-[#54595d]">{r.message}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <nav className="mt-4 flex gap-4">
        {offset > 0 && <Link href={next(offset - 50)}>← 더 최근 기록</Link>}
        {rows.length > 50 && <Link href={next(offset + 50)}>이전 기록 →</Link>}
      </nav>
    </main>
  );
}
