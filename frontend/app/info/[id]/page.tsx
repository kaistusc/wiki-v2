import { notFound } from 'next/navigation';

import UserLink from '@/components/UserLink';
import Link from '@/components/WikiLink';
import { activeProtection } from '@/lib/policies';
import { protect } from '@/lib/pageActions';
import { calculatePermissions, getGlobalPermissions } from '@/lib/pageRules';
import { getGroups, currentUserId, isAdmin, pageAccess, canReadPage } from '@/lib/pageAccess';
import { readPage } from '@/lib/pageStore';
import { referenceData } from '@/lib/referenceData';
import { fetchAllPages } from '@/lib/wiki';
import { organization } from '@/lib/organization';
import { pool } from '@/lib/db';

import Alias from './Alias';

export default async function Info({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const current = (await canReadPage(id)) ? await readPage(id) : undefined;
  if (!current || current.path.startsWith('__trash__/')) notFound();
  const page = { ...current, tags: current.tags.map((t) => t.tag) };
  const pages = await fetchAllPages();
  const [index, stats, access] = await Promise.all([
    referenceData(pages),
    pool.query('SELECT count(*) AS edits FROM "pageHistory" WHERE "pageId"=$1', [id]),
    pageAccess(page.path),
  ]);
  const refs = pages.filter((p) => index.incoming.get(id)?.has(p.id));
  const uses = pages.filter((p) => index.calls.get(id)?.has(p.id));
  const templates = pages.filter((p) => index.calls.get(p.id)?.has(id));
  const user = await currentUserId();
  const protection = await activeProtection(page.path);
  const admin = await isAdmin();
  const writers = (admin || protection ? await getGroups(user, true) : []).filter(
    (g) =>
      !getGlobalPermissions(g).includes('manage:system') &&
      calculatePermissions([g], page.path).canEdit
  );
  const rows: [string, React.ReactNode][] = [
    ['문서 ID', page.id],
    ['저장 경로', page.path],
    ['본문 크기', Buffer.byteLength(current.content) + '바이트'],
    ['분류', organization(page.tags).categories.join(', ') || '없음'],
    ['최초 작성', current.createdAt],
    ['마지막 편집', current.updatedAt],
    ['마지막 편집자', <UserLink key="editor" id={current.authorId} name={current.authorName} />],
    ['저장된 판', stats.rows[0].edits + '개'],
    ['내 편집 권한', access.canEdit ? '편집 가능' : '편집 불가'],
  ];
  return (
    <main className="wiki-category-directory">
      <header className="wiki-page-title">
        <h1>{page.title} 문서 정보</h1>
        <Link className="wiki-section-action" href={'/docs/' + page.path}>
          읽기
        </Link>
      </header>
      {protection && (
        <p>
          편집 가능 ·{' '}
          {[
            '관리자',
            ...writers.filter((g) => protection.groups.includes(g.id)).map((g) => g.name),
          ].join(', ')}{' '}
          · {protection.reason} ·{' '}
          {protection.expires?.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) ?? '무기한'}
        </p>
      )}
      {admin && (
        <details>
          <summary className="text-[#0645ad] cursor-pointer">문서 보호 설정</summary>
          <form action={protect.bind(null, id)} className="my-3 flex flex-wrap gap-2">
            <fieldset className="w-full">
              <legend>관리자 외에 편집을 허용할 기존 그룹</legend>
              {writers.map((g) => (
                <label key={g.id} className="mr-4">
                  <input
                    type="checkbox"
                    name="group"
                    value={g.id}
                    defaultChecked={protection?.groups.includes(g.id)}
                  />{' '}
                  {g.name}
                </label>
              ))}
              <p>
                선택하지 않으면 관리자만 편집할 수 있습니다. 보호 중에는 관리자만 이동하거나 삭제할
                수 있습니다.
              </p>
            </fieldset>
            <select className="border" name="duration" aria-label="보호 기간">
              <option value="7">7일간 보호</option>
              <option value="30">30일간 보호</option>
              <option value="forever">무기한 보호</option>
              <option value="off">보호 해제</option>
            </select>
            <input
              name="reason"
              required
              className="border px-2"
              maxLength={200}
              placeholder="공개 기록에 남을 사유"
            />
            <button className="wiki-save">적용</button>
          </form>
        </details>
      )}
      <dl className="my-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-semibold">{label}</dt>
            <dd className="break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {[
        { title: '여기를 가리키는 문서', items: refs },
        { title: '이 틀을 사용하는 문서', items: uses },
        { title: '이 문서에서 사용하는 틀', items: templates },
      ].map(({ title, items }, i) =>
        i === 1 && !page.title.startsWith('틀:') ? null : (
          <section className="wiki-category-section" key={title} id={i === 0 ? 'links' : undefined}>
            <div className="wiki-category-heading">
              <h2>{title}</h2>
              <small>{items.length}개</small>
            </div>
            <ul className="wiki-category-list">
              {items.map((p) => (
                <li key={p.id}>
                  <Link href={'/docs/' + p.path}>{p.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        )
      )}
      {(await pageAccess('')).canCreate && (
        <section className="wiki-category-section">
          <div className="wiki-category-heading">
            <h2>넘겨주기 문서</h2>
          </div>
          <Alias id={id} />
        </section>
      )}
    </main>
  );
}
