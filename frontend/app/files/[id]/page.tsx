import { basePath } from '@/lib/siteMode';
import { notFound } from 'next/navigation';

import UserLink from '@/components/UserLink';
import Link from '@/components/WikiLink';
import { files, canUpdateFile } from '@/lib/files';

import UploadVersion from '../UploadVersion';

export default async function FilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [group] = await files(id);
  if (!group) notFound();
  const { versions, uses } = group;
  const current = versions[0];
  const description = group.description;
  return (
    <main className="wiki-category-directory">
      <header className="wiki-page-title">
        <h1>파일:{current.original_name}</h1>
        {description?.hasContent && (
          <Link
            className="wiki-section-action"
            href={'/docs/' + description.path + '?mode=description'}
          >
            파일 설명
          </Link>
        )}
        {description && (
          <Link
            className="wiki-section-action"
            href={'/docs/' + description.path + '?mode=history'}
          >
            문서 역사
          </Link>
        )}
        <Link className="wiki-section-action" href="/files">
          파일 모아보기
        </Link>
      </header>
      <p>
        <a href={basePath + current.url} download={current.original_name}>
          최신 파일 다운로드
        </a>{' '}
        · {current.mime_type} · {current.size.toLocaleString()} B
      </p>
      {current.mime_type === 'application/pdf' && current.url.endsWith('.pdf') && (
        <iframe title="PDF 미리보기" src={basePath + current.url} className="h-[50vh] w-full" />
      )}
      {(await canUpdateFile(id)) && <UploadVersion root={id} />}
      <section className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>파일 역사</h2>
        </div>
        <p>각 판의 다운로드 주소는 새 파일을 올려도 바뀌지 않습니다.</p>
        <ul className="list-disc pl-5">
          {versions.map((v) => (
            <li key={v.id}>
              {v.created_at.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} ·{' '}
              <a href={basePath + v.url} download={v.original_name}>
                {v.original_name}
              </a>{' '}
              · <UserLink id={v.author_id} name={v.author || '기록 없음'} /> ·{' '}
              {v.size.toLocaleString()} B {v.message && ' · ' + v.message}
            </li>
          ))}
        </ul>
      </section>
      <section className="wiki-category-section">
        <div className="wiki-category-heading">
          <h2>이 파일을 사용하는 문서</h2>
          <small>{uses.length}개</small>
        </div>
        <ul className="wiki-category-list">
          {uses.map((p) => (
            <li key={p.id}>
              <Link href={'/docs/' + p.path}>{p.title}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
