import { devMode } from '@/lib/siteMode';
import { notFound } from 'next/navigation';
import { deletedLogPages, restoreTestPage } from '@/lib/wiki';
import { currentUserId } from '@/lib/pageAccess';
import { trashEntry } from '@/lib/trash';
import { redirect } from 'next/navigation';
async function restore(id: number, path: string) {
  'use server';
  const done = await restoreTestPage(id, path).catch(() => false);
  if (!done) redirect('/trash?error=1');
  redirect('/docs/' + trashEntry(path)!.original.split('/').map(encodeURIComponent).join('/'));
}
export default async function Trash({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!devMode) notFound();
  if (!(await currentUserId())) return <p>로그인 후 휴지통을 볼 수 있습니다.</p>;
  const pages = (await deletedLogPages()).filter((p) => !trashEntry(p.path)?.merged);
  return (
    <main>
      <h1 className="wiki-page-title">테스트 휴지통</h1>
      {(await searchParams).error && (
        <p role="alert">복구할 수 없습니다. 원래 주소가 비어 있는지 확인해 주세요.</p>
      )}
      {!pages.length && <p>삭제된 문서가 없습니다.</p>}
      {pages.map((p) => (
        <form
          className="flex gap-4 items-center my-3"
          key={p.id}
          action={restore.bind(null, p.id, p.path)}
        >
          {p.title}
          <button className="wiki-save">복구</button>
        </form>
      ))}
    </main>
  );
}
