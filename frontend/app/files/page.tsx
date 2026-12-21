import Link from '@/components/WikiLink';
import { files } from '@/lib/files';
import { currentUserId } from '@/lib/pageAccess';

import UploadVersion from './UploadVersion';

export default async function Files({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; unused?: string }>;
}) {
  const { q = '', unused } = await searchParams;
  const rows = (await files()).filter(
    (g) =>
      (!unused || !g.uses.length) &&
      g.versions.some((v) => v.original_name.toLowerCase().includes(q.toLowerCase()))
  );
  return (
    <main className="wiki-category-directory">
      <header className="wiki-category-title">
        <h1>파일 모아보기</h1>
        <Link className="wiki-section-action" href="/upload">
          PDF 가져오기
        </Link>
      </header>
      {(await currentUserId()) && <UploadVersion />}
      <form className="my-4 flex flex-wrap items-center gap-3">
        <input
          className="wiki-cat-search"
          type="search"
          name="q"
          placeholder="파일 이름 검색"
          defaultValue={q}
        />
        <label>
          <input type="checkbox" name="unused" defaultChecked={!!unused} /> 미사용 파일만
        </label>
        <button className="wiki-save">검색</button>
      </form>
      <p>파일 {rows.length}개</p>
      <ul className="list-disc pl-5">
        {rows.map(({ root, versions, uses }) => (
          <li className="mb-2 break-all" key={root}>
            <Link prefetch={false} href={'/files/' + root}>
              {versions[0].original_name}
            </Link>{' '}
            · {versions[0].size.toLocaleString()} B · 판 {versions.length}개 · 사용 문서{' '}
            {uses.length}개
          </li>
        ))}
      </ul>
    </main>
  );
}
