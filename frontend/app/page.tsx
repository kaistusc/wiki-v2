import { basePath } from '@/lib/siteMode';
import Image from 'next/image';

import UserLink from '@/components/UserLink';
import Link from '@/components/WikiLink';
import { activity, type Activity } from '@/lib/activity';
import { pool } from '@/lib/db';
import { categoryItems } from '@/lib/directory';
import { categoryIndex, pageCategory } from '@/lib/organization';
import { pageDirectory } from '@/lib/pageDirectory';

import styles from './home.module.css';

const day = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
});
const time = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function Change({ row }: { row: Activity }) {
  return (
    <>
      <time dateTime={row.stamp.toISOString()}>{time.format(row.stamp)}</time>{' '}
      {row.kind !== '편집' && (
        <strong className={row.kind === '생성' ? styles.plus : undefined}>
          {row.kind === '생성' ? '새글' : row.kind}{' '}
        </strong>
      )}
      {row.minor && <strong>잔글 </strong>}
      <Link href={'/docs/' + row.path}>{row.title}</Link>{' '}
      <span className={styles.actions}>
        (
        {row.id > 0 && (
          <>
            <Link prefetch={false} href={'/revision/' + row.page + '/' + row.id}>
              판
            </Link>{' '}
            |{' '}
          </>
        )}
        <Link prefetch={false} href={'/docs/' + row.path + '?mode=history'}>
          역사
        </Link>
        )
      </span>{' '}
      {row.bytes != null && (
        <span className={row.bytes > 0 ? styles.plus : row.bytes < 0 ? styles.minus : styles.zero}>
          ({row.bytes > 0 ? '+' : ''}
          {row.bytes.toLocaleString('ko-KR')})
        </span>
      )}{' '}
      <UserLink id={row.actor} name={row.author} />
      {row.actor && (
        <>
          {' '}
          <span className={styles.actions}>
            (
            <Link prefetch={false} href={'/users/' + row.actor + '#debates'}>
              토론
            </Link>{' '}
            |{' '}
            <Link prefetch={false} href={'/recent?user=' + row.actor}>
              기여
            </Link>
            )
          </span>
        </>
      )}
      {row.message && <span className={styles.note}> · {row.message}</span>}
    </>
  );
}

export default async function Home() {
  const pages = await pageDirectory();
  const topics = categoryItems(categoryIndex(pages)).slice(0, 8);
  const ids = pages.map((p) => p.id);
  const documents = pages.filter((p) => !pageCategory(p.title) && !p.title.startsWith('틀:'));
  const [changes, stats] = await Promise.all([
    activity(ids, {}, 0),
    pool.query<{ edits: string; users: string }>(
      `SELECT
      (SELECT count(*) FROM "pageHistory" WHERE "pageId"=ANY($1::int[])) AS edits,
      (SELECT count(*) FROM users WHERE "isActive" AND NOT "isSystem") AS users`,
      [ids]
    ),
  ]);
  const { edits, users } = stats.rows[0];
  const days = new Map<string, Activity[]>();
  for (const row of changes.slice(0, 20)) {
    const label = day.format(row.stamp);
    const rows = days.get(label) ?? [];
    rows.push(row);
    days.set(label, rows);
  }
  return (
    <div className={styles.home}>
      <header className="wiki-page-title">
        <h1>프로젝트:대문</h1>
      </header>
      <div className={styles.logo}>
        <Image
          unoptimized
          src={basePath + '/logo.png'}
          width={1000}
          height={404}
          alt="KAIPEDIA · KAIST Encyclopedia"
          priority
        />
      </div>
      <div className={styles.intro}>
        <p className={styles.greeting}>
          <strong>카이스트 백과사전</strong>에 오신 것을 환영합니다!
        </p>
        <p>카이스트 백과사전은 KAIST 구성원이 함께 학생사회의 활동과 역사를 기록하는 위키입니다.</p>
        <p>
          {day.format(new Date())} 현재 등록 사용자는{' '}
          <b>{Number(users).toLocaleString('ko-KR')}명</b>이며,{' '}
          <Link href="/docs/allpages">문서 {documents.length.toLocaleString('ko-KR')}개</Link>와{' '}
          <Link href="/recent">편집 기록 {Number(edits).toLocaleString('ko-KR')}건</Link>이
          있습니다.
        </p>
      </div>
      <nav className="wiki-category-section" aria-labelledby="browse">
        <div className="wiki-category-heading">
          <h2 id="browse">둘러보기</h2>
          <Link className="wiki-section-action" href="/docs/allpages">
            전체 문서 목록
          </Link>
        </div>
        <ul className={styles.links}>
          <li>
            <strong>문서 찾기</strong> ·{' '}
            <Link href="/categories?view=spaces">단체별 문서 공간</Link> ·{' '}
            <Link href="/categories">전체 분류</Link> · <Link href="/special">특수 문서</Link>
          </li>
          {topics.length > 0 && (
            <li>
              <strong>분류 둘러보기</strong>
              {topics.map((topic) => (
                <span key={topic.key}>
                  {' '}
                  · <Link href={topic.href}>{topic.label}</Link>
                </span>
              ))}
            </li>
          )}
          <li>
            <strong>편집 자료</strong> · <Link href="/templates">틀 모아보기</Link> ·{' '}
            <Link href="/files">파일 모아보기</Link> · <Link href="/upload">파일 올리기</Link>
          </li>
        </ul>
      </nav>
      <section className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>최근 바뀜</h2>
          <Link className="wiki-section-action" href="/recent">
            전체 보기
          </Link>
          <Link className="wiki-section-action" href="/recent?log=1">
            주요 공개 기록
          </Link>
        </div>
        <div className={styles.legend}>
          <strong>약어 설명</strong>
          <p>
            <b>새글</b> 새로 만든 문서 · <b>잔글</b> 사소한 편집 ·{' '}
            <b className={styles.plus}>+123</b> / <b className={styles.minus}>−123</b> 늘거나 줄어든
            바이트 수
          </p>
        </div>
        {!days.size && <p>아직 공개된 편집 기록이 없습니다.</p>}
        {Array.from(days, ([label, rows]) => (
          <section key={label} className={styles.day}>
            <h3>{label}</h3>
            <ul>
              {rows.map((row) => (
                <li key={row.id}>
                  <Change row={row} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
    </div>
  );
}
