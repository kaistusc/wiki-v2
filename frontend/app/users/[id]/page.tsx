import { notFound } from 'next/navigation';

import Link from '@/components/WikiLink';
import { activity } from '@/lib/activity';
import { pool } from '@/lib/db';
import { userThreads } from '@/lib/debate';
import { debateHref } from '@/lib/debateRules';
import { currentUserId, getGroups } from '@/lib/pageAccess';
import { getGlobalPermissions } from '@/lib/pageRules';
import { fetchAllPages } from '@/lib/wiki';

const permissions = [
  ['read:pages', '문서 읽기'],
  ['write:pages', '문서 생성·편집'],
  ['manage:pages', '문서 이동·토론 관리'],
  ['delete:pages', '문서 삭제'],
  ['read:history', '역사 보기'],
  ['read:source', '원문 보기'],
  ['write:assets', '파일 업로드'],
  ['manage:users', '사용자 관리'],
  ['manage:groups', '그룹 관리'],
];
const statuses = { open: '진행 중', paused: '일시 중지', closed: '종료' };
const date = (stamp: Date) =>
  stamp.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour12: false,
    dateStyle: 'medium',
    timeStyle: 'short',
  });

async function AccountSettings({ id }: { id: number }) {
  if ((await currentUserId()) !== String(id)) return null;
  const {
    rows: [account],
  } = await pool.query(
    `SELECT email, "isVerified", "tfaIsActive", "localeCode", timezone,
    "defaultEditor", "createdAt" FROM users WHERE id=$1`,
    [id]
  );
  if (!account) return null;
  const fields = [
    ...(process.env.NEXT_PUBLIC_KAI_DEV === '1'
      ? [['테스트 아이디', account.email.split('@')[0]]]
      : [
          ['이메일', account.email],
          ['이메일 인증', account.isVerified ? '인증됨' : '미인증'],
        ]),
    ['2단계 인증', account.tfaIsActive ? '사용 중' : '사용 안 함'],
    ['가입일', account.createdAt && date(new Date(account.createdAt))],
  ];
  return (
    <section className="wiki-category-section" id="settings">
      <div className="wiki-category-heading">
        <h2>계정 설정</h2>
        <span className="text-xs text-[#54595d]">본인에게만 표시됩니다.</span>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
        {fields.map(([key, value]) => (
          <div className="contents" key={key}>
            <dt className="font-semibold">{key}</dt>
            <dd className="break-words">{value || '기본값'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default async function Profile({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ offset?: string }>;
}) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) notFound();
  const {
    rows: [user],
  } = await pool.query<{ name: string }>('SELECT name FROM users WHERE id=$1', [id]);
  if (!user) notFound();
  const offset = Math.max(
    0,
    Math.min(10000000, Number.parseInt((await searchParams).offset ?? '', 10) || 0)
  );
  const [pages, groups, viewer] = await Promise.all([
    fetchAllPages(),
    getGroups(id, false),
    currentUserId(),
  ]);
  const byId = new Map(pages.map((p) => [p.id, p]));
  const ids = [...byId.keys()];
  const [edits, threads] = await Promise.all([
    activity(ids, { user: id }, 0),
    userThreads(Number(id), ids, offset),
  ]);
  const grants = new Set(groups.flatMap(getGlobalPermissions));
  const admin = grants.has('manage:system');
  const labels = permissions
    .filter(([code]) => admin || grants.has(code))
    .map(([, label]) => label);
  const own = viewer === id;
  return (
    <div className="wiki-category-directory">
      <header className="wiki-page-title">
        <h1>사용자:{user.name}</h1>
        <span className="text-sm text-[#54595d]">
          {own && '내 계정 · '}사용자 #{id}
        </span>
      </header>
      <nav className="flex flex-wrap gap-x-4" aria-label="사용자 정보">
        <a href="#contributions">기여</a>
        <a href="#debates">참여한 토론</a>
        <a href="#permissions">권한</a>
        {own && <a href="#settings">계정 설정</a>}
      </nav>
      <section id="permissions" className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>권한</h2>
        </div>
        <p>
          <strong>계정 유형</strong> · {admin ? '시스템 관리자' : '일반 사용자'}
        </p>
        {own && (
          <p>
            <strong>소속 그룹</strong> · {groups.map((g) => g.name).join(', ') || '없음'}
          </p>
        )}
        <p>
          <strong>그룹 기본 권한</strong> · {labels.join(' · ') || '없음'}
        </p>
        <p className="text-sm text-[#54595d]">
          실제 편집 가능 여부는 문서별 권한과 보호 설정에 따라 달라집니다.
        </p>
      </section>
      <section id="contributions" className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>최근 기여</h2>
          <Link className="wiki-section-action" href={'/recent?user=' + id}>
            전체 기여 보기
          </Link>
        </div>
        {edits.length ? (
          <ul className="list-disc pl-5 leading-7">
            {edits.slice(0, 8).map((r) => (
              <li key={r.id}>
                <span className="text-sm text-[#54595d]">{date(r.stamp)}</span> · {r.kind} ·{' '}
                <Link href={'/docs/' + r.path}>{r.title}</Link>
                {r.id > 0 && (
                  <>
                    {' '}
                    <Link className="wiki-section-action" href={'/revision/' + r.page + '/' + r.id}>
                      판
                    </Link>
                  </>
                )}
                {r.message && <span className="text-[#54595d]"> · {r.message}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p>공개된 기여 기록이 없습니다.</p>
        )}
      </section>
      <section id="debates" className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>참여한 토론</h2>
        </div>
        {threads.length ? (
          <ul className="list-disc pl-5 leading-7">
            {threads.slice(0, 10).map((t) => {
              const page = byId.get(t.page_id)!;
              return (
                <li key={t.id}>
                  <span className="text-sm text-[#54595d]">{date(t.stamp)}</span> ·{' '}
                  {statuses[t.status]} ·{' '}
                  <Link href={debateHref(page.path, t.id, t.seq)}>{t.topic}</Link> ·{' '}
                  <Link href={debateHref(page.path)}>{page.title}</Link> · 작성 댓글 {t.comments}개
                </li>
              );
            })}
          </ul>
        ) : (
          <p>공개된 토론 참여 기록이 없습니다.</p>
        )}
        <nav className="flex gap-4">
          {offset > 0 && (
            <Link href={'/users/' + id + '?offset=' + Math.max(0, offset - 10) + '#debates'}>
              ← 더 최근 토론
            </Link>
          )}
          {threads.length > 10 && (
            <Link href={'/users/' + id + '?offset=' + (offset + 10) + '#debates'}>이전 토론 →</Link>
          )}
        </nav>
      </section>
      {own && <AccountSettings id={Number(id)} />}
    </div>
  );
}
