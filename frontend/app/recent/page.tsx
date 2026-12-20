import Link from '@/components/WikiLink';
import { fetchRecentPages } from '@/lib/wiki';

export default async function Recent() {
  const pages = (await fetchRecentPages(100))
    .filter((p) => !p.path.startsWith('__trash__/'))
    .slice(0, 50);
  return (
    <section>
      <h1 className="mb-4 text-3xl font-bold text-slate-900">최근 변경</h1>
      <ul className="divide-y divide-slate-200">
        {pages.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <Link className="break-all text-[#0745ad] hover:underline" href={'/docs/' + p.path}>
              {p.title}
            </Link>
            <Link
              className="text-xs text-[#0745ad] hover:underline"
              href={'/docs/' + p.path + '?mode=history'}
            >
              역사 보기 →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
